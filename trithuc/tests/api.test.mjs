import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';

function client(database, options = {}, initialCookie = '') {
  let cookie = initialCookie;
  return {
    get cookie() { return cookie; },
    async request(path, method = 'GET', value) {
      const response = await handleApi(new Request('https://example.test/api/' + path, {
        method, headers:{cookie,'Content-Type':'application/json'}, body:value === undefined ? undefined : JSON.stringify(value)
      }), database, options);
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return {status:response.status,...await response.json()};
    }
  };
}

const draft = {
  title:'Ghi chú về chi phí cơ hội',type:'Bài giảng',courseId:'EC101',access:'course',
  sections:[{title:'Chi phí cơ hội',text:'Chi phí cơ hội là giá trị của phương án tốt nhất bị bỏ qua khi chọn một phương án khác.'}]
};

test('Student sees only enrolled, approved material and cannot manage the Hub', async () => {
  const db = openLocalDatabase(':memory:');
  const user = client(db);
  assert.equal((await user.request('session')).user.role,'student');
  const {documents} = await user.request('documents');
  assert(documents.some(doc => doc.id === 'linear-algebra'));
  assert(documents.every(doc => doc.status === 'approved' && doc.access !== 'faculty' && doc.courseId !== 'EX201'));
  assert.equal((await user.request('documents/faculty-rubric')).status,404);
  assert.equal((await user.request('documents/experimental-design')).status,404);
  assert.equal((await user.request('documents/probability-review')).status,404);
  assert.equal((await user.request('manage','POST',draft)).status,403);
  assert.equal((await user.request('manage/probability-review/review','POST',{decision:'approve'})).status,403);
  db.close();
});

test('Password-gated shared corpus publishes after review and preserves versioned citations', async () => {
  const db = openLocalDatabase(':memory:');
  const options = {teacherPassword:'sample-test-password'};
  const student = client(db,options), teacher = client(db,options);
  await student.request('session');
  await teacher.request('session');
  assert.equal((await teacher.request('session','POST',{role:'teacher',password:'incorrect'})).status,403);
  assert.equal((await teacher.request('session','POST',{role:'teacher',password:options.teacherPassword})).user.role,'teacher');
  const {document:submitted} = await teacher.request('manage','POST',draft);
  assert.equal((await student.request('documents/'+submitted.id)).status,404);
  assert.equal((await teacher.request(`manage/${submitted.id}/review`,'POST',{decision:'approve'})).document.status,'approved');
  assert.equal((await student.request('documents/'+submitted.id)).document.title,draft.title);
  const update = {...draft, documentId:submitted.id, title:'Chi phí cơ hội và lựa chọn'};
  const {document:revision} = await teacher.request('manage','POST',update);
  assert.notEqual(revision.id, submitted.id);
  assert.equal((await student.request('documents/'+submitted.id)).document.title,draft.title);
  assert.equal((await teacher.request('manage','POST',update)).status,409);
  await teacher.request(`manage/${revision.id}/review`,'POST',{decision:'approve'});
  assert.equal((await student.request('documents/'+submitted.id)).document.title,update.title);
  assert.equal((await student.request(`documents/${submitted.id}?version=1`)).document.title,draft.title);
  assert.equal((await teacher.request(`manage/${revision.id}/review`,'POST',{decision:'reject'})).status,409);
  const {document:third} = await teacher.request('manage','POST',update);
  assert.equal((await teacher.request(`manage/${third.id}/review`,'POST',{decision:'reject',note:'Bổ sung minh chứng'})).document.status,'rejected');
  assert.equal((await student.request('documents/'+submitted.id)).document.version,2);
  db.close();
});

