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
