import {answerQuestion, searchDocuments, visibleDocuments} from '../lib/engine.mjs';
import {evaluateLibrary} from '../lib/evaluation.mjs';
import {refineWithModel} from '../lib/model.mjs';
import {createQuiz, publicQuiz, gradeQuiz, buildStudyPlan} from '../lib/quiz.mjs';
import {createRevisionMaterial} from '../lib/revision-material.mjs';
import {upgradePrototypeMaterial} from '../lib/prototype-lessons.mjs';
import {courses} from '../lib/corpus.mjs';
import {explainConcept, sectionContainsConcept} from '../lib/concepts.mjs';
import {ApiError, recordStore, updateRecord} from './store.mjs';
import {sessionContext, sessionPayload, switchRole} from './session.mjs';
import {cleanText, documentVersion, libraryState, reviewDocument, reviewList, submitDocument} from './library.mjs';

const answerCache = new Map();
const evaluationCache = new Map();
const modes = ['academic','learning','hub','auto'];
const bodyLimit = 420000;

function json(value, status = 200, cookie) {
  const headers = {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Vary':'Cookie'};
  if (cookie) headers['Set-Cookie'] = cookie;
  return new Response(JSON.stringify(value), {status, headers});
}

async function readInput(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) throw new ApiError(403, 'Nguồn yêu cầu không hợp lệ.');
  if (request.headers.get('sec-fetch-site') === 'cross-site') throw new ApiError(403, 'Nguồn yêu cầu không hợp lệ.');
  if (request.method === 'DELETE') return {};
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) throw new ApiError(415, 'Yêu cầu cần dùng định dạng JSON.');
  if (Number(request.headers.get('content-length')) > bodyLimit) throw new ApiError(413, 'Nội dung vượt quá giới hạn tải lên.');
  if (!request.body) throw new ApiError(400, 'Thiếu dữ liệu gửi lên.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let count = 0, raw = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    count += value.byteLength;
    if (count > bodyLimit) {
      await reader.cancel();
      throw new ApiError(413, 'Nội dung vượt quá giới hạn tải lên.');
    }
    raw += decoder.decode(value, {stream:true});
  }
  let input;
  try { input = JSON.parse(raw + decoder.decode()); } catch { throw new ApiError(400, 'Nội dung JSON không hợp lệ.'); }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'Dữ liệu gửi lên không hợp lệ.');
  return input;
}

function summarize(document) {
  const {sections, ...summary} = document;
  return {...summary, sectionCount: sections?.length || 0};
}

function historyItem(conversation) {
  const {id,title,mode,updatedAt,messages} = conversation;
  return {id,title,mode,updatedAt,messageCount:messages.length};
}

async function ask(input, store, context, library, modelEnv) {
  const question = cleanText(input.question, 'Câu hỏi', 2400);
  const mode = input.mode || 'auto';
  if (!modes.includes(mode)) throw new ApiError(400, 'Trợ lý được chọn không hợp lệ.');
  if (input.courseId && !context.viewer.courseIds.includes(input.courseId)) throw new ApiError(403, 'Bạn chưa được cấp quyền học phần này.');
  const scope = `chats/${context.personal}`;
  const id = input.conversationId ? cleanText(input.conversationId,'Mã hội thoại',100) : crypto.randomUUID();
  const prior = input.conversationId ? await store.read(scope, id) : null;
  if (input.conversationId && !prior) throw new ApiError(404, 'Không tìm thấy cuộc trò chuyện.');
  if (prior?.value.messages.length >= 60) throw new ApiError(400, 'Cuộc trò chuyện đã đủ 60 lượt. Hãy mở cuộc trò chuyện mới.');
  const began = Date.now();
  const history = prior?.value.messages.slice(-4) || [];
  const key = JSON.stringify([context.tenant,library.signature,context.viewer.role,context.viewer.courseIds,mode,input.courseId,question.normalize('NFC').trim(),history.map(turn => [turn.question,turn.answer.documents])]);
  let answer = answerCache.get(key);
  const cached = Boolean(answer);
  if (!answer) {
    answer = await answerQuestion(library.published, context.viewer, {question,mode,courseId: input.courseId,history:history.map(turn => ({role:'user',content:turn.question}))});
    answer = await refineWithModel(answer, question, modelEnv || {});
    if (answerCache.size >= 128) answerCache.delete(answerCache.keys().next().value);
    answerCache.set(key, answer);
  }
  const response = {...answer, cached, latencyMs: Date.now() - began};
  const now = new Date().toISOString();
  const turn = {question,answer:response,createdAt:now};
  const conversation = {
    id, title: prior?.value.title || question.slice(0,100), mode:answer.mode, updatedAt: now,
    messages:[...(prior?.value.messages || []), turn]
  };
  // A reply was generated against one exact history. Reject a concurrent edit instead of silently reordering the conversation.
  if (!await store.save(scope, id, prior?.revision ?? 0, conversation)) throw new ApiError(409, 'Hội thoại vừa thay đổi. Vui lòng tải lại và gửi câu hỏi.');
  return {answer:response, conversationId:id};
}

