import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';
import {recordStore} from '../server/store.mjs';
import {sessionContext} from '../server/session.mjs';
import {seedDocuments} from '../lib/corpus.mjs';

const prototypeOptions = {modelEnv:{TRITHUC_PROTOTYPE:true,GEMINI_API_KEY:'revision-concept-test-key'}};

function client(database,options = prototypeOptions,initialCookie = '') {
  let cookie = initialCookie;
  return {
    get cookie() { return cookie; },
    async request(path,method = 'GET',value) {
      const response = await handleApi(new Request('https://example.test/api/'+path,{
        method,headers:{cookie,'Content-Type':'application/json'},
        body:value === undefined ? undefined : JSON.stringify(value)
      }),database,options);
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return {status:response.status,...await response.json()};
    }
  };
}

function savedParaphrase() {
  const document = seedDocuments.find(document => document.id==='ai-intro');
  const section = document.sections.find(section => section.id==='ai-agents');
  const source = {
    documentId:document.id,documentTitle:document.title,version:document.version,
    sectionId:section.id,sectionTitle:section.title,quote:section.text
  };
  return {
    id:'saved-paraphrase',title:'Tài liệu ôn đã lưu',courseId:'CS101',courseName:'Nhập môn Trí tuệ nhân tạo',
    dayCount:1,documentIds:[document.id],sourceDocuments:[{documentId:document.id,title:document.title,version:document.version}],
    method:'generated',createdAt:'2026-12-07T00:00:00.000Z',overview:'Ôn lại cách ghi nhớ kiến thức.',
    days:[{day:1,title:'Ôn trọng tâm',overview:'Nội dung của ngày ôn.',topics:[
      {title:'Bộ nhớ chủ động',content:'Hộp kiến thức giúp bạn nhóm các ý đã học thành một cấu trúc dễ nhớ. Hãy tự kể lại ví dụ để kiểm tra mức hiểu.',source},
      {title:'Chủ đề khác',content:'Chu kỳ phản hồi là một khái niệm riêng của trọng tâm thứ hai.',source}
    ],practice:['Tự kể lại kiến thức.']}]
  };
}

async function persistMaterial(database,user,material,options = prototypeOptions) {
  const store = recordStore(database);
  const context = await sessionContext(new Request('https://example.test/api/session',{headers:{cookie:user.cookie}}),store,options);
  assert(await store.save('revision-materials/'+context.personal,material.id,0,material));
}

test('Saved revision terms use their own topic text and remain local in prototype mode',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const network = t.mock.method(globalThis,'fetch',async () => {throw new Error('Prototype must not call a model');});
  const user = client(database);
  await user.request('session');
  const material = savedParaphrase();
  await persistMaterial(database,user,material);
  assert(!material.days[0].topics[0].source.quote.includes('Hộp kiến thức'));
  const response = await user.request('revision-materials/'+material.id+'/explain','POST',{
    day:1,topicIndex:0,concept:'Hộp  kiến\n thức'.normalize('NFD'),context:'CLIENT_CONTEXT_MUST_BE_IGNORED'
  });
  assert.equal(response.status,200);
  assert.equal(response.concept,'Hộp kiến thức');
  assert.equal(response.prototype,true);
  assert.equal(response.method,'extractive');
  assert.equal(response.explanation,material.days[0].topics[0].content);
  assert.equal(response.source.excerpt,response.explanation);
  assert.equal(response.source.documentId,material.id);
  assert.equal(response.source.documentTitle,material.title);
  assert.equal(response.source.version,1);
  assert.equal(response.source.sectionId,'day-1-topic-0');
  assert.equal(response.source.sectionTitle,'Ngày 1 · Bộ nhớ chủ động');
  assert.equal(response.source.revisionMaterialId,material.id);
  assert.equal(response.source.day,1);
  assert.equal(response.source.topicIndex,0);
  assert.deepEqual(response.source.originalSource,material.days[0].topics[0].source);
  const titleTerm = await user.request('revision-materials/'+material.id+'/explain','POST',{day:1,topicIndex:0,concept:'Bộ nhớ chủ động'});
  assert.equal(titleTerm.status,200);
  assert(titleTerm.explanation.includes('Bộ nhớ chủ động'));
  assert.equal(network.mock.callCount(),0);
});

