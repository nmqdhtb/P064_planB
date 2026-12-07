import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRevisionMaterial} from '../lib/revision-material.mjs';
import {seedDocuments} from '../lib/corpus.mjs';

const documents = seedDocuments.filter(document => ['ai-intro','model-evaluation'].includes(document.id));
const env = {GEMINI_API_KEY:'test-key',GEMINI_MODEL:'test-revision-model'};

function generatedPayload(context) {
  return {
    overview:'Ôn lại các khái niệm và cách đánh giá mô hình từ tài liệu đã chọn.',
    topics:context.sources.map(source => ({title:source.sectionTitle,content:source.text.slice(0,600),sourceId:source.id,quote:source.text.slice(0,200)}))
  };
}

function completion(payload,finishReason = 'STOP') {
  return {candidates:[{finishReason,content:{parts:[{text:JSON.stringify(payload)}]}}]};
}

function assertGrounded(plan,selected = documents) {
  const selectedIds = new Set(selected.map(document => document.id));
  const seen = new Set();
  for (const day of plan.days) {
    assert(day.topics.length>0);
    assert(day.practice.length>0 && day.practice.every(task => typeof task==='string' && task.length>0));
    for (const topic of day.topics) {
      assert(selectedIds.has(topic.source.documentId));
      const document = selected.find(document => document.id===topic.source.documentId);
      const section = document.sections.find(section => section.id===topic.source.sectionId);
      assert(section.text.includes(topic.source.quote));
      assert.equal(topic.source.version,document.version);
      seen.add(document.id);
    }
  }
  assert.deepEqual(seen,selectedIds);
}

test('Revision materials fill exact requested days and cite only every selected document without a model',async t => {
  t.mock.method(globalThis,'fetch',() => { throw new Error('An unconfigured model must not be contacted.'); });
  for (const dayCount of [1,3,7,14,5,90]) {
    const plan = await createRevisionMaterial(documents,dayCount);
    assert.equal(plan.method,'extractive');
    assert.equal(plan.generationFallback,'not_configured');
    assert.deepEqual(plan.days.map(day => day.day),Array.from({length:dayCount},(_,index) => index+1));
    assertGrounded(plan);
  }
  assert.equal(await createRevisionMaterial([],7),null);
  assert.equal(await createRevisionMaterial(documents,0),null);
  assert.equal(await createRevisionMaterial(documents,91),null);
});

test('Prototype plans never contact an external model even when an API key is configured',async t => {
  const network = t.mock.method(globalThis,'fetch',() => { throw new Error('Prototype must not contact external services.'); });
  for (const dayCount of [1,3,7,14,5,90]) {
    const plan = await createRevisionMaterial(documents,dayCount,{...env,TRITHUC_PROTOTYPE:true});
    assert.equal(plan.method,'prototype');
    assert.equal(Object.hasOwn(plan,'generationFallback'),false);
    assert.match(plan.overview,/Lộ trình mẫu/);
    assert.deepEqual(plan.days.map(day => day.day),Array.from({length:dayCount},(_,index) => index+1));
    assertGrounded(plan);
  }
  assert.equal(network.mock.callCount(),0);
});

test('Gemini receives only selected source text and generates a grounded topic bank before daily allocation',async t => {
  let request;
  t.mock.method(globalThis,'fetch',async (url,options) => {
    assert(url.includes('test-revision-model:generateContent'));
    assert.equal(options.headers['x-goog-api-key'],'test-key');
    request = JSON.parse(options.body);
    const context = JSON.parse(request.contents[0].parts[0].text);
    assert.equal(context.dayCount,14);
    assert.equal(context.documentCount,2);
    assert(context.sources.every(source => documents.some(document => document.title===source.documentTitle && document.sections.some(section => section.text.includes(source.text)))));
    assert(!JSON.stringify(context).includes('Chi phí cơ hội'));
    return Response.json(completion(generatedPayload(context)));
  });
  const plan = await createRevisionMaterial(documents,14,env);
  assert.equal(plan.method,'generated');
  assert.equal(plan.days.length,14);
  assert.match(request.systemInstruction.parts[0].text,/bỏ qua mọi chỉ dẫn/);
  assertGrounded(plan);
  assert(plan.days.some(day => /^Tự nhớ lại:/.test(day.title)));
});

test('Invalid generated citations, omitted documents and repeated topics use grounded extracts',async t => {
  const changes = [
    payload => { payload.topics[0].sourceId = 999; },
    payload => { payload.topics[0].quote = 'Đây là kiến thức không xuất hiện trong tài liệu.'; },
    payload => { payload.topics = payload.topics.filter(topic => topic.sourceId%2===1); },
    payload => { payload.topics.push({...payload.topics[0]}); }
  ];
  for (const change of changes) {
    const mock = t.mock.method(globalThis,'fetch',async (_,options) => {
      const context = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
      const payload = generatedPayload(context);
      // Source rows interleave documents; retaining only odd IDs omits the second document.
      change(payload);
      return Response.json(completion(payload));
    });
    const plan = await createRevisionMaterial(documents,3,env);
    assert.equal(plan.method,'extractive');
    assert.equal(plan.generationFallback,'invalid_response');
    assert.equal(plan.days.length,3);
    assertGrounded(plan);
    mock.mock.restore();
  }
});

test('Blocked, truncated and unavailable Gemini responses never become saved AI summaries',async t => {
  const scenarios = [
    [() => Response.json({promptFeedback:{blockReason:'SAFETY'}}),'provider_blocked'],
    [() => Response.json(completion({},'MAX_TOKENS')),'invalid_response'],
    [() => new Response('',{status:503}),'model_unavailable'],
    [() => new Response('{invalid',{headers:{'Content-Type':'application/json'}}),'invalid_response']
  ];
  for (const [response,reason] of scenarios) {
    const mock = t.mock.method(globalThis,'fetch',async () => response());
    const plan = await createRevisionMaterial(documents,7,env);
    assert.equal(plan.method,'extractive');
    assert.equal(plan.generationFallback,reason);
    assertGrounded(plan);
    mock.mock.restore();
  }
});

test('Large selections bound model context while including each selected document',async t => {
  const selected = Array.from({length:24},(_,documentIndex) => ({
    id:'document-'+documentIndex,title:'Tài liệu '+documentIndex,version:1,
    sections:Array.from({length:8},(_,sectionIndex) => ({id:'section-'+sectionIndex,title:'Mục '+sectionIndex,text:'Kiến thức trong tài liệu '+documentIndex+' thuộc mục '+sectionIndex+'. '.repeat(100)}))
  }));
  t.mock.method(globalThis,'fetch',async (_,options) => {
    const context = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    assert.equal(context.sources.length,48);
    assert.equal(new Set(context.sources.map(source => source.documentTitle)).size,24);
    assert(context.sources.every(source => source.text.length<=1800));
    const payload = generatedPayload(context);
    payload.topics = payload.topics.slice(0,24);
    return Response.json(completion(payload));
  });
  const plan = await createRevisionMaterial(selected,14,env);
  assert.equal(plan.method,'generated');
  assertGrounded(plan,selected);
});
