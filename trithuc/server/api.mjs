import {prepareQuestion, searchDocuments, visibleDocuments} from '../lib/engine.mjs';
import {evaluateLibrary} from '../lib/evaluation.mjs';
import {configuredGeminiModel, generateAcademicAnswer} from '../lib/model.mjs';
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

async function ask(input, store, context, library, modelEnv = {}) {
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
  const history = (prior?.value.messages.slice(-4) || []).map(turn => ({question:turn.question}));
  const modelName = configuredGeminiModel(modelEnv);
  const key = JSON.stringify([context.personal, library.signature, context.viewer.courseIds, mode, input.courseId, question, history, modelName]);
  let answer = answerCache.get(key);
  const cached = Boolean(answer);
  if (!answer) {
    const prepared = prepareQuestion(library.published, context.viewer, {
      question, mode, courseId: input.courseId, history, includeSources: Boolean(modelName)
    });
    answer = prepared.answer;
    if (answer.mode === 'academic') {
      const modelHistory = prepared.contextQuestion ? [{question:prepared.contextQuestion}] : [];
      answer = await generateAcademicAnswer(answer, question, prepared.sources, modelEnv, modelHistory);
    }
    if (!answer.generationFallback || answer.generationFallback === 'not_configured') {
      if (answerCache.size >= 128) answerCache.delete(answerCache.keys().next().value);
      answerCache.set(key, answer);
    }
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
