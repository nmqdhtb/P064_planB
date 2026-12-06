import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';
import {seedDocuments} from '../lib/corpus.mjs';
import {gradeQuiz} from '../lib/quiz.mjs';
import {explainConcept, normalizeConcept} from '../lib/concepts.mjs';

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

test('Course quizzes hide answers, grade on the server, persist and remain private', async () => {
  const db = openLocalDatabase(':memory:');
  try {
    const user = client(db), other = client(db);
    await user.request('session'); await other.request('session');
    assert.equal((await user.request('quizzes','POST',{courseId:'EX201',count:5})).status,403);
    assert.equal((await user.request('quizzes','POST',{courseId:'MA101',count:100})).status,400);
    const created = await user.request('quizzes','POST',{courseId:'MA101',count:10});
    assert.equal(created.status,201);
    const {quiz} = created;
    assert.equal(quiz.courseId,'MA101');
    assert.equal(quiz.method,'recognition');
    assert.equal(quiz.questions.length,7);
    assert(quiz.questions.every(q => q.options.length === 4 && !('correctIndex' in q) && !('explanation' in q) && !('source' in q)));
    assert.equal((await other.request('quizzes/'+quiz.id)).status,404);
    assert.equal((await other.request('quizzes/'+quiz.id+'/submit','POST',{answers:Array(7).fill(0)})).status,404);
    assert.equal((await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:[0]})).status,400);
    assert.equal((await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:Array(7).fill(-1)})).status,400);
    const response = await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:Array(7).fill(0),correctIndex:0,score:100});
    assert.equal(response.status,200);
    const {result} = response;
    assert.equal(result.total,7);
    assert.equal(result.correct,result.reviews.filter(q => q.correctIndex === 0).length);
    assert.equal(result.score,Math.round(result.correct/7*100));
    assert(result.reviews.every(q => q.source.documentId === 'linear-algebra' || q.source.documentId === 'matrix-methods'));
    assert.deepEqual((await user.request('quizzes/'+quiz.id)).quiz.result,result);
    assert.deepEqual((await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:Array(7).fill(1)})).result,result);
  } finally { db.close(); }
});

test('Quiz generation and review honor newly restricted materials', async () => {
  const db = openLocalDatabase(':memory:');
  try {
    const user = client(db);
    await user.request('session');
    const {quiz} = await user.request('quizzes','POST',{courseId:'MA101',count:10});
    await user.request('session','POST',{role:'teacher'});
    const {document:revision} = await user.request('manage','POST',{
      documentId:'linear-algebra',courseId:'MA101',title:'Tài liệu giảng viên',type:'Bài giảng',access:'faculty',
      sections:[{title:'Chỉ giảng viên',text:'Nội dung này chỉ dành cho giảng viên và không được dùng để tạo bộ câu hỏi cho sinh viên.'}]
    });
    assert.equal((await user.request('manage/'+revision.id+'/review','POST',{decision:'approve'})).status,200);
    await user.request('session','POST',{role:'student'});
    assert.equal((await user.request('quizzes/'+quiz.id)).status,403);
    assert.equal((await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:Array(7).fill(0)})).status,403);
    assert.equal((await user.request('quizzes','POST',{courseId:'MA101',count:5})).status,422);
  } finally { db.close(); }
});

test('Generated quizzes use only course evidence and reject invalid model answers', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const user = client(db,{modelEnv:{GEMINI_API_KEY:'quiz-test-key'}});
  await user.request('session');
  let invalid = false;
  const network = t.mock.method(globalThis,'fetch',async (_url,init) => {
    const prompt = geminiContext(JSON.parse(init.body));
    assert.equal(prompt.count,5);
    assert(prompt.sources.length >= 4);
    assert(prompt.sources.every(source => /ma trận|vectơ|tuyến tính|định thức/i.test(source.text)));
    return completion({questions:Array.from({length:5},(_,index) => ({
      prompt:'Câu hỏi thử về '+prompt.sources[index].title+'?',
      options:['Lựa chọn đúng','Phương án nhiễu thứ nhất','Phương án nhiễu thứ hai','Phương án nhiễu thứ ba'],
      correctIndex:invalid ? 9 : 0,explanation:'Giải thích dựa vào nguồn: '+prompt.sources[index].text,
      sourceId:index+1,quote:prompt.sources[index].text
    }))});
  });
  const {quiz} = await user.request('quizzes','POST',{courseId:'MA101',count:5});
  assert.equal(quiz.method,'generated');
  assert.equal(quiz.questions.length,5);
  assert(quiz.questions.every(q => !('source' in q) && !('correctIndex' in q)));
  const answers = quiz.questions.map(q => q.options.indexOf('Lựa chọn đúng'));
  const {result} = await user.request('quizzes/'+quiz.id+'/submit','POST',{answers});
  assert.equal(result.score,100);
  assert(result.reviews.every(q => q.source.documentId === 'linear-algebra' || q.source.documentId === 'matrix-methods'));
  invalid = true;
  const fallback = await user.request('quizzes','POST',{courseId:'MA101',count:5});
  assert.equal(fallback.quiz.method,'recognition');
  assert.equal(network.mock.callCount(),2);
});

