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
import {upgradePrototypeMaterial} from '../lib/prototype-lessons.mjs';
import {createRevisionMaterial} from '../lib/revision-material.mjs';

const options = {modelEnv:{TRITHUC_PROTOTYPE:true,GEMINI_API_KEY:'prototype-lessons-test-key'}};

function client(database,config = options,initialCookie = '') {
  let cookie = initialCookie;
  return {
    get cookie() { return cookie; },
    async request(path,method = 'GET',value) {
      const response = await handleApi(new Request('https://example.test/api/'+path,{
        method,headers:{cookie,'Content-Type':'application/json'},
        body:value === undefined ? undefined : JSON.stringify(value)
      }),database,config);
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return {status:response.status,...await response.json()};
    }
  };
}

function oldPrototype(id = 'legacy-lesson') {
  const document = seedDocuments.find(document => document.id==='ai-intro');
  const section = document.sections.find(section => section.id==='ai-fit');
  const source = {
    documentId:document.id,documentTitle:document.title,version:document.version,
    sectionId:section.id,sectionTitle:section.title,quote:section.text
  };
  return {
    id,title:'Lộ trình ôn cũ',courseId:document.courseId,courseName:'Nhập môn Trí tuệ nhân tạo',dayCount:3,
    documentIds:[document.id],sourceDocuments:[{documentId:document.id,title:document.title,version:document.version}],
    method:'prototype',createdAt:'2026-12-07T00:00:00.000Z',overview:'Lộ trình mẫu 3 ngày gồm 1 trọng tâm từ 1 tài liệu đã chọn.',completedDays:[2],
    days:[1,2,3].map(day => ({day,title:section.title,overview:'Đọc lại trọng tâm và tự nhớ lại kiến thức.',topics:[{
      title:section.title,content:section.text,source:{...source}
    }],practice:['Tóm tắt trọng tâm bằng lời của bạn.']}))
  };
}

async function storeFor(database,user,config = options) {
  const store = recordStore(database);
  const context = await sessionContext(new Request('https://example.test/api/session',{headers:{cookie:user.cookie}}),store,config);
  return {store,scope:'revision-materials/'+context.personal};
}

function assertLessonDays(material) {
  assert.equal(material.lessonFormat,'prototype-v1');
  assert.equal(material.days.length,material.dayCount);
  for (const day of material.days) {
    assert(['learn','recall','apply','review'].includes(day.phase));
    assert(day.objectives.length>0);
    assert(day.examples.length>0);
    assert(day.examples.every(example => example.title && example.content));
    assert(day.selfCheck.length>0);
    assert(day.selfCheck.every(check => check.question && check.hint && check.answer));
    assert(day.takeaways.length>0);
    assert(day.topics.every(topic => topic.title && topic.content && topic.source.quote));
  }
}

test('New prototype revision plans contain daily lessons without external model calls',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const network = t.mock.method(globalThis,'fetch',async () => {throw new Error('Prototype lesson generation must stay local');});
  const user = client(database);
  await user.request('session');
  const response = await user.request('revision-materials','POST',{courseId:'CS101',documentIds:['ai-intro','model-evaluation'],dayCount:7});
  assert.equal(response.status,201);
  assert.equal(response.material.method,'prototype');
  assertLessonDays(response.material);
  assert.deepEqual(response.material.completedDays,[]);
  assert.deepEqual((await user.request('revision-materials/'+response.material.id)).material,response.material);
  assert.equal(network.mock.callCount(),0);
});

test('Full reads upgrade and persist legacy prototype lessons while preserving identity, sources and progress',async t => {
  const directory = mkdtempSync(join(tmpdir(),'trithuc-prototype-lessons-'));
  const filename = join(directory,'workspace.sqlite');
  let database = openLocalDatabase(filename);
  t.after(() => {database.close();rmSync(directory,{recursive:true,force:true});});
  let user = client(database);
  await user.request('session');
  const old = oldPrototype();
  let {store,scope} = await storeFor(database,user);
  assert(await store.save(scope,old.id,0,old));
  const before = await store.read(scope,old.id);
  const summary = (await user.request('revision-materials')).items.find(item => item.id===old.id);
  assert(summary);
  assert(!Object.hasOwn(summary,'days'));
  assert.equal((await store.read(scope,old.id)).revision,before.revision);
  const response = await user.request('revision-materials/'+old.id);
  assert.equal(response.status,200);
  const material = response.material;
  assertLessonDays(material);
  for (const key of ['id','title','courseId','dayCount','createdAt','documentIds','sourceDocuments','completedDays']) assert.deepEqual(material[key],old[key],key);
  assert.notEqual(material.days[0].topics[0].content,old.days[0].topics[0].content);
  assert.deepEqual(material.days.map(day => day.day),old.days.map(day => day.day));
  assert.deepEqual(material.days.map(day => day.topics.map(topic => topic.source)),old.days.map(day => day.topics.map(topic => topic.source)));
  const upgraded = await store.read(scope,old.id);
  assert(upgraded.revision>before.revision);
  assert.deepEqual(upgraded.value,material);
  await user.request('revision-materials/'+old.id);
  assert.equal((await store.read(scope,old.id)).revision,upgraded.revision);
  const cookie = user.cookie;
  database.close();
  database = openLocalDatabase(filename);
  user = client(database,options,cookie);
  assert.deepEqual((await user.request('revision-materials/'+old.id)).material,material);
});

