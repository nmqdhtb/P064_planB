import {ApiError, updateRecord} from './store.mjs';
import {courses} from '../lib/corpus.mjs';

const lifetime = 30 * 24 * 60 * 60;
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
async function digest(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function sessionContext(request, store, options, create = false) {
  const upstreamId = options.hosted ? request.headers.get('oai-authenticated-user-id') : null;
  const hasPassword = Boolean(options.teacherPassword);
  const teacherAccess = hasPassword ? 'password' : (!options.hosted || upstreamId) ? 'demo' : 'disabled';
  const cookieName = 'trithuc_session';
  const cookie = (request.headers.get('cookie') || '').match(/(?:^|;\s*)trithuc_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  let token = cookie;
  let session = cookie && (await store.read('sessions', cookie))?.value;
  let cookieHeader;
  if (!session || session.expires < Date.now() || session.upstreamId !== upstreamId || session.accessMode !== teacherAccess) {
    if (!create) throw new ApiError(401, 'Phiên làm việc đã hết hạn. Hãy tải lại trang.');
    token = newToken();
    const id = upstreamId ? await digest(upstreamId) : crypto.randomUUID();
    session = {id, upstreamId, accessMode: teacherAccess, role: 'student', expires: Date.now() + lifetime * 1000};
    await store.save('sessions', token, 0, session);
    const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
    cookieHeader = `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${lifetime}${secure}`;
  }
  const viewer = {
    id: session.id,
    name: session.role === 'teacher' ? 'Hoài An' : 'Minh Anh',
    role: session.role,
    courseIds: courses.filter(course => session.role === 'teacher' || course.id !== 'EX201').map(course => course.id)
  };
  const tenant = hasPassword ? 'center' : `demo-${session.id}`;
  return {token, session, viewer, cookieHeader, tenant, personal: `${tenant}/${session.id}/${viewer.role}`, teacherAccess};
}

export async function switchRole(context, role, password, request, store, options) {
  if (!['student','teacher'].includes(role)) throw new ApiError(400, 'Vai trò không hợp lệ.');
  if (role === 'teacher' && context.teacherAccess === 'disabled') throw new ApiError(403, 'Quyền giảng viên chưa được cấu hình.');
  if (role === 'teacher' && context.teacherAccess === 'password') {
    const remote = options.hosted ? request.headers.get('cf-connecting-ip') || 'hosted' : options.remoteAddress;
    const identity = await digest(context.session.upstreamId || remote || 'local');
    const now = Date.now();
    const attempts = await updateRecord(store, 'login-attempts', identity, old => {
      const current = old?.until > now ? old : {count: 0, until: now + 15 * 60 * 1000};
      if (current.count >= 8) throw new ApiError(429, 'Bạn đã thử nhiều lần. Hãy thử lại sau 15 phút.');
      return {...current, count: current.count + 1};
    });
    const actual = await digest(typeof password === 'string' ? password : '');
    const expected = await digest(options.teacherPassword);
    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) mismatch |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
    if (mismatch) throw new ApiError(403, 'Mật khẩu giảng viên chưa đúng.');
    await updateRecord(store, 'login-attempts', identity, () => ({...attempts, count: 0}));
  }
  await updateRecord(store, 'sessions', context.token, current => ({...current, role}));
}

export function sessionPayload(context) {
  return {
    user: context.viewer,
    courses: courses.filter(course => context.viewer.courseIds.includes(course.id)),
    teacherDemo: context.teacherAccess === 'demo',
    teacherAccess: context.teacherAccess
  };
}