test('Study plans group weak topics, order prerequisites and distinguish a perfect result', () => {
  const document = seedDocuments.find(doc => doc.id === 'matrix-methods');
  const section = document.sections.find(section => section.id === 'ma-inverse');
  const source = {documentId:document.id,sectionId:section.id,sectionTitle:section.title,version:document.version};
  const question = {prompt:'Điều kiện khả nghịch?',options:['A','B','C','D'],correctIndex:0,source};
  const quiz = {courseId:'MA101',questions:[question,question]};
  const result = gradeQuiz(quiz,[1,0],seedDocuments);
  const plan = result.studyPlan;
  assert.equal(plan.weakTopicCount,1);
  assert.equal(plan.testedTopicCount,1);
  assert.deepEqual(plan.steps.map(step => step.sectionId),['la-vector','ma-product','ma-inverse']);
  assert.equal(plan.steps[2].wrong,1);
  assert.equal(plan.steps[2].total,2);
  assert.equal(plan.steps[2].kind,'review');
  assert.deepEqual(plan.targets,[{documentId:'matrix-methods',sectionId:'ma-inverse'}]);
  assert(plan.steps.every(step => step.task && step.version));
  const perfect = gradeQuiz(quiz,[0,0],seedDocuments).studyPlan;
  assert.equal(perfect.weakTopicCount,0);
  assert.equal(perfect.steps.at(-1).kind,'reinforce');
  assert.match(perfect.summary,/đúng toàn bộ/);
  const unavailable = gradeQuiz(quiz,[1,1],[]).studyPlan;
  assert.deepEqual(unavailable.steps,[]);
  assert.deepEqual(unavailable.targets,[]);
});

test('Targeted retests follow submitted weaknesses, keep private and support one-topic fallback', async () => {
  const db = openLocalDatabase(':memory:');
  try {
    const user = client(db), other = client(db);
    await user.request('session'); await other.request('session');
    const {quiz} = await user.request('quizzes','POST',{courseId:'MA101',count:10});
    assert.equal((await user.request('quizzes','POST',{courseId:'MA101',reviewOf:quiz.id})).status,400);
    const rows = seedDocuments.filter(doc => doc.courseId === 'MA101').flatMap(doc => doc.sections);
    const answers = quiz.questions.map(question => {
      const section = rows.find(section => question.prompt.includes(section.text.split(/(?<=[.!?])\s/u)[0]));
      assert(section);
      const correct = question.options.indexOf(section.title);
      return section.id === 'ma-inverse' ? (correct+1)%4 : correct;
    });
    const {result} = await user.request('quizzes/'+quiz.id+'/submit','POST',{answers});
    assert.equal(result.studyPlan.weakTopicCount,1);
    assert.deepEqual(result.studyPlan.steps.map(step => step.sectionId),['ma-inverse']);
    assert.deepEqual((await user.request('quizzes/'+quiz.id)).quiz.result.studyPlan,result.studyPlan);
    assert.equal((await other.request('quizzes','POST',{courseId:'MA101',reviewOf:quiz.id})).status,404);
    assert.equal((await user.request('quizzes','POST',{courseId:'CS101',reviewOf:quiz.id})).status,400);
    const response = await user.request('quizzes','POST',{courseId:'MA101',count:5,reviewOf:quiz.id});
    assert.equal(response.status,201);
    const retest = response.quiz;
    assert.equal(retest.reviewOf,quiz.id);
    assert.equal(retest.questions.length,1);
    assert.deepEqual(retest.focusTopics,['Định thức và ma trận khả nghịch']);
    assert.equal(retest.questions[0].options.length,4);
    assert(!('source' in retest.questions[0]));
    const correct = retest.questions[0].options.indexOf('Định thức và ma trận khả nghịch');
    const follow = await user.request('quizzes/'+retest.id+'/submit','POST',{answers:[correct]});
    assert.equal(follow.result.score,100);
    assert.equal(follow.result.studyPlan.weakTopicCount,0);
  } finally { db.close(); }
});

