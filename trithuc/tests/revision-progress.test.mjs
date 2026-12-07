import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';
import {recordStore} from '../server/store.mjs';
import {sessionContext} from '../server/session.mjs';

const options = {modelEnv:{TRITHUC_PROTOTYPE:true,GEMINI_API_KEY:'revision-progress-test-key'}};
const selection = {courseId:'CS101',documentIds:['ai-intro'],dayCount:3};

function client(database,config = options,initialCookie = '') {
  let cookie = initialCookie;
  return {
    get cookie() { return cookie; },
    async request(path,method = 'GET',value,extraHeaders = {}) {
      const headers = {cookie,...extraHeaders};
      if (value !== undefined) headers['Content-Type'] = 'application/json';
      const response = await handleApi(new Request('https://example.test/api/'+path,{
        method,headers,body:value === undefined ? undefined : JSON.stringify(value)
      }),database,config);
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return {status:response.status,...await response.json()};
    }
  };
}

test('Revision completion persists, is idempotent and can be undone before gated deletion',async t => {
  const directory = mkdtempSync(join(tmpdir(),'trithuc-revision-progress-'));
  const filename = join(directory,'workspace.sqlite');
  let database = openLocalDatabase(filename);
  t.after(() => {database.close();rmSync(directory,{recursive:true,force:true});});
  const network = t.mock.method(globalThis,'fetch',async () => {throw new Error('Progress must remain local');});
  let user = client(database);
  await user.request('session');
  const {material} = await user.request('revision-materials','POST',selection);
  const path = 'revision-materials/'+material.id;
  assert.deepEqual(material.completedDays,[]);
  assert.equal((await user.request(path,'DELETE')).status,409);
  const marked = await user.request(path+'/days/2','PUT',{completed:true});
  assert.equal(marked.status,200);
  assert.deepEqual(marked.material.completedDays,[2]);
  const repeated = await user.request(path+'/days/2','PUT',{completed:true});
  assert.deepEqual(repeated.material,marked.material);
  await Promise.all([1,3].map(day => user.request(path+'/days/'+day,'PUT',{completed:true})));
  assert.deepEqual((await user.request(path)).material.completedDays,[1,2,3]);
  const undone = await user.request(path+'/days/2','PUT',{completed:false});
  assert.deepEqual(undone.material.completedDays,[1,3]);
  assert.deepEqual((await user.request(path+'/days/2','PUT',{completed:false})).material,undone.material);
  assert.equal((await user.request(path,'DELETE')).status,409);
  assert.deepEqual((await user.request('revision-materials')).items.find(item => item.id===material.id).completedDays,[1,3]);
  const cookie = user.cookie;
  database.close();
  database = openLocalDatabase(filename);
  user = client(database,options,cookie);
  assert.deepEqual((await user.request(path)).material.completedDays,[1,3]);
  await user.request(path+'/days/2','PUT',{completed:true});
  const {material:other} = await user.request('revision-materials','POST',{...selection,dayCount:1});
  assert.deepEqual(await user.request(path,'DELETE'),{status:200,deleted:true,id:material.id});
  assert.equal((await user.request(path)).status,404);
  assert.equal((await user.request(path,'DELETE')).status,404);
  assert.equal((await user.request(path+'/days/1','PUT',{completed:true})).status,404);
  assert(!(await user.request('revision-materials')).items.some(item => item.id===material.id));
  assert.equal((await user.request('revision-materials/'+other.id)).status,200);
  assert.equal((await user.request('documents/ai-intro')).status,200);
  assert.equal(network.mock.callCount(),0);
});

