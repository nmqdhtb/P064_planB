import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';
import {seedDocuments} from '../lib/corpus.mjs';

function client(database,options = {},initialCookie = '') {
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

const selection = {courseId:'CS101',documentIds:['ai-intro','model-evaluation']};

test('Revision materials cover exactly the requested days and cite only selected documents',async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const owner = client(db),other = client(db);
  await owner.request('session');
  await other.request('session');
  assert.deepEqual((await owner.request('revision-materials')).items,[]);
  for (const dayCount of [1,3,7,14,5,90]) {
    const created = await owner.request('revision-materials','POST',{...selection,dayCount});
    assert.equal(created.status,201);
    const material = created.material;
    assert.equal(material.courseId,selection.courseId);
    assert.equal(material.dayCount,dayCount);
    assert.equal(material.method,'extractive');
    assert.equal(material.days.length,dayCount);
    assert.deepEqual(material.days.map(day => day.day),Array.from({length:dayCount},(_,index) => index+1));
    assert.deepEqual(new Set(material.documentIds),new Set(selection.documentIds));
    assert.deepEqual(new Set(material.sourceDocuments.map(source => source.documentId)),new Set(selection.documentIds));
    assert(material.title && material.overview && material.createdAt);
    const citedDocuments = new Set();
    for (const day of material.days) {
      assert(day.title && day.overview);
      assert(day.topics.length>0);
      assert(day.practice.length>0);
      for (const topic of day.topics) {
        assert(topic.title && topic.content);
        const source = topic.source;
        assert(selection.documentIds.includes(source.documentId));
        const original = seedDocuments.find(document => document.id===source.documentId);
        const section = original.sections.find(section => section.id===source.sectionId);
        assert(section);
        assert(source.quote && section.text.includes(source.quote));
        assert.equal(String(source.version),String(original.version));
        citedDocuments.add(source.documentId);
      }
    }
    assert.deepEqual(citedDocuments,new Set(selection.documentIds));
    const reopened = await owner.request('revision-materials/'+material.id);
    assert.equal(reopened.status,200);
    assert.deepEqual(reopened.material,material);
    assert.equal((await other.request('revision-materials/'+material.id)).status,404);
  }
  const list = await owner.request('revision-materials');
  assert.equal(list.items.length,6);
  assert(list.items.every(item => item.title && item.dayCount && !Object.hasOwn(item,'days')));
  assert.deepEqual((await other.request('revision-materials')).items,[]);
});

test('Revision material input rejects invalid durations and document scopes before generation',async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const user = client(db);
  await user.request('session');
  for (const dayCount of [0,-1,91,1.5,'3',null,undefined]) {
    assert.equal((await user.request('revision-materials','POST',{...selection,dayCount})).status,400);
  }
  for (const documentIds of [undefined,[],['ai-intro','ai-intro'],[1],[''],Array.from({length:25},(_,index) => 'document-'+index)]) {
    assert.equal((await user.request('revision-materials','POST',{courseId:'CS101',documentIds,dayCount:3})).status,400);
  }
  for (const courseId of ['EX201','missing-course']) {
    assert.equal((await user.request('revision-materials','POST',{...selection,courseId,dayCount:3})).status,403);
  }
  for (const documentIds of [['linear-algebra'],['faculty-rubric'],['experimental-design'],['missing-document']]) {
    assert.equal((await user.request('revision-materials','POST',{...selection,documentIds,dayCount:3})).status,403);
  }
  assert.deepEqual((await user.request('revision-materials')).items,[]);
});

test('Revision materials survive SQLite reopening with the original private session',async t => {
  const directory = mkdtempSync(join(tmpdir(),'trithuc-revision-'));
  const filename = join(directory,'workspace.sqlite');
  let db = openLocalDatabase(filename);
  t.after(() => {db.close();rmSync(directory,{recursive:true,force:true});});
  let owner = client(db);
  await owner.request('session');
  const {status,material} = await owner.request('revision-materials','POST',{...selection,documentIds:['ai-intro'],dayCount:7});
  assert.equal(status,201);
  const cookie = owner.cookie;
  db.close();
  db = openLocalDatabase(filename);
  owner = client(db,{},cookie);
  assert.deepEqual((await owner.request('revision-materials/'+material.id)).material,material);
  const list = await owner.request('revision-materials');
  assert.equal(list.status,200);
  assert.equal(list.items.length,1);
  assert.equal(list.items[0].id,material.id);
});

test('Revision materials are hidden when a source becomes restricted and unaffected material stays readable',async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const options = {teacherPassword:'revision-test-password'};
  const student = client(db,options),teacher = client(db,options);
  await student.request('session');
  await teacher.request('session');
  await teacher.request('session','POST',{role:'teacher',password:options.teacherPassword});
  const created = await student.request('revision-materials','POST',{...selection,documentIds:['ai-intro'],dayCount:3});
  const unaffected = await student.request('revision-materials','POST',{...selection,documentIds:['model-evaluation'],dayCount:3});
  assert.equal(created.status,201);
  assert.equal(unaffected.status,201);
  const {document:current} = await teacher.request('documents/ai-intro');
  const {document:revision} = await teacher.request('manage','POST',{...current,documentId:current.id,access:'faculty'});
  assert.equal((await teacher.request('manage/'+revision.id+'/review','POST',{decision:'approve'})).status,200);
  assert.equal((await student.request('revision-materials/'+created.material.id)).status,403);
  assert.deepEqual((await student.request('revision-materials')).items.map(item => item.id),[unaffected.material.id]);
  assert.equal((await student.request('revision-materials/'+unaffected.material.id)).status,200);
});