test('Private demo role switches keep material and conversations isolated from other visitors', async () => {
  const db = openLocalDatabase(':memory:');
  const one = client(db), two = client(db);
  await one.request('session'); await two.request('session');
  await one.request('session','POST',{role:'teacher'});
  await one.request('manage/probability-review/review','POST',{decision:'approve'});
  await one.request('session','POST',{role:'student'});
  assert.equal((await one.request('documents/probability-review')).status,200);
  assert.equal((await two.request('documents/probability-review')).status,404);
  const question = 'Học có giám sát là gì?';
  const reply = await one.request('ask','POST',{question,mode:'academic'});
  assert.equal(reply.answer.status,'answered');
  assert(reply.answer.citations.some(source => source.documentId === 'ai-intro'));
  const cached = await one.request('ask','POST',{question,mode:'academic'});
  assert.equal(cached.answer.cached,true);
  assert.equal((await one.request('conversations/'+reply.conversationId)).conversation.messages[0].question,question);
  assert.equal((await two.request('conversations/'+reply.conversationId)).status,404);
  const follow = await one.request('ask','POST',{question:'Nói rõ hơn',mode:'learning',conversationId:reply.conversationId});
  assert.equal(follow.answer.status,'answered');
  const guarded = await one.request('ask','POST',{mode:'learning',question:'Làm hộ bài tập tính điểm về đại số'});
  assert.equal(guarded.answer.status,'guarded');
  db.close();
});

test('Saved documents survive database reopening and simultaneous saves', async () => {
  const filename = join(mkdtempSync(join(tmpdir(),'trithuc-db-')),'data.sqlite');
  let db = openLocalDatabase(filename);
  let user = client(db);
  await user.request('session');
  const ids = ['linear-algebra','ai-intro'];
  await Promise.all(ids.map(id => user.request('favorites/'+id,'PUT',{saved:true})));
  const cookie = user.cookie;
  db.close();
  db = openLocalDatabase(filename);
  user = client(db,{},cookie);
  assert.deepEqual(new Set((await user.request('favorites')).ids),new Set(ids));
  assert.deepEqual((await user.request('favorites/ai-intro','PUT',{saved:false})).ids,['linear-algebra']);
  db.close();
});

test('Hosted demo requires platform identity and cannot retain demo privileges after an institutional password is set', async () => {
  const db = openLocalDatabase(':memory:');
  const options = {hosted:true};
  async function submit(cookie = '', upstreamId = '', body, config = options) {
    const headers = new Headers({'Content-Type':'application/json', cookie});
    if (upstreamId) headers.set('oai-authenticated-user-id',upstreamId);
    return handleApi(new Request('https://example.test/api/session',{
      method:body ? 'POST' : 'GET',headers,body:body ? JSON.stringify(body) : undefined
    }), db, config);
  }
  const guest = await submit();
  assert.equal((await guest.json()).teacherAccess,'disabled');
  assert.equal((await submit(guest.headers.get('set-cookie').split(';')[0],'',{role:'teacher'})).status,403);
  const signedIn = await submit('','account-1',{role:'teacher'});
  const cookie = signedIn.headers.get('set-cookie').split(';')[0];
  assert.equal((await signedIn.json()).user.role,'teacher');
  assert.equal((await (await submit(cookie,'account-2')).json()).user.role,'student');
  assert.equal((await (await submit(cookie,'account-1',null,{...options,teacherPassword:'example-operator-password'})).json()).user.role,'student');
  db.close();
});

test('Only teachers evaluate the current approved library from a student perspective',async () => {
  const db=openLocalDatabase(':memory:');
  try {
    const user=client(db);
    await user.request('session');
    assert.equal((await user.request('evaluation')).status,403);
    await user.request('session','POST',{role:'teacher'});
    const baseline=await user.request('evaluation');
    assert.equal(baseline.status,200);
    assert.equal(baseline.passed,baseline.total);
    assert.equal(baseline.total,30);
    assert.equal(baseline.accuracy,100);
    assert.deepEqual(baseline.mismatches,[]);
    const {document:current}=await user.request('documents/ai-intro');
    const {document:revision}=await user.request('manage','POST',{...current,documentId:current.id,access:'faculty'});
    assert.equal((await user.request('evaluation')).accuracy,100);
    assert.equal((await user.request('manage/'+revision.id+'/review','POST',{decision:'approve'})).status,200);
    const updated=await user.request('evaluation');
    assert(updated.accuracy<100);
    assert(updated.mismatches.some(item=>item.id==='sv01' && item.reasons.length));
  } finally {db.close();}
});