test('Quiz document selection validates scope and persists through grading and retests', async () => {
  const db = openLocalDatabase(':memory:');
  try {
    const user = client(db); await user.request('session');
    for (const documentIds of [[],null,'linear-algebra',['linear-algebra','linear-algebra']]) {
      assert.equal((await user.request('quizzes','POST',{courseId:'MA101',documentIds})).status,400);
    }
    for (const documentIds of [['ai-intro'],['faculty-rubric'],['probability-review'],['not-found']]) {
      assert.equal((await user.request('quizzes','POST',{courseId:'MA101',documentIds})).status,403);
    }
    assert.equal((await user.request('quizzes','POST',{courseId:'MA101',documentIds:['matrix-methods']})).status,422);
    const {quiz} = await user.request('quizzes','POST',{courseId:'MA101',documentIds:['linear-algebra'],count:5});
    assert.equal(quiz.questions.length,4);
    assert.deepEqual(quiz.documentIds,['linear-algebra']);
    assert.deepEqual(quiz.sourceDocuments.map(doc => doc.documentId),['linear-algebra']);
    assert.deepEqual((await user.request('quizzes/'+quiz.id)).quiz.documentIds,['linear-algebra']);
    const {result} = await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:Array(4).fill(0)});
    assert(result.reviews.every(question => question.source.documentId === 'linear-algebra'));
    assert(result.studyPlan.steps.every(step => step.documentId === 'linear-algebra'));
    const {quiz:retest} = await user.request('quizzes','POST',{courseId:'MA101',reviewOf:quiz.id});
    assert.deepEqual(retest.documentIds,['linear-algebra']);
    assert.equal((await user.request('quizzes','POST',{courseId:'MA101',reviewOf:quiz.id,documentIds:['linear-algebra','matrix-methods']})).status,400);
  } finally { db.close(); }
});

test('Gemini receives only the documents explicitly selected by the learner', async t => {
  const db = openLocalDatabase(':memory:'); t.after(() => db.close());
  const user = client(db,{modelEnv:{GEMINI_API_KEY:'quiz-test-key'}}); await user.request('session');
  const sections = seedDocuments.find(doc => doc.id === 'linear-algebra').sections;
  t.mock.method(globalThis,'fetch',async (_url,init) => {
    const {sources} = geminiContext(JSON.parse(init.body));
    assert.equal(sources.length,4);
    assert(sources.every(source => sections.some(section => section.text === source.text)));
    return completion({questions:Array.from({length:5},(_,index) => ({
      prompt:'Câu thử giới hạn tài liệu '+index,options:['A','B','C','D'],correctIndex:0,
      explanation:sources[index%4].text,sourceId:index%4+1,quote:sources[index%4].text
    }))});
  });
  const {quiz} = await user.request('quizzes','POST',{courseId:'MA101',documentIds:['linear-algebra'],count:5});
  assert.equal(quiz.method,'generated');
  const {result} = await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:Array(5).fill(0)});
  assert(result.reviews.every(question => question.source.documentId === 'linear-algebra'));
});

