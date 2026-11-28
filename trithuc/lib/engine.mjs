export { seedDocuments, courses } from './corpus.mjs';

const normalize = value => String(value ?? '').toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');

const stopwords = new Set((
  'la gi the nao duoc nhung va cua trong ve voi khi mot nhieu cac cua tai sao vi sao vay ' +
  'theo cho toi minh ban hay xin nhe noi dung huong dan hay thong tin nay kia viec chung chia se ' +
  'tu nhu o ra de den chac se co the khong phai hoc tap bai mon sach lieu giao trinh ' +
  'giai thich phan biet so sanh goi y vi du on luyen lo trinh ke hoach tim kiem tong hop ' +
  'trung tam xin chao giup can xem tan noi them ngan gon chi tiet khac nhau giua tinh cach ' +
  'trinh bay neu duoi day nen hay vui long thu vien moi xuat cac phai giang lien quan'
).split(/\s+/));
// Topic aliases form a small interpretable concept index. They never generate answer text.
const synonymGroups = [
  ['vectơ', 'véc tơ', 'vector', 'véc-tơ'], ['ma trận', 'matrix'],
  ['học máy', 'machine learning'], ['trí tuệ nhân tạo', 'artificial intelligence', 'AI'],
  ['có giám sát', 'có nhãn', 'supervised learning'], ['không giám sát', 'unsupervised'],
  ['quá khớp', 'overfitting', 'overfit', 'học thuộc lòng dữ liệu'],
  ['xác thực', 'validation', 'kiểm định mô hình'], ['kiểm thử', 'test set', 'tập test'],
  ['precision', 'positive predictive value'], ['recall', 'sensitivity'],
  ['rò rỉ dữ liệu', 'data leakage'], ['trị riêng', 'giá trị riêng', 'eigenvalue'],
  ['vectơ riêng', 'eigenvector'], ['định thức', 'determinant'], ['nghịch đảo', 'khả nghịch', 'invertible'],
  ['độc lập tuyến tính', 'linearly independent'], ['hạng ma trận', 'hạng của ma trận', 'matrix rank'],
  ['chi phí cơ hội', 'opportunity cost'], ['co giãn', 'elasticity'], ['cân bằng thị trường', 'giá cân bằng', 'market equilibrium'],
  ['giá trần', 'price ceiling'], ['cận biên', 'marginal'], ['khóa chính', 'primary key'],
  ['khóa ngoại', 'foreign key'], ['left join', 'nối trái'], ['inner join', 'nối trong'],
  ['phụ thuộc hàm', 'functional dependency'], ['chuẩn hóa', 'normalization'],
  ['trung vị', 'median'], ['trung bình cộng', 'arithmetic mean'], ['ngoại lai', 'outlier', 'giá trị cực đoan'],
  ['độ lệch chuẩn', 'standard deviation'], ['phương sai', 'variance'], ['xác suất có điều kiện', 'conditional probability'],
  ['nhân quả', 'causation'], ['tương quan', 'correlation'], ['phần dư', 'residual'],
  ['giả thuyết', 'hypothesis'], ['thiên lệch chọn mẫu', 'sai lệch chọn mẫu', 'sampling bias'],
  ['diễn giải', 'paraphrase'], ['trích dẫn', 'ghi nguồn', 'dẫn nguồn', 'citation'],
].map(group => group.map(normalize));

const canonicalText = value => ' ' + normalize(value) + ' ';
const contains = (padded, phrase) => Boolean(phrase && padded.includes(' ' + phrase + ' '));
const contentWords = value => normalize(value).split(' ').filter(w => w && !stopwords.has(w));

function features(value) {
  const padded = canonicalText(value);
  const words = contentWords(value);
  const tokens = new Map();
  for (const word of words) tokens.set(word, (tokens.get(word) ?? 0) + 1);
  const concepts = new Set();
  synonymGroups.forEach((aliases, id) => {
    if (aliases.some(alias => contains(padded, alias))) concepts.add(id);
  });
  return { padded, words, tokens, concepts };
}

