import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';

test('Prototype learning flows remain local even when an API key is present',async t => {
  const database = openLocalDatabase(':memory:');
  t.after(() => database.close());
  const network = t.mock.method(globalThis,'fetch',async () => {throw new Error('Prototype must not make external requests');});
  const options = {modelEnv:{TRITHUC_PROTOTYPE:true,GEMINI_API_KEY:'prototype-regression-test-key'}};
  let cookie = '';
  async function request(path,method = 'GET',body) {
    const response = await handleApi(new Request('https://prototype.test/api/'+path,{
      method,headers:{cookie,'Content-Type':'application/json'},
      body:body === undefined ? undefined : JSON.stringify(body)
    }),database,options);
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return {status:response.status,...await response.json()};
  }
  assert.equal((await request('session')).status,200);

  const revision = await request('revision-materials','POST',{
    courseId:'CS101',documentIds:['ai-intro','model-evaluation'],dayCount:7
  });
  assert.equal(revision.status,201);
  assert.equal(revision.material.method,'prototype');
  assert.equal(revision.material.days.length,7);
  assert(!Object.hasOwn(revision.material,'generationFallback'));
  assert.deepEqual((await request('revision-materials/'+revision.material.id)).material,revision.material);

  const practice = await request('quizzes','POST',{
    courseId:'CS101',documentIds:['ai-intro'],count:5
  });
  assert.equal(practice.status,201);
  assert.equal(practice.quiz.method,'recognition');
  assert(practice.quiz.questions.length>0);

  const answer = await request('ask','POST',{
    mode:'academic',courseId:'CS101',question:'Học có giám sát là gì?'
  });
  assert.equal(answer.status,200);
  assert.equal(answer.answer.status,'answered');
  assert.equal(answer.answer.answerMethod,'extractive');
  assert(answer.answer.citations.length>0);

  const concept = await request('concepts/explain','POST',{
    documentId:'ai-intro',sectionId:'ai-learning',version:'1.0',concept:'Học có giám sát'
  });
  assert.equal(concept.status,200);
  assert.equal(concept.method,'extractive');
  assert.equal(concept.explanation,concept.source.excerpt);
  assert.equal(network.mock.callCount(),0);
});