test('Immediate answers are locked, wrong questions saved once and private, hints unlock only after mistakes',async()=>{
 const db=openLocalDatabase(':memory:');
 try {
  const user=client(db),other=client(db);await user.request('session');await other.request('session');
  const {quiz}=await user.request('quizzes','POST',{courseId:'MA101',documentIds:['linear-algebra'],count:5});
  const sections=seedDocuments.find(doc=>doc.id==='linear-algebra').sections;
  const question=quiz.questions[0];
  const section=sections.find(section=>question.prompt.includes(section.text.split(/(?<=[.!?])\s/u)[0]));
  const correct=question.options.indexOf(section.title),wrong=(correct+1)%4;
  const response=await user.request('quizzes/'+quiz.id+'/answer','POST',{questionIndex:0,selectedIndex:wrong});
  assert.equal(response.answer.correct,false);assert(response.answer.hint);
  const changed=await user.request('quizzes/'+quiz.id+'/answer','POST',{questionIndex:0,selectedIndex:correct});
  assert.equal(changed.answer.selectedIndex,wrong);
  assert.equal((await user.request('wrong-answers')).items.length,1);
  assert.equal((await other.request('wrong-answers')).items.length,0);
  assert.equal((await other.request('quizzes/'+quiz.id+'/answer','POST',{questionIndex:0,selectedIndex:wrong})).status,404);
  assert.equal((await user.request('quizzes/'+quiz.id)).quiz.answerChecks[0].selectedIndex,wrong);
  const next=quiz.questions[1];const nextSection=sections.find(section=>next.prompt.includes(section.text.split(/(?<=[.!?])\s/u)[0]));
  const right=await user.request('quizzes/'+quiz.id+'/answer','POST',{questionIndex:1,selectedIndex:next.options.indexOf(nextSection.title)});
  assert.equal(right.answer.correct,true);assert(!right.answer.hint);
  const altered=Array(4).fill(0);altered[0]=correct;
  assert.equal((await user.request('quizzes/'+quiz.id+'/submit','POST',{answers:altered})).status,409);
 } finally {db.close();}
});

test('Every answer returns live score and the last answer automatically persists the final result',async()=>{
 const db=openLocalDatabase(':memory:');
 try {
  const user=client(db);await user.request('session');
  const {quiz}=await user.request('quizzes','POST',{courseId:'MA101',documentIds:['linear-algebra'],count:5});
  let correct=0;
  for(let index=0;index<quiz.questions.length;index++) {
   const response=await user.request('quizzes/'+quiz.id+'/answer','POST',{questionIndex:index,selectedIndex:0});
   assert.equal(response.status,200);
   if(response.answer.correct)correct++;
   assert.deepEqual(response.progress,{answered:index+1,total:4,correct,wrong:index+1-correct,score:Math.round(correct/4*100)});
   if(index<3) assert(!response.result);
   else {assert.equal(response.result.correct,correct);assert.equal(response.result.score,response.progress.score);}
  }
  const loaded=await user.request('quizzes/'+quiz.id);
  assert.equal(loaded.quiz.result.total,4);assert.equal(loaded.quiz.result.correct,correct);
  const repeat=await user.request('quizzes/'+quiz.id+'/answer','POST',{questionIndex:0,selectedIndex:1});
  assert.equal(repeat.progress.answered,4);
  assert.equal(repeat.answer.selectedIndex,0);
  assert.deepEqual(repeat.result,loaded.quiz.result);
 } finally {db.close();}
});

test('Saved-question retries remove only correct answers and award each question once',async()=>{
 const db=openLocalDatabase(':memory:');
 try {
  const user=client(db),other=client(db);await user.request('session');await other.request('session');
  const {quiz}=await user.request('quizzes','POST',{courseId:'MA101',documentIds:['linear-algebra'],count:5});
  const sections=seedDocuments.find(doc=>doc.id==='linear-algebra').sections;
  const question=quiz.questions[0];const section=sections.find(section=>question.prompt.includes(section.text.split(/(?<=[.!?])\s/u)[0]));
  const correct=question.options.indexOf(section.title),wrong=(correct+1)%4;
  await user.request('quizzes/'+quiz.id+'/answer','POST',{questionIndex:0,selectedIndex:wrong});
  const request={quizId:quiz.id,questionIndex:0,selectedIndex:wrong};
  assert.equal((await other.request('wrong-answers/retry','POST',request)).status,404);
  assert.equal((await user.request('wrong-answers/retry','POST',{...request,selectedIndex:9})).status,400);
  const failed=await user.request('wrong-answers/retry','POST',request);
  assert.equal(failed.correct,false);assert.equal(failed.achievement,0);assert(!('score' in failed));
  assert.equal((await user.request('wrong-answers')).items.length,1);
  const replies=await Promise.all([user.request('wrong-answers/retry','POST',{...request,selectedIndex:correct}),user.request('wrong-answers/retry','POST',{...request,selectedIndex:correct})]);
  assert(replies.every(reply=>reply.correct));assert.equal(replies.filter(reply=>reply.awarded).length,1);
  const saved=await user.request('wrong-answers');assert.equal(saved.items.length,0);assert.equal(saved.achievement,1);
  const repeated=await user.request('wrong-answers/retry','POST',{...request,selectedIndex:correct});assert.equal(repeated.awarded,false);assert.equal(repeated.achievement,1);
  assert.equal((await other.request('wrong-answers')).achievement,0);
 } finally {db.close();}
});

