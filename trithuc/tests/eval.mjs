import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { seedDocuments, answerQuestion, searchDocuments, visibleDocuments } from '../lib/engine.mjs';
import { behavioralCases } from './eval-cases.mjs';
import { benchmarkStudent, citationMatchesDocument, evaluateLibrary } from '../lib/evaluation.mjs';

const student = benchmarkStudent;
const teacher = { role:'teacher', courseIds:[] };
const goldDocs = visibleDocuments(seedDocuments, student);
const started = performance.now();
const report = evaluateLibrary(seedDocuments);
console.log('Đánh giá trích xuất trên bộ câu hỏi có nhãn nội bộ (mỗi câu 1 điểm)');
console.log('Đúng cả khái niệm, vị trí nguồn và căn cứ từng câu: ' + report.passed + '/' + report.total + ' (' + report.accuracy.toFixed(1) + '%)');
console.log('Thời gian đánh giá câu hỏi: ' + Math.round(performance.now() - started) + ' ms');
for (const mismatch of report.mismatches) console.log('SAI', mismatch);

for (const test of behavioralCases) {
  const answer = answerQuestion(seedDocuments, student, test);
  assert.equal(answer.status, test.status, test.id + ': ' + answer.text);
  if (test.expectedMode) assert.equal(answer.mode, test.expectedMode, test.id);
  assert.ok(answer.citations.every(citation => citationMatchesDocument(citation,goldDocs)), test.id + ': trích dẫn phải trong phạm vi truy cập');
  if (test.id === 'learning') assert.ok(answer.items.length >= 2 && answer.items.every(p => p.citationIds.length));
}
assert.equal(visibleDocuments(seedDocuments, teacher).length, seedDocuments.filter(d => d.status === 'approved').length);
assert.ok(!visibleDocuments(seedDocuments, student).some(d => ['faculty-rubric', 'experimental-design', 'probability-review'].includes(d.id)));
assert.deepEqual(searchDocuments(seedDocuments, null, { query: 'ma trận' }), []);
assert.deepEqual(searchDocuments(seedDocuments, student, { query: 'phân nhóm ngẫu nhiên', courseId: 'EX201' }), []);
assert.equal(searchDocuments(seedDocuments, student, { query: 'DO LECH CHUAN' })[0]?.id, 'statistics');
const followUp = answerQuestion(seedDocuments, student, {
  question: 'Cho tôi ví dụ cụ thể hơn', mode: 'learning',
  history: [{question:'Quá khớp là gì?', answer:{status:'answered'}}],
});
assert.equal(followUp.citations[0]?.sectionId, 'ai-fit');
const uploaded = {
  ...goldDocs[0], id:'uploaded', title:'Nhập môn sinh thái',
  sections:[{ id:'s1', title:'Bài đọc chương đầu',
    text:'Ghi chép quan sát hiện trường. '.repeat(80) +
      'Quần thể chim di cư nhờ nguồn thức ăn theo mùa. ' + 'Lặp lại quan sát định kỳ. '.repeat(80) }],
};
const citedUpload = answerQuestion([uploaded,...seedDocuments], student, { question:'Quần thể chim di cư nhờ gì?' });
assert.equal(citedUpload.citations[0]?.documentId, 'uploaded');
assert.ok(citedUpload.citations[0].quote.includes('Quần thể chim di cư') && citedUpload.citations[0].quote.length <= 1200);
console.log('Đạt ' + behavioralCases.length + ' kiểm tra hành vi và các kiểm tra tìm kiếm, phân quyền, hội thoại, tài liệu nhập mới.');
assert.ok(report.accuracy >= report.target, 'Độ chính xác dưới ngưỡng 80%');
