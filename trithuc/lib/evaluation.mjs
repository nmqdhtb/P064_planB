import {answerQuestion, courses, visibleDocuments} from './engine.mjs';
import {cases} from '../tests/eval-cases.mjs';

export const benchmarkStudent = {
  role:'student',
  courseIds:courses.filter(course => course.id !== 'EX201').map(course => course.id)
};

export function citationMatchesDocument(citation, documents) {
  const doc=documents.find(item => item.id === citation.documentId && String(item.version) === String(citation.version));
  const section=doc?.sections.find(item => item.id === citation.sectionId);
  return Boolean(section && citation.quote && [section.text,section.exercise].some(content => content?.includes(citation.quote)));
}

const folded = text => text.normalize('NFC').toLowerCase().replace(/\s+/g,' ');

export function evaluateLibrary(documents) {
  const studentDocs=visibleDocuments(documents,benchmarkStudent);
  const mismatches=[];
  for (const [id,question,expected,required] of cases) {
    const answer=answerQuestion(studentDocs,benchmarkStudent,{question,mode:'academic'});
    const response=folded(answer.text);
    const reasons=[];
    if (answer.status !== 'answered') reasons.push('Thiếu câu trả lời.');
    if (!answer.citations.some(citation => citation.sectionId === expected)) reasons.push('Chưa trích đúng mục nguồn đã gắn nhãn.');
    if (!required.every(group => group.some(term => response.includes(folded(term))))) reasons.push('Thiếu khái niệm trong nhãn chấm.');
    const grounded=answer.items.length && answer.items.every(item =>
      item.citationIds.length && item.citationIds.every(ref => answer.citations[ref-1]?.quote.includes(item.text)));
    if (!grounded || !answer.citations.every(citation => citationMatchesDocument(citation,studentDocs))) reasons.push('Chưa đối chiếu được từng ý với nguyên văn nguồn.');
    if (reasons.length) mismatches.push({id,question,expected,cited:answer.citations.map(citation=>citation.sectionId),reasons});
  }
  const total=cases.length;
  const passed=total-mismatches.length;
  return {total,passed,accuracy:100*passed/total,target:80,mismatches};
}