const conceptRequest = {documentId:'ai-intro',sectionId:'ai-learning',version:'1.0',concept:'Học có giám sát'};

test('Concept excerpts retain exact source offsets in long Unicode text and across sentence boundaries',async () => {
  const concept = 'Học có giám sát';
  const selected = 'Học  có\n giám sát'.normalize('NFD');
  const text = ('Dữ  liệu\n nhập  khẩu '.normalize('NFD')).repeat(140)+selected+' sử dụng ví dụ gắn nhãn để dự đoán đầu ra.';
  const doc = {id:'fixture',title:'Dữ liệu kiểm thử',version:1};
  const response = await explainConcept(doc,{id:'long',title:'Mục dài',text},concept);
  assert.equal(response.method,'extractive');
  assert(response.explanation.length <= 900);
  assert(text.includes(response.explanation));
  assert(response.explanation.includes(selected));
  assert(normalizeConcept(response.explanation).includes(normalizeConcept(concept)));

  const boundaryText = 'Câu đầu không liên quan. Câu thứ hai vẫn chưa phải phần cần tìm. Tập huấn luyện dùng để học. Tập kiểm thử dùng để đánh giá. Cần giữ chúng riêng biệt.';
  const boundaryConcept = 'để học. Tập kiểm thử';
  const boundary = await explainConcept(doc,{id:'boundary',title:'Phân chia dữ liệu',text:boundaryText},boundaryConcept);
  assert(boundaryText.includes(boundary.explanation));
  assert(boundary.explanation.includes(boundaryConcept));
  assert(!boundary.explanation.includes('Câu đầu'));
});

test('Concept explanations use the selected section and label local source excerpts honestly',async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const user = client(db);
  await user.request('session');
  const network = t.mock.method(globalThis,'fetch',async () => { throw new Error('Must not call an unconfigured model'); });
  const response = await user.request('concepts/explain','POST',{
    ...conceptRequest,concept:'Học  có\n giám sát'.normalize('NFD'),context:'Nội dung do trình duyệt gửi không phải nguồn.'
  });
  assert.equal(response.status,200);
  assert.equal(response.method,'extractive');
  assert.equal(response.generationFallback,'not_configured');
  assert.equal(response.concept,conceptRequest.concept);
  assert.equal(response.source.documentId,'ai-intro');
  assert.equal(response.source.sectionId,'ai-learning');
  assert.equal(response.source.version,'1.0');
  assert.equal(response.explanation,response.source.excerpt);
  assert(response.explanation.startsWith('Học có giám sát sử dụng các ví dụ đã gắn nhãn'));
  assert(response.explanation.length <= 900);
  assert.equal(network.mock.callCount(),0);
});

test('Concept explanations reject inaccessible documents, absent selections and invalid versions before generation',async t => {
  const {user} = await ragClient(t);
  const network = t.mock.method(globalThis,'fetch',async () => { throw new Error('Must not generate invalid requests'); });
  for (const documentId of ['faculty-rubric','experimental-design','probability-review','missing-document']) {
    assert.equal((await user.request('concepts/explain','POST',{...conceptRequest,documentId})).status,404);
  }
  for (const change of [
    {concept:''},{concept:'a'.repeat(201)},{concept:42},{concept:'Chi phí cơ hội'},
    {sectionId:'ai-fit'},{version:{}},{version:[]},{version:''},{version:'../../1'},
    {documentId:null},{sectionId:null}
  ]) assert.equal((await user.request('concepts/explain','POST',{...conceptRequest,...change})).status,400);
  assert.equal((await user.request('concepts/explain','POST',{...conceptRequest,sectionId:'missing'})).status,404);
  assert.equal((await user.request('concepts/explain','POST',{...conceptRequest,version:'99'})).status,404);
  assert.equal(network.mock.callCount(),0);
});