test('Revision term validation rejects other topics, origin-only quotes and client-provided context',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const network = t.mock.method(globalThis,'fetch',async () => {throw new Error('Invalid selection must not call a model');});
  const user = client(database,{modelEnv:{GEMINI_API_KEY:'revision-concept-test-key'}});
  await user.request('session');
  const material = savedParaphrase();
  await persistMaterial(database,user,material);
  const path = 'revision-materials/'+material.id+'/explain';
  const valid = {day:1,topicIndex:0,concept:'Hộp kiến thức'};
  for (const change of [
    {concept:'Tác tử'},
    {concept:'Chu kỳ phản hồi'},
    {concept:'Ngày 1'},
    {concept:'CLIENT_ONLY',context:'CLIENT_ONLY'},
    {concept:'x'.repeat(201)},
    {concept:''},
    {concept:'   '},
    {concept:null},
    {day:0},
    {day:2},
    {day:1.5},
    {day:'1'},
    {topicIndex:-1},
    {topicIndex:2},
    {topicIndex:0.5},
    {topicIndex:'0'}
  ]) assert.equal((await user.request(path,'POST',{...valid,...change})).status,400,JSON.stringify(change));
  assert.equal((await user.request(path,'POST',{day:1,topicIndex:0})).status,400);
  assert.equal((await user.request(path,'POST',{concept:'Hộp kiến thức'})).status,400);
  assert.equal(network.mock.callCount(),0);
});

test('Model explanation context is reconstructed from only the saved selected topic',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const config = {modelEnv:{GEMINI_API_KEY:'revision-concept-test-key'}};
  const user = client(database,config);
  await user.request('session');
  const material = savedParaphrase();
  await persistMaterial(database,user,material);
  const selected = material.days[0].topics[0];
  const network = t.mock.method(globalThis,'fetch',async (_url,init) => {
    const payload = JSON.parse(init.body);
    const context = JSON.parse(payload.contents[0].parts[0].text);
    assert.equal(context.concept,'Hộp kiến thức');
    assert.equal(context.documentTitle,material.title);
    assert.equal(context.sectionTitle,'Ngày 1 · '+selected.title);
    assert.equal(context.source,'Ngày 1 · '+selected.title+'\n'+selected.content);
    assert(!context.source.includes(selected.source.quote));
    assert(!context.source.includes('Chu kỳ phản hồi'));
    assert(!context.source.includes('CLIENT_CONTEXT_MUST_BE_IGNORED'));
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({
      explanation:'Hộp kiến thức là cách nhóm các ý đã học để dễ nhớ và tự kiểm tra.',quote:selected.content
    })}]}}]});
  });
  const response = await user.request('revision-materials/'+material.id+'/explain','POST',{
    day:1,topicIndex:0,concept:'Hộp kiến thức',context:'CLIENT_CONTEXT_MUST_BE_IGNORED',source:'CLIENT_CONTEXT_MUST_BE_IGNORED'
  });
  assert.equal(response.status,200);
  assert.equal(response.method,'generated');
  assert(!Object.hasOwn(response,'prototype'));
  assert.equal(response.source.excerpt,selected.content);
  assert.equal(network.mock.callCount(),1);
});

test('Saved revision term access stays private and source restrictions apply before explanation',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const config = {...prototypeOptions,teacherPassword:'revision-concepts-password'};
  const user = client(database,config),other = client(database,config),teacher = client(database,config);
  await user.request('session');
  await other.request('session');
  await teacher.request('session');
  const material = savedParaphrase();
  await persistMaterial(database,user,material,config);
  const network = t.mock.method(globalThis,'fetch',async () => {throw new Error('Inaccessible material must not call a model');});
  const path = 'revision-materials/'+material.id+'/explain';
  const selection = {day:1,topicIndex:0,concept:'Hộp kiến thức'};
  assert.equal((await other.request(path,'POST',selection)).status,404);
  assert.equal((await user.request('revision-materials/not-found/explain','POST',selection)).status,404);
  await teacher.request('session','POST',{role:'teacher',password:config.teacherPassword});
  const {document:source} = await teacher.request('documents/ai-intro');
  const {document:revision} = await teacher.request('manage','POST',{...source,documentId:source.id,access:'faculty'});
  assert.equal((await teacher.request('manage/'+revision.id+'/review','POST',{decision:'approve'})).status,200);
  assert.equal((await user.request(path,'POST',selection)).status,403);
  assert.equal(network.mock.callCount(),0);
});

test('Old saved revision plans support term explanations after SQLite reopening without migration',async t => {
  const directory = mkdtempSync(join(tmpdir(),'trithuc-revision-concept-'));
  const filename = join(directory,'workspace.sqlite');
  let database = openLocalDatabase(filename);
  t.after(() => {database.close();rmSync(directory,{recursive:true,force:true});});
  let user = client(database);
  await user.request('session');
  const material = savedParaphrase();
  await persistMaterial(database,user,material);
  const cookie = user.cookie;
  database.close();
  database = openLocalDatabase(filename);
  user = client(database,prototypeOptions,cookie);
  const response = await user.request('revision-materials/'+material.id+'/explain','POST',{day:1,topicIndex:0,concept:'Hộp kiến thức'});
  assert.equal(response.status,200);
  assert.equal(response.explanation,material.days[0].topics[0].content);
  assert.deepEqual((await user.request('revision-materials/'+material.id)).material,{...material,completedDays:[]});
});