export async function handleApi(request, database, options = {}) {
  try {
    const url = new URL(request.url);
    if (!database) throw new ApiError(503, 'Kho dữ liệu chưa sẵn sàng. Vui lòng thử lại sau.');
    let path;
    try { path = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { throw new ApiError(400, 'Đường dẫn không hợp lệ.'); }
    const [,resource,id,action] = path;
    const method = request.method;
    const store = recordStore(database);
    const input = ['GET','HEAD'].includes(method) ? null : await readInput(request);
    let context = await sessionContext(request, store, options, resource === 'session');
    if (resource === 'session' && path.length === 2 && ['GET','POST'].includes(method)) {
      const cookieHeader = context.cookieHeader;
      if (method === 'POST') {
        await switchRole(context,input.role,input.password,request,store,options);
        // Reuse the newly issued token if a first-time client requests a specific demo role.
        const headers = new Headers(request.headers);
        headers.set('Cookie', `trithuc_session=${context.token}`);
        context = await sessionContext(new Request(request.url,{headers}),store,options);
      }
      return json(sessionPayload(context), 200, cookieHeader);
    }
    if (['manage','evaluation'].includes(resource) && context.viewer.role !== 'teacher') throw new ApiError(403, 'Chức năng này dành cho giảng viên.');
    if (resource === 'manage' && method === 'POST') {
      if (path.length === 2) return json({document:await submitDocument(store,context,input)},201);
      if (path.length === 4 && action === 'review') return json({document:await reviewDocument(store,context,id,input)});
    }
    if (resource === 'history' && method === 'GET' && path.length === 2) {
      const rows = await store.list(`chats/${context.personal}`);
      return json({items:rows.map(row => historyItem(row.value)).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))});
    }
    if (resource === 'conversations' && method === 'GET' && path.length === 3) {
      const existing = await store.read(`chats/${context.personal}`, id);
      if (!existing) throw new ApiError(404, 'Không tìm thấy cuộc trò chuyện.');
      const library = await libraryState(store,context);
      // A document can become faculty-only after revision. Keep the discussion title and hide a now-restricted earlier reply.
      const accessible = new Set(visibleDocuments(library.published,context.viewer).map(document => document.id));
      const messages = existing.value.messages.map(turn => (turn.answer.citations || []).every(source => accessible.has(source.documentId)) ? turn : {
        ...turn, answer:{mode:turn.answer.mode,status:'insufficient',text:'Quyền truy cập nguồn của câu trả lời này đã thay đổi.',items:[],citations:[],documents:[]}
      });
      return json({conversation:{...existing.value,messages}});
    }
    const library = await libraryState(store,context);
    if (resource === 'revision-materials') {
      const scope = `revision-materials/${context.personal}`;
      function withProgress(material) {
        const completed = new Set(Array.isArray(material.completedDays) ? material.completedDays : []);
        return {...material,completedDays:[...new Set(material.days.map(day => day.day).filter(day => completed.has(day)))]};
      }
      function canReadMaterial(material, currentLibrary = library) {
        if (!context.viewer.courseIds.includes(material.courseId)) return false;
        return material.sourceDocuments.every(source => {
          try { documentVersion(currentLibrary,context.viewer,source.documentId,source.version); return true; }
          catch { return false; }
        });
      }
      async function readMaterial() {
        const existing = await store.read(scope,id);
        if (!existing) throw new ApiError(404,'Không tìm thấy tài liệu ôn.');
        if (!canReadMaterial(existing.value)) throw new ApiError(403,'Quyền truy cập nguồn của tài liệu ôn đã thay đổi. Hãy tạo bộ mới từ tài liệu hiện có.');
        const upgraded = upgradePrototypeMaterial(existing.value);
        if (upgraded===existing.value || JSON.stringify(upgraded)===JSON.stringify(existing.value)) return existing.value;
        return updateRecord(store,scope,id,current => {
          if (!current) throw new ApiError(404,'Không tìm thấy tài liệu ôn.');
          if (!canReadMaterial(current)) throw new ApiError(403,'Quyền truy cập nguồn của tài liệu ôn đã thay đổi. Hãy tạo bộ mới từ tài liệu hiện có.');
          return upgradePrototypeMaterial(current);
        });
      }
      if (path.length === 2 && method === 'GET') {
        const rows = await store.list(scope);
        return json({items:rows.map(row => row.value).filter(material => canReadMaterial(material)).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map(withProgress).map(material => {
          const {days,...summary} = material;
          return summary;
        })});
      }
      if (path.length === 3 && method === 'GET') {
        return json({material:withProgress(await readMaterial())});
      }
      if (path.length === 5 && action === 'days' && method === 'PUT') {
        const existing = await readMaterial();
        const day = /^[1-9][0-9]*$/.test(path[4]) ? Number(path[4]) : NaN;
        if (!Number.isSafeInteger(day) || !existing.days.some(item => item.day===day) || typeof input.completed!=='boolean') throw new ApiError(400,'Ngày ôn hoặc trạng thái hoàn thành không hợp lệ.');
        const material = await updateRecord(store,scope,id,current => {
          if (!current) throw new ApiError(404,'Không tìm thấy tài liệu ôn.');
          if (!canReadMaterial(current)) throw new ApiError(403,'Quyền truy cập nguồn của tài liệu ôn đã thay đổi. Hãy tạo bộ mới từ tài liệu hiện có.');
          if (!current.days.some(item => item.day===day)) throw new ApiError(400,'Ngày ôn được chọn không hợp lệ.');
          const previous = withProgress(upgradePrototypeMaterial(current));
          const completed = new Set(previous.completedDays);
          if (input.completed) completed.add(day); else completed.delete(day);
          const updated = withProgress({...previous,completedDays:[...completed]});
          return JSON.stringify(updated.completedDays)===JSON.stringify(previous.completedDays) ? updated : {...updated,updatedAt:new Date().toISOString()};
        });
        return json({material});
      }
      if (path.length === 3 && method === 'DELETE') {
        for (let attempt=0;attempt<5;attempt++) {
          const existing = await store.read(scope,id);
          if (!existing) throw new ApiError(404,'Không tìm thấy tài liệu ôn.');
          if (!canReadMaterial(existing.value)) throw new ApiError(403,'Quyền truy cập nguồn của tài liệu ôn đã thay đổi. Hãy tạo bộ mới từ tài liệu hiện có.');
          const material = withProgress(existing.value);
          if (!material.days.length || material.days.some(day => !material.completedDays.includes(day.day))) throw new ApiError(409,'Hãy hoàn thành tất cả các ngày ôn trước khi xóa tài liệu.');
          const deleted = await database.prepare('DELETE FROM workspace_records WHERE scope = ? AND id = ? AND revision = ?').bind(scope,id,existing.revision).run();
          if (deleted.meta.changes===1) return json({deleted:true,id});
        }
        throw new ApiError(409,'Tiến độ ôn vừa thay đổi. Hãy tải lại tài liệu và thử xóa lại.');
      }
      if (path.length === 4 && action === 'explain' && method === 'POST') {
        const material = await readMaterial();
        const day = Number.isInteger(input.day) && material.days.find(day => day.day===input.day);
        if (!day || !Number.isInteger(input.topicIndex) || input.topicIndex<0 || !day.topics[input.topicIndex]) throw new ApiError(400,'Ngày ôn hoặc trọng tâm được chọn không hợp lệ.');
        const topic = day.topics[input.topicIndex];
        const concept = cleanText(input.concept,'Khái niệm',200).normalize('NFC').replace(/\s+/gu,' ');
        const section = {id:'day-'+day.day+'-topic-'+input.topicIndex,title:'Ngày '+day.day+' · '+topic.title,text:topic.content};
        if (!sectionContainsConcept({title:topic.title,text:topic.content},concept)) throw new ApiError(400,'Hãy bôi đen một khái niệm có trong trọng tâm đang đọc.');
        const explanation = await explainConcept({id:material.id,title:material.title,version:1},section,concept,options.modelEnv);
        return json({...explanation,...(options.modelEnv?.TRITHUC_PROTOTYPE===true ? {prototype:true} : {}),source:{
          ...explanation.source,revisionMaterialId:material.id,day:day.day,topicIndex:input.topicIndex,originalSource:topic.source
        }});
      }
      if (path.length === 2 && method === 'POST') {
        const course = courses.find(course => course.id === input.courseId);
        if (!course || !context.viewer.courseIds.includes(course.id)) throw new ApiError(403,'Bạn chưa được cấp quyền học phần này.');
        const {documentIds,dayCount} = input;
        if (!Number.isInteger(dayCount) || dayCount<1 || dayCount>90) throw new ApiError(400,'Số ngày ôn cần là số nguyên từ 1 đến 90.');
        if (!Array.isArray(documentIds) || !documentIds.length || documentIds.length>24 || documentIds.some(id => typeof id!=='string' || !id.trim()) || new Set(documentIds).size!==documentIds.length) throw new ApiError(400,'Hãy chọn từ 1 đến 24 tài liệu để tạo lộ trình ôn.');
        const available = visibleDocuments(library.published,context.viewer).filter(doc => doc.courseId===course.id);
        if (documentIds.some(id => !available.some(doc => doc.id===id))) throw new ApiError(403,'Tài liệu được chọn không thuộc môn học hoặc bạn không có quyền đọc.');
        const selected = available.filter(doc => documentIds.includes(doc.id));
        const generated = await createRevisionMaterial(selected,dayCount,options.modelEnv);
        if (!generated) throw new ApiError(422,'Tài liệu đã chọn chưa có đủ nội dung để tạo lộ trình ôn.');
        const material = {id:crypto.randomUUID(),title:`Lộ trình ôn ${course.name} · ${dayCount} ngày`,courseId:course.id,courseName:course.name,dayCount,documentIds,
          sourceDocuments:selected.map(doc => ({documentId:doc.id,title:doc.title,version:doc.version})),createdAt:new Date().toISOString(),...generated,completedDays:[]};
        // Recheck sources after generation, which may take long enough for a teacher to change access.
        if (!canReadMaterial(material,await libraryState(store,context))) throw new ApiError(403,'Quyền truy cập tài liệu vừa thay đổi. Hãy chọn lại nguồn và tạo lộ trình mới.');
        if (!await store.save(scope,material.id,0,material)) throw new ApiError(409,'Chưa lưu được tài liệu ôn. Vui lòng thử lại.');
        return json({material},201);
      }
    }
    if (resource === 'concepts' && id === 'explain' && path.length === 3 && method === 'POST') {
      const documentId = cleanText(input.documentId,'Mã tài liệu',100);
      const sectionId = cleanText(input.sectionId,'Mã mục tài liệu',100);
      const concept = cleanText(input.concept,'Khái niệm',200).normalize('NFC').replace(/\s+/gu,' ');
      if (input.version !== undefined && (typeof input.version !== 'string' && typeof input.version !== 'number' || !/^[0-9]+(?:\.[0-9]+)*$/.test(String(input.version)))) throw new ApiError(400,'Phiên bản tài liệu không hợp lệ.');
      const document = documentVersion(library,context.viewer,documentId,input.version);
      const section = document.sections.find(section => section.id === sectionId);
      if (!section) throw new ApiError(404,'Không tìm thấy mục tài liệu.');
      if (!sectionContainsConcept(section,concept)) throw new ApiError(400,'Hãy bôi đen một khái niệm có trong mục tài liệu này.');
      return json(await explainConcept(document,section,concept,options.modelEnv));
    }
    if (resource === 'wrong-answers' && (method === 'GET' && path.length === 2 || method === 'POST' && id === 'retry' && path.length === 3)) {
      const allowed = new Set(visibleDocuments(library.published,context.viewer).map(doc => doc.id));
      const scope = `wrong-answers/${context.personal}`;
      const canRead = item => allowed.has(item.source.documentId) && context.viewer.courseIds.includes(item.courseId);
      if (method === 'POST') {
        const {quizId,questionIndex,selectedIndex} = input;
        if (typeof quizId !== 'string' || !Number.isInteger(questionIndex) || questionIndex<0 || !Number.isInteger(selectedIndex) || selectedIndex<0 || selectedIndex>3) throw new ApiError(400,'Câu hỏi hoặc đáp án không hợp lệ.');
        const key = `${quizId}:${questionIndex}`;
        const existing = await store.read(scope,key);
        if (!existing || !canRead(existing.value)) throw new ApiError(404,'Không tìm thấy câu hỏi đã lưu.');
        let awarded = false;
        const item = await updateRecord(store,scope,key,previous => {
          awarded = !previous.resolved && selectedIndex===previous.correctIndex;
          return previous.resolved ? previous : {...previous,retrySelectedIndex:selectedIndex,...(awarded ? {resolved:true,resolvedAt:new Date().toISOString()} : {})};
        });
        const achievement = (await store.list(scope)).filter(row => row.value.resolved).length;
        return json({correct:Boolean(item.resolved),awarded,achievement,hint:item.explanation});
      }
      const records = await store.list(scope);
      return json({achievement:records.filter(row => row.value.resolved).length,items:records.map(record => record.value).filter(item => !item.resolved && canRead(item)).sort((a,b) => b.savedAt.localeCompare(a.savedAt))});
    }
    if (resource === 'quizzes') {
      const scope = `quizzes/${context.personal}`;
      const accessible = visibleDocuments(library.published,context.viewer);
      const allowed = new Set(accessible.map(doc => doc.id));
      function checkQuizAccess(quiz) {
        const sources = [...quiz.questions.map(question => question.source),...(quiz.result?.studyPlan?.steps || []),...(quiz.sourceDocuments || [])];
        if (!context.viewer.courseIds.includes(quiz.courseId) || sources.some(source => !allowed.has(source.documentId))) throw new ApiError(403, 'Quyền truy cập tài liệu của bộ câu hỏi đã thay đổi. Hãy tạo bộ mới.');
        if (quiz.result && !quiz.result.studyPlan) quiz.result.studyPlan = buildStudyPlan(quiz,quiz.result,accessible);
      }
      if (path.length === 2 && method === 'POST') {
        const course = courses.find(course => course.id === input.courseId);
        if (!course || !context.viewer.courseIds.includes(course.id)) throw new ApiError(403, 'Bạn chưa được cấp quyền học phần này.');
        const count = input.count ?? 5;
        if (![5,10,15].includes(count)) throw new ApiError(400, 'Chọn 5, 10 hoặc 15 câu hỏi.');
        let parent = null, focus = null;
        if (input.reviewOf !== undefined) {
          if (typeof input.reviewOf !== 'string') throw new ApiError(400, 'Mã bài kiểm tra gốc không hợp lệ.');
          parent = (await store.read(scope,input.reviewOf))?.value;
          if (!parent) throw new ApiError(404, 'Không tìm thấy bài kiểm tra gốc.');
          checkQuizAccess(parent);
          if (!parent.result || parent.courseId !== course.id) throw new ApiError(400, 'Hãy nộp bài của đúng môn học trước khi kiểm tra lại.');
          focus = parent.result.studyPlan.targets;
          if (!focus.length) throw new ApiError(422, 'Các chủ đề cần ôn không còn trong tài liệu hiện hành. Hãy tạo đề toàn môn.');
        }
        const courseDocuments = accessible.filter(doc => doc.courseId === course.id);
        const documentIds = input.documentIds !== undefined ? input.documentIds : parent?.documentIds ?? courseDocuments.map(doc => doc.id);
        if (!Array.isArray(documentIds) || !documentIds.length || documentIds.length > 100 || documentIds.some(id => typeof id !== 'string') || new Set(documentIds).size !== documentIds.length) throw new ApiError(400, 'Hãy chọn ít nhất một tài liệu để tạo bộ câu hỏi.');
        if (documentIds.some(id => !courseDocuments.some(doc => doc.id === id))) throw new ApiError(403, 'Tài liệu được chọn không thuộc môn học hoặc bạn không có quyền đọc.');
        if (parent?.documentIds && (documentIds.length !== parent.documentIds.length || documentIds.some(id => !parent.documentIds.includes(id)))) throw new ApiError(400, 'Bài kiểm tra lại phải sử dụng các tài liệu đã chọn của bài gốc.');
        const selectedDocuments = courseDocuments.filter(doc => documentIds.includes(doc.id));
        const generated = await createQuiz(selectedDocuments,count,options.modelEnv,focus);
        if (!generated) throw new ApiError(422, 'Các tài liệu đã chọn chưa đủ nội dung để tạo trắc nghiệm. Hãy chọn thêm tài liệu; dạng nhận diện khái niệm cần ít nhất 4 mục có tiêu đề khác nhau.');
        const quiz = {id:crypto.randomUUID(),courseId:course.id,courseName:course.name,requestedCount:count,createdAt:new Date().toISOString(),documentIds,
          sourceDocuments:selectedDocuments.map(doc => ({documentId:doc.id,title:doc.title,version:doc.version})),...generated,
          ...(parent ? {reviewOf:parent.id,focusTopics:parent.result.studyPlan.steps.filter(step => focus.some(target => target.documentId === step.documentId && target.sectionId === step.sectionId)).map(step => step.sectionTitle)} : {})};
        await store.save(scope,quiz.id,0,quiz);
        return json({quiz:publicQuiz(quiz)},201);
      }
      if (path.length === 3 && method === 'GET' || path.length === 4 && ['submit','answer'].includes(action) && method === 'POST') {
        const record = await store.read(scope,id);
        if (!record) throw new ApiError(404, 'Không tìm thấy bộ câu hỏi.');
        const quiz = record.value;
        checkQuizAccess(quiz);
        const attemptScope = `quiz-answers/${context.personal}/${quiz.id}`;
        if (action === 'answer') {
          const {questionIndex,selectedIndex,round=1} = input;
          if (!Number.isInteger(questionIndex) || !quiz.questions[questionIndex] || !Number.isInteger(selectedIndex) || selectedIndex<0 || selectedIndex>3 || !Number.isInteger(round) || round<1 || round>10000) throw new ApiError(400,'Câu hỏi hoặc đáp án không hợp lệ.');
          const attemptId = `${round}:${questionIndex}`;
          const question = quiz.questions[questionIndex];
          const attempt = {questionIndex,selectedIndex,round,correct:selectedIndex===question.correctIndex};
          await store.save(attemptScope,attemptId,0,attempt);
          const locked = (await store.read(attemptScope,attemptId)).value;
          if (!locked.correct) {
            await store.save(`wrong-answers/${context.personal}`,`${quiz.id}:${questionIndex}`,0,{
              ...question,quizId:quiz.id,questionIndex,courseId:quiz.courseId,courseName:quiz.courseName,
              selectedIndex:locked.selectedIndex,savedAt:new Date().toISOString()
            });
          }
          const recorded = (await store.list(attemptScope)).map(row => row.value).filter(attempt => attempt.round===1);
          const correct = recorded.filter(attempt => attempt.correct).length;
          const progress = {answered:recorded.length,total:quiz.questions.length,correct,wrong:recorded.length-correct,score:Math.round(correct/quiz.questions.length*100)};
          let result = quiz.result;
          if (recorded.length===quiz.questions.length && !result) {
            const answers = quiz.questions.map((_,index) => recorded.find(attempt => attempt.questionIndex===index).selectedIndex);
            const updated = await updateRecord(store,scope,id,current => current.result ? current : {...current,result:gradeQuiz(current,answers,accessible)});
            result = updated.result;
          }
          return json({answer:{...locked,...(!locked.correct ? {hint:question.explanation,source:question.source} : {})},progress,...(result ? {result} : {})});
        }
        const attempts = (await store.list(attemptScope)).map(record => record.value);
        const checks = attempts.filter(attempt => attempt.round===1).map(attempt => ({...attempt,...(!attempt.correct ? {hint:quiz.questions[attempt.questionIndex].explanation,source:quiz.questions[attempt.questionIndex].source} : {})}));
        if (method === 'GET') return json({quiz:{...publicQuiz(quiz),answerChecks:checks}});
        if (quiz.result) return json({result:quiz.result});
        if (!Array.isArray(input.answers) || input.answers.length !== quiz.questions.length || input.answers.some(answer => !Number.isInteger(answer) || answer < 0 || answer > 3)) throw new ApiError(400, 'Vui lòng chọn một đáp án cho mỗi câu hỏi.');
        if (checks.some(check => input.answers[check.questionIndex] !== check.selectedIndex)) throw new ApiError(409,'Đáp án đã chọn được khóa. Hãy tải lại trang để tiếp tục.');
        quiz.result = gradeQuiz(quiz,input.answers,accessible);
        if (!await store.save(scope,id,record.revision,quiz)) throw new ApiError(409, 'Bài đã được cập nhật. Hãy tải lại trang để xem kết quả.');
        return json({result:quiz.result});
      }
    }
    if (resource === 'evaluation' && path.length === 2 && method === 'GET') {
      const key=JSON.stringify([context.tenant,library.signature]);
      let report=evaluationCache.get(key);
      if (!report) {
        report=evaluateLibrary(library.published);
        if (evaluationCache.size >= 24) evaluationCache.delete(evaluationCache.keys().next().value);
        evaluationCache.set(key,report);
      }
      return json(report);
    }
    if (resource === 'manage' && path.length === 2 && method === 'GET') return json({documents:reviewList(library)});
    if (resource === 'documents' && method === 'GET') {
      if (path.length === 3) return json({document:documentVersion(library,context.viewer,id,url.searchParams.get('version'))});
      if (path.length === 2) {
        const {q,subject,type,courseId} = Object.fromEntries(url.searchParams);
        const documents = searchDocuments(library.published,context.viewer,{query:(q || '').slice(0,1000),subject,type,courseId});
        return json({documents:documents.map(summarize)});
      }
    }
    if (resource === 'ask' && path.length === 2 && method === 'POST') return json(await ask(input,store,context,library,options.modelEnv));
    if (resource === 'favorites') {
      const accessible = new Set(visibleDocuments(library.published,context.viewer).map(document => document.id));
      const scope = `saved/${context.personal}`;
      if (path.length === 2 && method === 'GET') {
        const record = await store.read(scope,'ids');
        return json({ids: (record?.value || []).filter(id => accessible.has(id))});
      }
      if (path.length === 3 && method === 'PUT') {
        if (typeof input.saved !== 'boolean') throw new ApiError(400, 'Trạng thái lưu không hợp lệ.');
        if (!accessible.has(id)) throw new ApiError(404, 'Không tìm thấy tài liệu.');
        const ids = await updateRecord(store,scope,'ids',previous => {
          const set = new Set(previous || []);
          if (input.saved) set.add(id); else set.delete(id);
          return [...set];
        });
        return json({ids:ids.filter(item => accessible.has(item))});
      }
    }
    throw new ApiError(404, 'Không tìm thấy chức năng này.');
  } catch (error) {
    if (error instanceof ApiError) return json({error:error.message}, error.status);
    console.error('Academic API failure', error.name, error.message);
    return json({error:'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại.'},500);
  }
}
