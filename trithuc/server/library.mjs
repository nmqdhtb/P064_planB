import {seedDocuments, courses} from '../lib/corpus.mjs';
import {visibleDocuments} from '../lib/engine.mjs';
import {ApiError, updateRecord} from './store.mjs';

function seedSeries(id) {
  const seed = seedDocuments.find(document => document.id === id);
  return seed ? {id, versions: [seed]} : null;
}

export function currentDocument(series) {
  return series.versions.filter(document => document.status === 'approved').at(-1);
}

export async function libraryState(store, context) {
  const overrides = await store.list(`library/${context.tenant}`);
  const series = new Map(seedDocuments.map(document => [document.id, {id: document.id, versions:[document]}]));
  for (const entry of overrides) series.set(entry.id, entry.value);
  const published = [...series.values()].map(currentDocument).filter(Boolean);
  return {
    series, published,
    // Include row identity and revision; a review/edit immediately produces a new cache key.
    signature: overrides.map(entry => `${entry.id}:${entry.revision}`).join(',')
  };
}

export function reviewList(library) {
  return [...library.series.values()].flatMap(series => {
    const approved = currentDocument(series);
    const other = series.versions.filter(document => document.status !== 'approved');
    return approved ? [approved, ...other] : other;
  }).sort((a,b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function documentVersion(library, viewer, id, version) {
  const series = library.series.get(id);
  const latest = series && currentDocument(series);
  if (!latest || !visibleDocuments([latest], viewer).length) throw new ApiError(404, 'Không tìm thấy tài liệu trong phạm vi truy cập.');
  const selected = version ? series.versions.find(doc => String(doc.version) === String(version) && doc.status === 'approved') : latest;
  if (!selected || !visibleDocuments([selected], viewer).length) throw new ApiError(404, 'Không tìm thấy phiên bản tài liệu.');
  return selected;
}

export function cleanText(value, label, max, min = 1) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new ApiError(400, `${label} cần từ ${min} đến ${max} ký tự.`);
  }
  return value.trim();
}

export async function submitDocument(store, context, input) {
  const course = courses.find(item => item.id === input.courseId);
  if (!course) throw new ApiError(400, 'Hãy chọn một học phần hợp lệ.');
  const title = cleanText(input.title, 'Tên tài liệu', 180);
  const type = cleanText(input.type, 'Loại tài liệu', 64);
  const access = input.access || 'course';
  if (!['public', 'course', 'faculty'].includes(access)) throw new ApiError(400, 'Phạm vi truy cập không hợp lệ.');
  if (!Array.isArray(input.sections) || !input.sections.length || input.sections.length > 48) throw new ApiError(400, 'Tài liệu cần từ 1 đến 48 mục có nội dung.');
  const sections = input.sections.map((section, index) => {
    if (!section || typeof section !== 'object') throw new ApiError(400, 'Mục tài liệu không hợp lệ.');
    return {id:`s${index+1}`, title: cleanText(section.title, 'Tiêu đề mục', 220), text: cleanText(section.text, 'Nội dung mục', 18000)};
  });
  const summary = input.summary ? cleanText(input.summary, 'Tóm tắt', 1400) : sections[0].text.slice(0,200);
  const baseId = input.documentId ? cleanText(input.documentId, 'Mã tài liệu', 100) : `doc-${crypto.randomUUID()}`;
  const scope = `library/${context.tenant}`;
  const updated = await updateRecord(store, scope, baseId, stored => {
    const existing = stored || seedSeries(baseId);
    if (input.documentId && !existing) throw new ApiError(404, 'Tài liệu gốc không tồn tại.');
    const versions = existing?.versions || [];
    if (versions.some(document => document.status === 'pending')) throw new ApiError(409, 'Tài liệu này đang có phiên bản chờ duyệt.');
    const last = versions.at(-1);
    const version = Number(last?.version || 0) + 1;
    const doc = {
      id: existing ? `${baseId}~v${version}` : baseId,
      documentId: baseId, title, type, courseId: course.id, subject: course.subject, access, summary, sections,
      author: context.viewer.name, version, status: 'pending', updatedAt: new Date().toISOString()
    };
    return {id: baseId, versions: [...versions, doc]};
  });
  return updated.versions.at(-1);
}

export async function reviewDocument(store, context, id, input) {
  const baseId = id.replace(/~v[0-9]+$/, '');
  if (!['approve','reject'].includes(input.decision)) throw new ApiError(400, 'Quyết định phê duyệt không hợp lệ.');
  const note = input.note ? cleanText(input.note, 'Nhận xét', 1200) : '';
  const updated = await updateRecord(store, `library/${context.tenant}`, baseId, stored => {
    const existing = stored || seedSeries(baseId);
    if (!existing) throw new ApiError(404, 'Không tìm thấy tài liệu.');
    const last = existing.versions.at(-1);
    if (last.id !== id || last.status !== 'pending') throw new ApiError(409, 'Phiên bản này không còn chờ duyệt.');
    const document = {...last, reviewNote: note, reviewedBy: context.viewer.name, updatedAt: new Date().toISOString(), status: input.decision === 'approve' ? 'approved' : 'rejected'};
    if (document.status === 'approved') document.id = baseId;
    return {...existing, versions: [...existing.versions.slice(0,-1), document]};
  });
  return updated.versions.at(-1);
}