const modelEnv = {GEMINI_API_KEY:'gemini-unit-test-key'};

async function ragClient(t) {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const options = {modelEnv:{...modelEnv}};
  const user = client(db, options);
  await user.request('session');
  return {user, options};
}

function completion(payload, finishReason = 'STOP') {
  return Response.json({candidates:[{finishReason, content:{role:'model', parts:[{text:JSON.stringify(payload)}]}}]});
}

function geminiContext(requestBody) {
  return JSON.parse(requestBody.contents.find(content => content.role === 'user').parts[0].text);
}

function generatedClaim(text, sources, quotes) {
  const evidence = quotes.map(quote => ({sourceId:sources.find(source => source.quote.includes(quote)).id, quote}));
  return {status:'answered', claims:[{text, evidence}]};
}

const indexTopic = 'Chỉ số giá Laspeyres';
const indexDefinition = 'Chỉ số giá Laspeyres dùng lượng tiêu dùng của kỳ gốc làm trọng số.';
const indexInterpretation = 'Chỉ số giá Laspeyres bằng 110 nghĩa là chi phí của giỏ hàng gốc tăng 10%.';

async function indexDocument(user, text, {courseId = 'EC101', access = 'course', approve = true} = {}) {
  const {document} = await user.request('manage', 'POST', {
    title:indexTopic, type:'Bài giảng', courseId, access, sections:[{title:indexTopic, text}]
  });
  if (approve) {
    const review = await user.request('manage/' + document.id + '/review', 'POST', {decision:'approve'});
    assert.equal(review.status, 200);
  }
  return document.id;
}