test('Progress and highlighted term explanations upgrade the same saved lesson before a first full read',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const network = t.mock.method(globalThis,'fetch',async () => {throw new Error('Prototype explanations must stay local');});
  const user = client(database);
  await user.request('session');
  const {store,scope} = await storeFor(database,user);
  const progressOld = oldPrototype('progress-first');
  assert(await store.save(scope,progressOld.id,0,progressOld));
  const progress = await user.request('revision-materials/'+progressOld.id+'/days/3','PUT',{completed:true});
  assert.equal(progress.status,200);
  assertLessonDays(progress.material);
  assert.deepEqual(progress.material.completedDays,[2,3]);
  assert.equal((await store.read(scope,progressOld.id)).value.lessonFormat,'prototype-v1');

  const explainOld = oldPrototype('explain-first');
  assert(await store.save(scope,explainOld.id,0,explainOld));
  const expected = upgradePrototypeMaterial(explainOld);
  const content = expected.days[0].topics[0].content;
  const words = content.split(/\s+/u);
  let concept;
  for (let index=0;index+3<words.length;index++) {
    const phrase = words.slice(index,index+4).join(' ');
    if (phrase.length<200 && !explainOld.days[0].topics[0].content.includes(phrase)) {concept=phrase;break;}
  }
  assert(concept,'Upgraded lesson must contain rewritten wording absent from the old raw quote');
  const explanation = await user.request('revision-materials/'+explainOld.id+'/explain','POST',{day:1,topicIndex:0,concept});
  assert.equal(explanation.status,200);
  assert.equal(explanation.prototype,true);
  assert(explanation.source.excerpt.replace(/\s+/gu,' ').includes(concept));
  assert.equal(explanation.source.revisionMaterialId,explainOld.id);
  const persisted = (await store.read(scope,explainOld.id)).value;
  assert.equal(persisted.days[0].topics[0].content,content);
  assert.deepEqual(persisted.completedDays,explainOld.completedDays);
  assert.equal(network.mock.callCount(),0);
});

test('Legacy lesson upgrades leave edited paraphrases and nonprototype material unchanged',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const user = client(database);
  await user.request('session');
  const {store,scope} = await storeFor(database,user);
  const custom = oldPrototype('custom-paraphrase');
  custom.days[0].topics[0].content='Một đoạn diễn giải đã được chỉnh sửa và cần được giữ nguyên.';
  const extractive = {...oldPrototype('extractive-legacy'),method:'extractive'};
  for (const material of [custom,extractive]) {
    assert(await store.save(scope,material.id,0,material));
    const before = await store.read(scope,material.id);
    assert.deepEqual((await user.request('revision-materials/'+material.id)).material,material);
    assert.deepEqual(await store.read(scope,material.id),before);
  }
});

test('Private and source-restricted legacy plans are denied before any upgrade is saved',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const config = {...options,teacherPassword:'prototype-lessons-password'};
  const user = client(database,config),other = client(database,config),teacher = client(database,config);
  await user.request('session');
  await other.request('session');
  await teacher.request('session');
  const material = oldPrototype('restricted-legacy');
  const {store,scope} = await storeFor(database,user,config);
  assert(await store.save(scope,material.id,0,material));
  const before = await store.read(scope,material.id);
  const path = 'revision-materials/'+material.id;
  assert.equal((await other.request(path)).status,404);
  assert.equal((await other.request(path+'/days/1','PUT',{completed:true})).status,404);
  assert.deepEqual(await store.read(scope,material.id),before);
  await teacher.request('session','POST',{role:'teacher',password:config.teacherPassword});
  const {document:source} = await teacher.request('documents/ai-intro');
  const {document:revision} = await teacher.request('manage','POST',{...source,documentId:source.id,access:'faculty'});
  assert.equal((await teacher.request('manage/'+revision.id+'/review','POST',{decision:'approve'})).status,200);
  assert.equal((await user.request(path)).status,403);
  assert.equal((await user.request(path+'/days/1','PUT',{completed:true})).status,403);
  assert.equal((await user.request(path+'/explain','POST',{day:1,topicIndex:0,concept:'Quá khớp'})).status,403);
  assert.deepEqual(await store.read(scope,material.id),before);
});