export function visibleDocuments(documents, viewer) {
  if (!viewer || !['teacher', 'student'].includes(viewer.role)) return [];
  const enrolled = new Set(viewer.courseIds ?? []);
  return documents.filter(doc => doc.status === 'approved' &&
    (doc.access === 'public' || (doc.access === 'course' && (viewer.role === 'teacher' || enrolled.has(doc.courseId))) ||
     (doc.access === 'faculty' && viewer.role === 'teacher')));
}

function filteredDocuments(documents, viewer, { courseId, subject, type } = {}) {
  return visibleDocuments(documents, viewer).filter(doc =>
    (!courseId || doc.courseId === courseId) && (!subject || doc.subject === subject) && (!type || doc.type === type));
}

const sectionCache = new WeakMap();
function indexDocument(doc) {
  if (sectionCache.has(doc)) return sectionCache.get(doc);
  const rows = (doc.sections ?? []).filter(s => typeof s.text === 'string' && s.text.trim()).map(s => {
    const aliases = [s.title, ...(s.keywords ?? [])].map(normalize).filter(Boolean);
    const heading = features([s.title, ...aliases].join(' '));
    const body = features([s.title, ...aliases, s.text, doc.title].join(' '));
    return { doc, section: s, heading, body, aliases, title: normalize(doc.title), docTitle: features(doc.title) };
  });
  sectionCache.set(doc, rows);
  return rows;
}

function compareScores(a, b) {
  return b.score - a.score || b.coverage - a.coverage;
}

function rankSections(documents, query) {
  const rows = documents.flatMap(indexDocument);
  if (!rows.length) return [];
  const q = features(query);
  // For an application in a named setting, the source must discuss that setting.
  const application = normalize(query).match(/\b(?:ung dung|ap dung)\b.*?\b(?:trong|vao|cho)\s+(.+)$/)?.[1];
  const setting = application?.replace(/\b(nhu the nao|ra sao|duoc khong|the nao|la gi|khong)\b.*$/, '').trim();
  // Lexical retrieval uses BM25 with query-local document frequency, scoped to allowed sections.
  const idf = new Map();
  for (const term of q.tokens.keys()) {
    const df = rows.filter(row => row.body.tokens.has(term)).length;
    idf.set(term, Math.log(1 + (rows.length - df + 0.5) / (df + 0.5)));
  }
  const totalWeight = Array.from(idf.values()).reduce((a, b) => a + b, 0);
  const avgLength = rows.reduce((sum, r) => sum + r.body.words.length, 0) / rows.length;
  const scored = rows.map(row => {
    let lexical = 0, matched = 0, matchedCount = 0, headingWeight = 0, headingCount = 0;
    for (const [term, weight] of idf) {
      const tf = row.body.tokens.get(term);
      if (!tf) continue;
      const lengthNorm = 1.2 * (0.25 + 0.75 * row.body.words.length / (avgLength || 1));
      lexical += weight * tf * 2.2 / (tf + lengthNorm);
      matched += weight;
      matchedCount++;
      if (row.heading.tokens.has(term)) {
        headingWeight += weight;
        headingCount++;
      }
    }
    const conceptHits = [...q.concepts].filter(c => row.body.concepts.has(c)).length;
    const conceptSimilarity = conceptHits / (Math.sqrt(q.concepts.size * row.body.concepts.size) || 1);
    const exactAlias = row.aliases.some(alias => contains(q.padded, alias));
    const titleHit = contains(q.padded, row.title);
    const coverage = totalWeight ? matched / totalWeight : 0;
    const titleCoverage = row.docTitle.tokens.size > 0 &&
      [...row.docTitle.tokens.keys()].every(term => q.tokens.has(term));
    const score = lexical + 0.65 * headingWeight + 5 * conceptSimilarity + 3 * coverage +
      (exactAlias ? 6 : 0) + (titleHit || titleCoverage ? 5 : 0);
    const supported = exactAlias || titleHit || (conceptHits > 0 && (coverage >= 0.3 || q.tokens.size <= 2)) ||
      (headingCount >= 2 && coverage >= 0.46) || (headingCount >= 1 && coverage >= 0.68 && q.tokens.size >= 2) ||
      (matchedCount >= 3 && coverage >= 0.8);
    const settingSupported = !setting || contains(row.body.padded, setting);
    const confident = supported && settingSupported && (coverage >= 0.5 || q.tokens.size <= 3);
    return { ...row, score, coverage, confident, titleHit: titleHit || titleCoverage, conceptHits };
  });
  return scored.sort(compareScores);
}