test('Academic generation synthesizes approved evidence and persists verifiable citations', async t => {
  const {user} = await ragClient(t);
  await user.request('session', 'POST', {role:'teacher'});
  const definitionId = await indexDocument(user, indexDefinition);
  const interpretationId = await indexDocument(user, indexInterpretation);
  const restricted = [
    ['Ghi chú riêng của giảng viên.', {access:'faculty'}],
    ['Đoạn tài liệu đang chờ duyệt.', {approve:false}],
    ['Trích dẫn từ học phần kinh tế thực nghiệm.', {courseId:'EX201'}],
    ['Trích dẫn từ học phần trí tuệ nhân tạo.', {courseId:'CS101'}]
  ];
  for (const [note, scope] of restricted) await indexDocument(user, indexTopic + '. ' + note, scope);
  await user.request('session', 'POST', {role:'student'});

  const request = {mode:'academic', courseId:'EC101', question:indexTopic + ' dùng trọng số nào và mức 110 có ý nghĩa gì?'};
  const synthesis = 'Khi giữ nguyên lượng tiêu dùng kỳ gốc, mức chỉ số 110 cho thấy giỏ hàng đó đắt hơn 10%.';
  const network = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init.body);
    const prompt = geminiContext(body);
    return completion(generatedClaim(synthesis, prompt.sources, [indexDefinition, indexInterpretation]));
  });
  const {answer, conversationId} = await user.request('ask', 'POST', request);
  assert.equal(network.mock.callCount(), 1);
  const [url, init] = network.mock.calls[0].arguments;
  const endpoint = new URL(url);
  assert.equal(endpoint.origin, 'https://generativelanguage.googleapis.com');
  assert.equal(endpoint.pathname, '/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(endpoint.search, '');
  assert.equal(init.method, 'POST');
  assert.equal(new Headers(init.headers).get('x-goog-api-key'), modelEnv.GEMINI_API_KEY);
  assert(!init.body.includes(modelEnv.GEMINI_API_KEY));
  const body = JSON.parse(init.body);
  assert(body.systemInstruction.parts[0].text);
  assert.equal(geminiContext(body).question, request.question);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  const schema = body.generationConfig.responseJsonSchema;
  assert.deepEqual(new Set(schema.required), new Set(['status','claims']));
  const claim = schema.properties.claims.items;
  assert.deepEqual(new Set(claim.required), new Set(['text','evidence']));
  const evidence = claim.properties.evidence.items;
  assert.deepEqual(new Set(evidence.required), new Set(['sourceId','quote']));
  assert.equal(evidence.properties.sourceId.type, 'integer');
  assert.equal(evidence.properties.quote.type, 'string');
  for (const [note] of restricted) assert(!init.body.includes(note), note);
  assert.equal(answer.answerMethod, 'generated');
  assert.equal(answer.generationProvider, 'gemini');
  assert.equal(answer.status, 'answered');
  assert.equal(answer.items.length, 1);
  assert.equal(answer.items[0].text, synthesis);
  const sources = answer.items[0].citationIds.map(number => answer.citations[number - 1]);
  assert.deepEqual(new Set(sources.map(source => source.documentId)), new Set([definitionId, interpretationId]));
  for (const source of sources) {
    const {document} = await user.request('documents/' + source.documentId + '?version=' + source.version);
    assert.equal(document.version, source.version);
    const section = document.sections.find(item => item.id === source.sectionId);
    assert.equal(source.quote, section.text);
  }
  const {conversation} = await user.request('conversations/' + conversationId);
  assert.deepEqual(conversation.messages[0].answer.items, answer.items);
  assert.equal((await user.request('ask', 'POST', request)).answer.cached, true);
  assert.equal(network.mock.callCount(), 1);

  await user.request('session', 'POST', {role:'teacher'});
  const {document} = await user.request('documents/' + definitionId);
  const {document:revision} = await user.request('manage', 'POST', {...document, documentId:definitionId, access:'faculty'});
  await user.request('manage/' + revision.id + '/review', 'POST', {decision:'approve'});
  await user.request('session', 'POST', {role:'student'});
  network.mock.mockImplementation(async () => completion({status:'insufficient', claims:[]}));
  const follow = await user.request('ask', 'POST', {...request, conversationId, question:'Nói rõ hơn'});
  assert.equal(follow.answer.status, 'insufficient');
  assert.equal(network.mock.callCount(), 2);
  const followBody = JSON.parse(network.mock.calls[1].arguments[1].body);
  const followPrompt = geminiContext(followBody);
  assert(followPrompt.previousQuestions.includes(request.question));
  assert(followPrompt.sources.some(source => source.quote.includes(indexInterpretation)));
  assert(!JSON.stringify(followBody.contents).includes(indexDefinition));
  assert(!JSON.stringify(followBody.contents).includes(synthesis));
  const updated = await user.request('conversations/' + conversationId);
  assert.deepEqual(updated.conversation.messages[0].answer.citations, []);
});

test('Only academic questions with accessible evidence reach the generator', async t => {
  const {user} = await ragClient(t);
  const network = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:503}));
  const question = 'Học có giám sát là gì?';
  for (const mode of ['hub','learning']) {
    const {answer} = await user.request('ask', 'POST', {mode, question});
    assert.equal(answer.status, 'answered');
  }
  const guarded = await user.request('ask', 'POST', {mode:'academic', question:'Làm hộ bài thi về học có giám sát'});
  assert.equal(guarded.answer.status, 'guarded');
  const missing = await user.request('ask', 'POST', {mode:'academic', question:'Geochronometry zircons?'});
  assert.equal(missing.answer.status, 'insufficient');
  assert.deepEqual(missing.answer.citations, []);
  assert.equal(missing.answer.answerMethod, 'insufficient');
  assert.equal(network.mock.callCount(), 0);
});