test('Repeated database topics ask different self-checks across learning, recall and application',async () => {
  const documents = seedDocuments.filter(document => document.courseId==='CS102');
  const material = await createRevisionMaterial(documents,14,options.modelEnv);
  assertLessonDays({...material,dayCount:14});
  const byTopic = new Map();
  for (const day of material.days) {
    if (day.topics.length!==1) continue;
    const source = day.topics[0].source;
    const key = source.documentId+':'+source.sectionId;
    const phases = byTopic.get(key) || new Map();
    if (!phases.has(day.phase)) phases.set(day.phase,day);
    byTopic.set(key,phases);
  }
  const repeated = [...byTopic.values()].filter(phases => ['learn','recall','apply'].every(phase => phases.has(phase)));
  assert(repeated.length>0,'A 14-day plan for four topics must revisit a topic in all three learning phases');
  for (const phases of repeated) {
    const learn = phases.get('learn').selfCheck;
    const recall = phases.get('recall').selfCheck;
    const apply = phases.get('apply').selfCheck;
    assert.notDeepEqual(recall,learn,'Recalling a topic should use a different self-check from its first lesson');
    assert.notDeepEqual(apply,learn,'Applying a topic should use a different self-check from its first lesson');
    assert.notDeepEqual(apply,recall,'Application and recall should ask different questions');
  }
  const final = material.days.at(-1);
  assert.equal(final.phase,'review');
  const topicPatterns = [
    /khóa chính|khóa ngoại/iu,
    /JOIN/iu,
    /phụ thuộc hàm|→/u,
    /chuẩn hóa|TenHP|dư thừa|tách.{0,30}bảng/iu
  ];
  const covered = topicPatterns.filter(pattern => final.selfCheck.some(check => pattern.test(check.question+' '+check.answer)));
  assert(covered.length>=3,'Final self-checks should cover several selected database topics');
  assert(new Set(final.selfCheck.map(check => check.question)).size>=3,'Final review needs distinct self-check questions');
});

test('Edited and imported source text cannot inherit stale examples from the seed catalogue',async () => {
  const original = seedDocuments.find(document => document.id==='database-foundations');
  const join = original.sections.find(section => section.id==='db-join');
  const text='TÍN HIỆU OMEGA mô tả một phép ghép trong dữ liệu quan trắc. Ví dụ, trạm TramOmega chỉ có đúng một bản ghi phù hợp với thiết bị CamBienOmega. Phạm vi đối chiếu chỉ gồm hai đối tượng được nêu ở đây.';
  const selected = [
    {...original,sections:[{...join,text}]},
    {...original,id:'imported-observations',title:'Ghi chú quan trắc nhập vào',sections:[{...join,id:'observation-join',text}]}
  ];
  for (const document of selected) {
    const material = await createRevisionMaterial([document],1,options.modelEnv);
    assertLessonDays({...material,dayCount:1});
    const topic = material.days[0].topics[0];
    assert.equal(topic.source.documentId,document.id);
    assert.equal(topic.source.sectionId,document.sections[0].id);
    assert.equal(topic.source.version,document.version);
    assert.equal(topic.source.quote,text);
    assert.match(topic.content,/TÍN HIỆU OMEGA/u);
    assert(material.days[0].examples.some(example => example.content.includes('TramOmega')));
    assert.doesNotMatch(JSON.stringify(material),/\bL01\b|\bL02\b|SinhVien|MaSV/u);
  }
});

test('A one-day prototype teaches every selected topic without claiming another review day',async () => {
  const documents = seedDocuments.filter(document => document.courseId==='CS102');
  const material = await createRevisionMaterial(documents,1,options.modelEnv);
  assertLessonDays({...material,dayCount:1});
  const day = material.days[0];
  assert.equal(day.phase,'learn');
  const expected = new Set(documents.flatMap(document => document.sections.map(section => document.id+':'+section.id)));
  assert.deepEqual(new Set(day.topics.map(topic => topic.source.documentId+':'+topic.source.sectionId)),expected);
  assert(day.topics.every(topic => topic.content!==topic.source.quote && topic.content.length>=120));
  assert.doesNotMatch(material.overview,/ngày cuối|ngày mai|ngày tiếp theo|hôm sau/iu);
});
