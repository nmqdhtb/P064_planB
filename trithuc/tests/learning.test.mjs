import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../server/api.mjs';
import {openLocalDatabase} from '../server/local-db.mjs';
import {seedDocuments} from '../lib/corpus.mjs';
import {gradeQuiz} from '../lib/quiz.mjs';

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

function completion(payload, finishReason = 'STOP') {
  return Response.json({candidates:[{finishReason, content:{role:'model', parts:[{text:JSON.stringify(payload)}]}}]});
}

function geminiContext(requestBody) {
  return JSON.parse(requestBody.contents.find(content => content.role === 'user').parts[0].text);
}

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