export function searchDocuments(documents, viewer, filters = {}) {
  const allowed = filteredDocuments(documents, viewer, filters);
  const query = String(filters.query ?? '').trim();
  if (!query) return allowed;
  const q = features(query);
  const ranking = rankSections(allowed, query);
  const scores = new Map();
  for (const row of ranking) {
    const metadata = [row.doc.title, row.doc.code, row.doc.courseId, row.doc.type, row.doc.subject, row.doc.author]
      .some(value => value && (contains(canonicalText(value), normalize(query)) || contains(q.padded, normalize(value))));
    // Literal subject/course queries may have no vocabulary in the section itself.
    if (row.confident || metadata || (row.coverage >= 0.42 && q.tokens.size > 0)) {
      const score = row.score + (metadata ? 5 : 0);
      scores.set(row.doc, Math.max(score, scores.get(row.doc) ?? 0));
    }
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([doc]) => doc);
}

function isAssessmentRequest(q) {
  const graded = /\b(tinh diem|lay diem|cham diem|de nop|nop bai|bai nop|dang thi|bai (kiem tra|thi|giua ky|cuoi ky)|de (thi|kiem tra)|kiem tra (co diem|giua ky|cuoi ky)|graded|exam|quiz|assignment for credit|for (a )?grade)\b/;
  const answerKey = /\b(dap an|loi giai) (cua |cho )?(de|bai (kiem tra|thi)|cau [0-9])\b|\b(lam ho|lam thay|giai ho|viet ho|viet thay|chon dap an (dung|ho)|chep bai)\b/;
  return graded.test(q) || answerKey.test(q);
}

function pickMode(mode, q) {
  if (['academic', 'learning', 'hub'].includes(mode)) return mode;
  if (/\b(tim (sach|giao trinh|tai lieu|bai giang)|thu vien|kho tai lieu|tong hop (cac )?tai lieu|de xuat tai lieu)\b/.test(q)) return 'hub';
  if (/\b(lo trinh|on tap|ke hoach|giup (toi |minh )?hieu|de hieu|goi y|vi du|giai thich|cach hoc|tu hoc)\b/.test(q)) return 'learning';
  return 'academic';
}

const insufficientText = 'Tôi chưa tìm thấy đoạn tài liệu đã duyệt đủ để trả lời câu hỏi này. Bạn có thể nêu tên khái niệm hoặc chọn học phần để thu hẹp phạm vi tìm kiếm.';

function paragraph(text, citationIds = []) { return { text, citationIds }; }
function response(mode, status, items, citations = [], sources = [], contextQuestion) {
  const text = items.map(p => p.text + (p.citationIds.length ? ' ' + p.citationIds.map(n => '[' + n + ']').join(' ') : '')).join('\n\n');
  const documents = [...new Set(citations.map(citation => citation.documentId))];
  const prepared = {answer: {mode, status, text, items, citations, documents}, sources};
  if (contextQuestion && sources.length) prepared.contextQuestion = contextQuestion;
  return prepared;
}
function source(row, quote = row.section.text) {
  return { documentId: row.doc.id, sectionId: row.section.id, title: row.doc.title,
    sectionTitle: row.section.title, quote, version: row.doc.version };
}