test('Progress and deletion reject malformed days, nonboolean states and other users',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const user = client(database),other = client(database);
  await user.request('session');
  await other.request('session');
  const {material} = await user.request('revision-materials','POST',selection);
  const path = 'revision-materials/'+material.id;
  for (const day of ['0','4','-1','1.5','1.0','01','bad','9007199254740993']) {
    assert.equal((await user.request(path+'/days/'+day,'PUT',{completed:true})).status,400,day);
  }
  for (const body of [{},{completed:'true'},{completed:1},{completed:null},{completed:[]}]) {
    assert.equal((await user.request(path+'/days/1','PUT',body)).status,400);
  }
  assert.equal((await user.request(path+'/days/1','PUT')).status,415);
  assert.deepEqual((await user.request(path)).material.completedDays,[]);
  assert.equal((await other.request(path+'/days/1','PUT',{completed:true})).status,404);
  assert.equal((await other.request(path,'DELETE')).status,404);
  assert.equal((await user.request('revision-materials/missing/days/1','PUT',{completed:true})).status,404);
  assert.equal((await user.request('revision-materials/missing','DELETE')).status,404);
  assert.equal((await user.request(path,'DELETE',undefined,{Origin:'https://untrusted.test'})).status,403);
  assert.equal((await user.request(path,'DELETE',undefined,{'Sec-Fetch-Site':'cross-site'})).status,403);
  assert.equal((await user.request(path)).status,200);
});

test('Old plans default to no completed days and deletion uses the actual saved days',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const user = client(database);
  await user.request('session');
  const {material:created} = await user.request('revision-materials','POST',selection);
  const {completedDays,...old} = created;
  const legacy = {...old,id:'legacy-progress',dayCount:20,days:old.days.slice(0,2).map((day,index) => ({...day,day:[2,4][index]}))};
  const store = recordStore(database);
  const context = await sessionContext(new Request('https://example.test/api/session',{headers:{cookie:user.cookie}}),store,options);
  const scope = 'revision-materials/'+context.personal;
  assert(await store.save(scope,legacy.id,0,legacy));
  const path = 'revision-materials/'+legacy.id;
  assert.deepEqual((await user.request(path)).material.completedDays,[]);
  assert.deepEqual((await user.request('revision-materials')).items.find(item => item.id===legacy.id).completedDays,[]);
  assert(!Object.hasOwn((await store.read(scope,legacy.id)).value,'completedDays'));
  assert.equal((await user.request(path+'/days/1','PUT',{completed:true})).status,400);
  await user.request(path+'/days/2','PUT',{completed:true});
  assert.equal((await user.request(path,'DELETE')).status,409);
  await user.request(path+'/days/4','PUT',{completed:true});
  assert.deepEqual((await user.request(path)).material.completedDays,[2,4]);
  assert.equal((await user.request(path,'DELETE')).status,200);
  assert.equal((await user.request('revision-materials/'+created.id)).status,200);
});

test('Source access revocation blocks progress updates and deletion without changing saved state',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const config = {...options,teacherPassword:'revision-progress-password'};
  const user = client(database,config),teacher = client(database,config);
  await user.request('session');
  await teacher.request('session');
  const {material} = await user.request('revision-materials','POST',{...selection,dayCount:1});
  const path = 'revision-materials/'+material.id;
  await user.request(path+'/days/1','PUT',{completed:true});
  const store = recordStore(database);
  const context = await sessionContext(new Request('https://example.test/api/session',{headers:{cookie:user.cookie}}),store,config);
  const scope = 'revision-materials/'+context.personal;
  const before = await store.read(scope,material.id);
  await teacher.request('session','POST',{role:'teacher',password:config.teacherPassword});
  const {document:source} = await teacher.request('documents/ai-intro');
  const {document:revision} = await teacher.request('manage','POST',{...source,documentId:source.id,access:'faculty'});
  assert.equal((await teacher.request('manage/'+revision.id+'/review','POST',{decision:'approve'})).status,200);
  assert.equal((await user.request(path+'/days/1','PUT',{completed:false})).status,403);
  assert.equal((await user.request(path,'DELETE')).status,403);
  assert.deepEqual(await store.read(scope,material.id),before);
});

test('Completed plans can be deleted through the local server empty-stream request shape',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const user = client(database);
  await user.request('session');
  const {material} = await user.request('revision-materials','POST',{...selection,dayCount:1});
  const path = 'revision-materials/'+material.id;
  await user.request(path+'/days/1','PUT',{completed:true});
  const request = new Request('https://example.test/api/'+path,{
    method:'DELETE',headers:{cookie:user.cookie},
    body:new ReadableStream({start(controller) {controller.close();}}),duplex:'half'
  });
  assert(request.body);
  assert.equal(request.headers.get('content-type'),null);
  const response = await handleApi(request,database,options);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{deleted:true,id:material.id});
  assert.equal((await user.request(path)).status,404);
});