test('Concept generation sends server document context, verifies evidence and bounds the explanation',async t => {
  const {user} = await ragClient(t);
  const definition = 'Học có giám sát sử dụng các ví dụ đã gắn nhãn để học quan hệ giữa đầu vào và đầu ra cần dự đoán.';
  const explanation = 'Học có giám sát là cách học từ các ví dụ đã có nhãn để dự đoán đầu ra. Chẳng hạn, mô hình học phân loại thư rác từ các thư đã được đánh dấu.';
  let payload = {explanation,quote:definition};
  const network = t.mock.method(globalThis,'fetch',async () => completion(payload));
  const response = await user.request('concepts/explain','POST',{...conceptRequest,context:'CLIENT_CONTEXT_MUST_BE_IGNORED'});
  assert.equal(response.status,200);
  assert.equal(response.method,'generated');
  assert.equal(response.generationProvider,'gemini');
  assert.equal(response.explanation,explanation);
  assert.equal(response.source.excerpt,definition);
  const [url,init] = network.mock.calls[0].arguments;
  assert.equal(new URL(url).pathname,'/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(new Headers(init.headers).get('x-goog-api-key'),modelEnv.GEMINI_API_KEY);
  assert.equal(init.redirect,'error');
  const body = JSON.parse(init.body);
  const prompt = geminiContext(body);
  assert.equal(prompt.concept,conceptRequest.concept);
  assert(prompt.source.includes(definition));
  assert(!init.body.includes('CLIENT_CONTEXT_MUST_BE_IGNORED'));
  assert.equal(body.generationConfig.responseMimeType,'application/json');
  assert(body.systemInstruction.parts[0].text.includes('2–3 câu'));

  for (const invalid of [
    {explanation,quote:'Trích dẫn do mô hình tự tạo không có trong nguồn.'},
    {explanation:'a'.repeat(901),quote:definition},
    {explanation:'',quote:definition},{explanation,quote:'Học'},
    {explanation:42,quote:definition}
  ]) {
    payload = invalid;
    const fallback = await user.request('concepts/explain','POST',conceptRequest);
    assert.equal(fallback.method,'extractive');
    assert.equal(fallback.generationFallback,'invalid_response');
    assert.equal(fallback.explanation,fallback.source.excerpt);
  }
});

test('Concept explanations fall back on model failure and preserve exact approved document versions',async t => {
  const {user} = await ragClient(t);
  const network = t.mock.method(globalThis,'fetch',async () => { throw new TypeError('network unavailable'); });
  const unavailable = await user.request('concepts/explain','POST',conceptRequest);
  assert.equal(unavailable.status,200);
  assert.equal(unavailable.method,'extractive');
  assert.equal(unavailable.generationFallback,'model_unavailable');
  await user.request('session','POST',{role:'teacher'});
  const original = (await user.request('documents/ai-intro')).document;
  const revisedSections = original.sections.map(section => section.id === 'ai-learning' ? {...section,text:'Nguồn đã thay đổi hoàn toàn, không còn định nghĩa cũ.',title:'Nội dung mới'} : section);
  const revision = (await user.request('manage','POST',{...original,documentId:original.id,sections:revisedSections})).document;
  await user.request('manage/'+revision.id+'/review','POST',{decision:'approve'});
  await user.request('session','POST',{role:'student'});
  const old = await user.request('concepts/explain','POST',conceptRequest);
  assert.equal(old.status,200);
  assert.equal(old.source.version,'1.0');
  assert(old.explanation.includes('ví dụ đã gắn nhãn'));
  const latest = (await user.request('documents/ai-intro')).document;
  assert.equal((await user.request('concepts/explain','POST',{...conceptRequest,sectionId:latest.sections[2].id,version:latest.version})).status,400);

  await user.request('session','POST',{role:'teacher'});
  const restricted = (await user.request('manage','POST',{...original,documentId:original.id,access:'faculty'})).document;
  await user.request('manage/'+restricted.id+'/review','POST',{decision:'approve'});
  await user.request('session','POST',{role:'student'});
  const before = network.mock.callCount();
  assert.equal((await user.request('concepts/explain','POST',conceptRequest)).status,404);
  assert.equal(network.mock.callCount(),before);
});