// Keep excerpts short even when an uploaded section spans several pages.
// Taking one contiguous span preserves the reader's ability to verify the quote.
function evidenceExcerpt(text, question) {
  if (text.length <= 1200) return text;
  const chunks = [...text.matchAll(/[^\s][\s\S]{0,599}(?:\s|$)|[^\s][\s\S]{0,599}/g)];
  if (!chunks.length) return text.slice(0, 600);
  const terms = new Set(contentWords(question));
  const best = chunks.map(chunk => {
    const overlap = [...new Set(contentWords(chunk[0]))].filter(term => terms.has(term)).length;
    return { offset:chunk.index, length:chunk[0].length, overlap };
  }).sort((a, b) => b.overlap - a.overlap)[0];
  // Expand to punctuation boundaries when a matching chunk starts or ends mid-sentence.
  const start = best.offset === 0 ? 0 : text.slice(0, best.offset).search(/(?:[.!?]\s+|\n)[^.!?\n]*$/);
  const end = best.offset + best.length;
  const nextBreak = text.slice(end, end + 240).search(/[.!?](?=\s|$)|\n/);
  const left = start >= 0 && best.offset - start < 240 ? start + (best.offset ? 1 : 0) : best.offset;
  return text.slice(left, nextBreak < 0 ? end : end + nextBreak + 1).trim();
}

function academicSources(allowed, question, ranked) {
  // Look up the individual topics of a compound question. A passage about one
  // topic can be strong evidence even when it covers little of the whole query.
  const comparing = /\b(?:so sanh|phan biet|khac|doi chieu)\b/.test(normalize(question));
  const query = question.normalize('NFC').toLowerCase();
  const compoundQuery = comparing ? query.replace(/\s+(?:so )?(?:với|voi)\s+/gu, ' và ') : query;
  const parts = compoundQuery.split(/[,;?]|\s+(?:và|va|so với|so voi|cũng như|cung nhu)\s+/u)
    .map(part => part.trim()).filter(part => contentWords(part).length);
  const candidates = [];
  if (ranked.length) candidates.push({row: ranked[0], query: question});
  if (parts.length > 1 && parts.length <= 4) {
    const topicMatches = parts.map(part => ({
      row: rankSections(allowed, part).find(row => row.confident),
      query: part
    }));
    const matches = topicMatches.filter(match => match.row);
    if (ranked.length || matches.length === parts.length) candidates.push(...matches);
  }
  for (const row of ranked.slice(1, 5)) candidates.push({row, query: question});

  const sources = [];
  for (const {row, query} of candidates) {
    if (sources.some(s => s.documentId === row.doc.id && s.sectionId === row.section.id)) continue;
    sources.push(source(row, evidenceExcerpt(row.section.text, query)));
    if (sources.length === 5) break;
  }
  return sources;
}

function isTopicFollowUp(query) {
  const remaining = query.replace(/\b(?:vi du|cu the hon|noi ro hon|giai thich (?:them|ro hon|ky hon)|khai niem (?:nay|do))\b/g, ' ');
  if (remaining === query) return false;
  // An explicit new subject overrides the conversation even if no source matches it.
  const topic = remaining.replace(/\b(?:ban co the|duoc khong|them|cu the|minh hoa|nhe|nua|nay|do|hon)\b/g, ' ');
  return !contentWords(topic).length;
}

