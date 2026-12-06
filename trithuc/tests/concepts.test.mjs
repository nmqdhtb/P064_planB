import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';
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