test('Enabling the model bypasses cached extracts and failed calls can be retried', async t => {
  const {user, options} = await ragClient(t);
  const ask = () => user.request('ask', 'POST', {mode:'academic', question:'Học có giám sát là gì?'});
  delete options.modelEnv.GEMINI_API_KEY;
  const network = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:503}));
  const baseline = (await ask()).answer;
  assert.equal(baseline.answerMethod, 'extractive');
  assert.equal((await ask()).answer.cached, true);
  assert.equal(network.mock.callCount(), 0);

  options.modelEnv.GEMINI_API_KEY = modelEnv.GEMINI_API_KEY;
  const offline = (await ask()).answer;
  assert.equal(network.mock.callCount(), 1);
  assert.equal(offline.cached, false);
  assert.equal(offline.answerMethod, 'extractive');
  assert.equal(offline.generationFallback, 'model_unavailable');
  assert.deepEqual(offline.items, baseline.items);
  assert.deepEqual(offline.citations, baseline.citations);
  network.mock.mockImplementation(async () => completion({unexpected:'dữ liệu sai cấu trúc'}));
  const malformed = (await ask()).answer;
  assert.equal(network.mock.callCount(), 2);
  assert.equal(malformed.answerMethod, 'extractive');
  assert.equal(malformed.generationFallback, 'invalid_response');
  assert.deepEqual(malformed.items, baseline.items);

  const invented = 'Kết quả này sử dụng một đoạn chứng cứ không tồn tại.';
  const valid = {text:'Dữ liệu có nhãn cung cấp cả đầu vào và đầu ra cần dự đoán.', evidence:[{sourceId:1, quote:baseline.items[0].text}]};
  for (const evidence of [[{sourceId:1, quote:invented}], [{sourceId:999, quote:baseline.citations[0].quote}], []]) {
    network.mock.mockImplementation(async () => completion({status:'answered', claims:[valid, {text:invented, evidence}]}));
    const rejected = (await ask()).answer;
    assert.equal(rejected.generationFallback, 'invalid_response');
    assert.deepEqual(rejected.items, baseline.items);
  }
  network.mock.mockImplementation(async () => completion({status:'insufficient', claims:[]}));
  const abstained = (await ask()).answer;
  assert.equal(network.mock.callCount(), 6);
  assert.equal(abstained.status, 'insufficient');
  assert.equal(abstained.answerMethod, 'insufficient');
  assert.deepEqual(abstained.citations, []);
  assert.deepEqual(abstained.documents, []);
});

test('Gemini rejects blocked or truncated candidates and caches complete replies by model', async t => {
  const {user, options} = await ragClient(t);
  const ask = async (question = 'Khi nào dùng học có giám sát?') => (await user.request('ask', 'POST', {mode:'academic', question})).answer;
  const payload = {status:'insufficient', claims:[]};
  const network = t.mock.method(globalThis, 'fetch', async () => Response.json({promptFeedback:{blockReason:'SAFETY'}}));
  const blockedPrompt = await ask('Học có giám sát là gì?');
  assert.equal(blockedPrompt.status, 'guarded');
  assert.equal(blockedPrompt.generationFallback, 'provider_blocked');
  assert.deepEqual(blockedPrompt.citations, []);
  network.mock.mockImplementation(async () => completion(payload, 'SAFETY'));
  const blockedCandidate = await ask('Học có giám sát cần nhãn gì?');
  assert.equal(blockedCandidate.status, 'guarded');
  assert.equal(blockedCandidate.generationFallback, 'provider_blocked');
  assert.deepEqual(blockedCandidate.citations, []);
  network.mock.mockImplementation(async () => completion(payload, 'MAX_TOKENS'));
  const truncated = await ask();
  assert.equal(truncated.answerMethod, 'extractive');
  assert.equal(truncated.generationFallback, 'invalid_response');

  network.mock.mockImplementation(async () => completion(payload));
  assert.equal((await ask()).answerMethod, 'insufficient');
  assert.equal((await ask()).cached, true);
  assert.equal(network.mock.callCount(), 4);
  options.modelEnv.GEMINI_MODEL = 'gemini-test-alternate';
  assert.equal((await ask()).cached, false);
  assert.equal(network.mock.callCount(), 5);
  assert.equal(new URL(network.mock.calls[4].arguments[0]).pathname, '/v1beta/models/gemini-test-alternate:generateContent');
  delete options.modelEnv.GEMINI_MODEL;
  assert.equal((await ask()).cached, true);
  assert.equal(network.mock.callCount(), 5);
});