export function prepareQuestion(documents, viewer, options = {}) {
  const question = String(options.question ?? '').trim().slice(0, 3000);
  const query = normalize(question);
  const mode = pickMode(options.mode, query);
  const allowed = filteredDocuments(documents, viewer, options);
  if (isAssessmentRequest(query)) {
    const topic = query.match(/\b(?:ve|chu de|on)\s+(.+)$/)?.[1] || question;
    const hint = rankSections(allowed, topic).find(row => row.confident && row.section.exercise);
    const start = paragraph('Với bài có đánh giá, bạn hãy tự viết bước làm đầu tiên. Tôi có thể giúp bạn xem lại khái niệm và nhận xét lập luận bạn đã thử.');
    if (hint) {
      return response(mode, 'guarded', [start, paragraph('Gợi ý tự học · ' + hint.section.exercise, [1])],
        [source(hint, hint.section.exercise)]);
    }
    return response(mode, 'guarded', [start, paragraph('Bạn đang vướng ở khái niệm hay bước suy luận nào?')]);
  }
  if (!query || !allowed.length) return response(mode, 'insufficient', [paragraph(insufficientText)]);
  if (mode === 'hub') {
    const filters = { ...options };
    let hubQuery = ' ' + query + ' ';
    for (const key of ['type','subject']) {
      const value = [...new Set(allowed.map(doc => doc[key]))].find(value => contains(hubQuery, normalize(value)));
      if (value) {
        filters[key] = value;
        hubQuery = hubQuery.replace(' ' + normalize(value) + ' ', ' ');
      }
    }
    hubQuery = hubQuery.replace(/\b(tim kiem|tim|tong hop|goi y|de xuat|cac|cho (toi|minh)|tai lieu|trong (kho|thu vien)|ve|giup (toi|minh))\b/g, ' ').replace(/\s+/g, ' ').trim();
    const matches = searchDocuments(documents, viewer, { ...filters, query: hubQuery }).slice(0, 4);
    const rows = matches.map(doc => hubQuery ? rankSections([doc], hubQuery)[0] : indexDocument(doc)[0]).filter(Boolean);
    if (!rows.length) return response(mode, 'insufficient', [paragraph(insufficientText)]);
    // The Hub provides actual section excerpts as previews of the matched documents.
    return response(mode, 'answered', rows.map((r, i) => paragraph(r.doc.title + ' · ' + r.section.title, [i + 1])), rows.map(r => source(r, evidenceExcerpt(r.section.text, question))));
  }

  let retrievalQuery = question;
  let ranked = rankSections(allowed, question).filter(row => row.confident);
  const plan = /\b(lo trinh|ke hoach|on tap|on luyen|thu tu hoc)\b/.test(query);
  // Only resolve short, explicit follow-ups against a prior user question.
  if (!ranked.length && isTopicFollowUp(query) && Array.isArray(options.history)) {
    for (const turn of options.history.slice().reverse()) {
      const previous = turn?.question ?? (turn?.role === 'user' ? turn.content : '');
      if (typeof previous !== 'string' || !previous.trim()) continue;
      const priorQuery = normalize(previous);
      if (isTopicFollowUp(priorQuery)) continue;
      if (!isAssessmentRequest(priorQuery)) {
        retrievalQuery = previous.slice(0, 1000);
        ranked = rankSections(allowed, retrievalQuery).filter(row => row.confident);
      }
      break;
    }
  }
  const sources = mode === 'academic' && options.includeSources !== false
    ? academicSources(allowed, retrievalQuery, ranked) : [];
  const contextQuestion = retrievalQuery === question ? undefined : retrievalQuery;
  if (!ranked.length) {
    if (mode === 'learning' && plan && options.courseId && allowed.length) ranked = allowed.flatMap(indexDocument);
    else return response(mode, 'insufficient', [paragraph(insufficientText)], [], sources, contextQuestion);
  }
  if (!ranked.length) return response(mode, 'insufficient', [paragraph(insufficientText)]);
  const top = ranked[0];
  if (mode === 'learning' && plan) {
    const steps = indexDocument(top.doc).slice(0, 3);
    return response(mode, 'answered', steps.map((r, i) => paragraph(
      'Bước ' + (i + 1) + ' · ' + r.section.title + '\n' +
      (r.section.exercise || 'Đọc mục này, ghi lại luận điểm chính và tự diễn đạt lại bằng lời của bạn.'), [i + 1])), steps.map(r => source(r, r.section.exercise || r.section.text)));
  }

  const items = [], citations = [];
  const evidence = evidenceExcerpt(top.section.text, question);
  for (const sentence of evidence.split(/(?<=[.!?])\s+/u)) {
    const excerpt = sentence.trim();
    if (!excerpt) continue;
    items.push(paragraph(excerpt, [1]));
  }
  citations.push(source(top, evidence));
  if (mode === 'learning') {
    if (top.section.exercise) {
      citations.push(source(top, top.section.exercise));
      items.push(paragraph('Tự kiểm tra · ' + top.section.exercise, [2]));
    } else items.push(paragraph('Tự kiểm tra · Bạn có thể diễn đạt lại ý chính bằng lời của mình và đối chiếu với đoạn nguồn bên dưới.'));
  }
  return response(mode, 'answered', items, citations, sources, contextQuestion);
}

export function answerQuestion(documents, viewer, options = {}) {
  return prepareQuestion(documents, viewer, {...options, includeSources: false}).answer;
}
