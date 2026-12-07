import {seedDocuments} from './corpus.mjs';
import {prototypeCoreLessons} from './prototype-core-lessons.mjs';
import {prototypeDatabaseLessons} from './prototype-database-lessons.mjs';
import {prototypeSocialLessons} from './prototype-social-lessons.mjs';

const normalized = value => String(value ?? '').normalize('NFC').replace(/\s+/gu,' ').trim();
const seedSources = new Map(seedDocuments.flatMap(document => document.sections.map(section => [document.id+':'+section.id,{document,section}])));
const sourceKey = topic => JSON.stringify([topic.source.documentId,topic.source.version,topic.source.sectionId,topic.source.quote]);
const sentenceList = value => (String(value || '').match(/[\s\S]+?(?:[.!?]+(?=\s|$)|$)/gu) || [String(value || '')]).map(sentence => sentence.trim()).filter(Boolean);
const unique = items => [...new Set(items.filter(Boolean))];

function rephrase(sentence) {
  const value = sentence.replace(/[.!?]+$/u,'').trim();
  const definition = value.match(/^(.{3,90}?) là (.+)$/u);
  return definition ? 'Điều cần nhớ về '+definition[1].charAt(0).toLocaleLowerCase('vi')+definition[1].slice(1)+': '+definition[2]+'.' : value+'.';
}

function importedLesson(topic) {
  const statements = sentenceList(topic.source.quote);
  const main = statements.slice(0,3).map(rephrase);
  const label = topic.source.sectionTitle || topic.title;
  const example = statements.find(statement => /ví dụ|chẳng hạn|có thể thấy/iu.test(statement));
  return {
    content:'Để nắm “'+label+'”, hãy tách nội dung thành các ý cần hiểu:\n'+main.map((text,index) => (index+1)+'. '+text).join('\n')+'\nKhi tự trình bày lại, giữ nguyên đối tượng và điều kiện được nêu trong tài liệu.',
    objectives:['Trình bày ý chính của “'+label+'” bằng lời của bạn.','Chỉ ra căn cứ trong đoạn nguồn trước khi đưa ra kết luận.'],
    example:{title:example ? 'Tình huống trong tài liệu' : 'Tình huống đối chiếu nguồn',content:example || 'Một bạn tóm tắt nội dung bằng câu: “'+main[0]+'” Hãy mở mục nguồn và kiểm tra xem bản tóm tắt đã giữ đủ đối tượng, điều kiện và giới hạn hay chưa.'},
    question:{question:'Ý chính nào cần giữ khi giải thích “'+label+'”?',hint:'Xác định đối tượng và điều được khẳng định về đối tượng đó.',answer:main.join(' ')},
    checks:[{question:'Chọn một câu trong tài liệu chứng minh ý chính vừa nêu.',hint:'Đối chiếu phần trích dẫn của đúng mục, không suy rộng ra ngoài nguồn.',answer:topic.source.quote}],
    takeaways:main
  };
}

function lessonFor(topic) {
  const key = topic.source.documentId+':'+topic.source.sectionId;
  const expected = seedSources.get(key);
  const matchesSeed = expected && String(topic.source.version)===String(expected.document.version) && normalized(topic.source.quote)===normalized(expected.section.text);
  const curated = matchesSeed && (prototypeDatabaseLessons[key] || prototypeCoreLessons[topic.source.sectionId] || prototypeSocialLessons[topic.source.sectionId]);
  const entry = curated || importedLesson(topic);
  const label = topic.source.sectionTitle || topic.title;
  const recall = {question:'Hãy giải thích “'+label+'” cho một bạn mới học trong 2–3 câu.',hint:'Nêu khái niệm trước, sau đó nói rõ điều kiện hoặc điểm dễ nhầm.',answer:entry.content};
  const evidence = {question:'Dựa vào mục “'+label+'”, điều gì là căn cứ để kiểm tra lời giải thích của bạn?',hint:'Tìm phát biểu trong đoạn nguồn có cùng đối tượng và điều kiện.',answer:topic.source.quote};
  return {...entry,label,source:topic.source,recall,evidence,checks:[entry.question,...(entry.checks || []),recall,evidence].filter(Boolean)};
}

function evenly(items,count) {
  if (items.length<=count) return items;
  return Array.from({length:count},(_,index) => items[Math.floor(index*(items.length-1)/(count-1))]);
}

const practiceModes = [
  ['Dự đoán trước khi xem lời giải','Viết dự đoán cho tình huống minh họa, rồi đối chiếu từng điều kiện với nguồn.'],
  ['Tìm và sửa điểm nhầm','Tạo một bản giải thích có một lỗi về điều kiện hoặc đối tượng, sau đó tự đánh dấu và sửa lỗi bằng nguồn.'],
  ['Giải thích cho người mới','Dùng 3 câu để giải thích trọng tâm, một câu cho định nghĩa, một câu cho ví dụ và một câu cho điều cần tránh.'],
  ['Vẽ lại cấu trúc kiến thức','Vẽ sơ đồ gồm khái niệm, điều kiện và kết luận; ghi mục nguồn cạnh từng nhánh.'],
  ['Đổi cách biểu diễn','Chuyển lời giải thích thành bảng gồm nội dung đúng, điều kiện áp dụng và điểm dễ nhầm.'],
  ['Kiểm tra một lập luận','Đọc lại lời giải hôm trước, tìm chỗ kết luận rộng hơn căn cứ và viết lại cho chính xác.'],
  ['Tự thiết kế câu hỏi','Viết một câu hỏi nhận biết và một câu hỏi vận dụng chỉ sử dụng thông tin trong mục nguồn; tự soạn đáp án.'],
  ['Ôn từ trí nhớ có kiểm chứng','Gấp tài liệu, ghi lại ba điều bạn nhớ; mở nguồn và dùng màu khác sửa các phần còn thiếu.']
];

function modeCheck(entry,index) {
  const {label,example,question,content,takeaways,source} = entry;
  const tasks = [
    {question:'Trước khi đọc ví dụ “'+example.title+'” của “'+label+'”, hãy dự đoán lời giải: '+question.question,hint:'Ghi dự đoán trước, rồi đối chiếu điều kiện trong nguồn.',answer:question.answer},
    entry.checks[1] || entry.recall,
    {question:'Một bạn mới học chưa hiểu “'+label+'”. Hãy giải thích bằng 3 câu: khái niệm, cách áp dụng và điểm cần chú ý.',hint:'Giữ đúng đối tượng và điều kiện, tránh chỉ đọc lại tên khái niệm.',answer:content},
    {question:'Vẽ sơ đồ cho “'+label+'” với các nhánh: đối tượng đang xét, quy tắc và kết luận. Điền nội dung nào vào sơ đồ?',hint:'Tách các ý của mục nguồn thay vì bổ sung thông tin bên ngoài.',answer:takeaways.join('\n')+'\nCăn cứ: '+source.quote},
    {question:'Chuyển “'+label+'” thành bảng có cột ý chính và căn cứ kiểm chứng. Hãy hoàn thành một hàng.',hint:'Mỗi ý phải đối chiếu được với đúng mục tài liệu.',answer:'Ý chính: '+takeaways[0]+'\nCăn cứ trong nguồn: '+source.quote},
    {question:'Kiểm tra bản ghi “'+takeaways[0]+'”. Hãy chỉ ra câu nguồn và điều kiện cần giữ khi dùng kết luận này.',hint:'Không mở rộng kết luận sang đối tượng hoặc điều kiện khác.',answer:source.quote},
    {question:'Tự đặt một câu hỏi vận dụng về “'+label+'” rồi soạn đáp án ngắn. Một cặp câu hỏi–đáp án phù hợp là gì?',hint:'Dùng tình huống minh họa và quy tắc có trong nguồn.',answer:'Câu hỏi: '+question.question+'\nĐáp án: '+question.answer},
    {question:'Không nhìn bài học, hãy viết các ý cần nhớ về “'+label+'”; sau đó đánh dấu phần mình còn thiếu.',hint:'Nhớ quy tắc chính trước, rồi kiểm tra điều kiện và điểm dễ nhầm.',answer:takeaways.join('\n')+'\nGiải thích: '+content}
  ];
  return tasks[index%tasks.length];
}

function phaseChecks(entry,phase,index) {
  const mode = modeCheck(entry,index);
  if (phase==='learn') return entry.checks;
  const justify = {question:'Vì sao lời giải trong ví dụ “'+entry.example.title+'” phù hợp với trọng tâm “'+entry.label+'”?',hint:'Nối từng bước của ví dụ với đúng quy tắc hoặc điều kiện trong nguồn.',answer:entry.example.content+'\nQuy tắc cần dùng: '+entry.takeaways.join(' ')};
  const boundaries = {question:'Khi tóm tắt “'+entry.label+'”, những điều kiện hoặc phạm vi nào cần giữ để không kết luận quá rộng?',hint:'Đối chiếu trực tiếp đối tượng và điều kiện được nêu ở mục nguồn.',answer:entry.source.quote};
  if (phase==='recall') return [mode,{...entry.recall,question:'Tự nhớ trước khi xem nguồn: '+entry.recall.question},boundaries,...entry.checks];
  if (phase==='apply') return [mode,justify,entry.question,boundaries,...entry.checks];
  return [mode,boundaries,entry.checks[1] || entry.recall,justify,...entry.checks];
}

function balancedChecks(entries,phase,index,final) {
  const groups = entries.map((entry,entryIndex) => phaseChecks(entry,phase,index+entryIndex));
  const checks = [];
  const questions = new Set();
  for (let offset=0; offset<Math.max(...groups.map(group => group.length)) && checks.length<5; offset++) {
    for (const group of groups) {
      const check = group[offset];
      const key = normalized(check?.question);
      if (check && !questions.has(key) && checks.length<5) { checks.push(check); questions.add(key); }
    }
  }
  if (final && entries.length>1) {
    const [first,last] = [entries[0],entries.at(-1)];
    const comparison = {question:'Trong tổng ôn, phân biệt “'+first.label+'” và “'+last.label+'”: mỗi trọng tâm giúp trả lời câu hỏi nào?',hint:'Nêu vai trò của từng trọng tâm, không tự suy ra quan hệ nhân quả giữa chúng.',answer:first.label+': '+first.takeaways.join(' ')+'\n'+last.label+': '+last.takeaways.join(' ')};
    checks.splice(4,checks.length===5 ? 1 : 0,comparison);
  }
  return checks;
}

function balancedNotes(entries,field,limit) {
  const chosen = evenly(entries,limit);
  const notes = [];
  for (let offset=0; notes.length<limit; offset++) {
    let added = false;
    for (const entry of chosen) {
      const value = entry[field]?.[offset];
      if (value && notes.length<limit) { notes.push(value); added = true; }
    }
    if (!added) break;
  }
  return unique(notes);
}

function topicContent(topic,lesson,phase,mode) {
  if (phase==='learn') return lesson.content;
  if (phase==='recall') return 'Tự nhớ lại trước khi đọc: '+lesson.question.question+'\nSau khi trả lời, dùng các điểm sau để kiểm tra:\n'+lesson.takeaways.map(text => '• '+text).join('\n')+'\nNhiệm vụ củng cố: '+mode[1];
  if (phase==='apply') return 'Áp dụng trọng tâm “'+lesson.label+'” vào một tình huống cụ thể.\n'+lesson.example.content+'\nĐiểm quyết định trong lời giải: '+lesson.takeaways.join(' ')+'\nThử thách hôm nay: '+mode[1];
  return 'Rà soát “'+lesson.label+'” theo ba câu hỏi: đang xét đối tượng nào, điều kiện nào phải đúng và kết luận dừng ở đâu?\n'+lesson.takeaways.map(text => '• '+text).join('\n')+'\nĐối chiếu lại lời giải: '+lesson.question.answer+'\nBài ôn nâng mức: '+mode[1];
}

export function upgradePrototypeMaterial(material) {
  if (material?.method!=='prototype' || material.lessonFormat || !String(material.overview || '').startsWith('Lộ trình mẫu ') ||
    !Array.isArray(material.days) || !material.days.length || material.days.some(day => !Array.isArray(day.topics) || !day.topics.length || day.topics.some(topic => !topic.source || typeof topic.source.quote!=='string' || !topic.source.quote.trim() || topic.content!==topic.source.quote))) return material;
  const bank = [...new Map(material.days.flatMap(day => day.topics).map(topic => [sourceKey(topic),topic])).values()];
  const lessons = new Map(bank.map(topic => [sourceKey(topic),lessonFor(topic)]));
  const seen = new Map();
  const lastSeen = new Map();
  const days = material.days.map((day,index) => {
    const entries = day.topics.map(topic => lessons.get(sourceKey(topic)));
    const previouslySeen = day.topics.map(topic => seen.has(sourceKey(topic)));
    const newTopic = previouslySeen.some(value => !value);
    const occurrence = Math.max(...day.topics.map(topic => seen.get(sourceKey(topic)) || 0));
    const final = material.days.length>1 && index===material.days.length-1;
    const phase = final ? 'review' : newTopic ? 'learn' : ['recall','apply','review'][(occurrence-1)%3];
    const previousDay = Math.max(...day.topics.map(topic => lastSeen.get(sourceKey(topic)) || 0));
    day.topics.forEach(topic => seen.set(sourceKey(topic),(seen.get(sourceKey(topic)) || 0)+1));
    day.topics.forEach(topic => lastSeen.set(sourceKey(topic),day.day));
    const selectedMode = practiceModes[index%practiceModes.length];
    const mode = [selectedMode[0],selectedMode[1]+(previousDay ? ' So sánh lời giải hôm nay với ghi chú ngày '+previousDay+' để nhận ra điều đã nhớ chắc và lỗi còn lặp lại.' : '')];
    const relevant = final ? evenly([...lessons.values()],5) : entries;
    const selfCheck = balancedChecks(relevant,phase,index,final);
    const objectives = balancedNotes(relevant,'objectives',4);
    const takeaways = balancedNotes(relevant,'takeaways',8);
    const prefixes = {learn:'Hiểu kiến thức',recall:'Tự nhớ lại',apply:'Luyện vận dụng',review:final ? 'Tổng ôn và tự kiểm tra' : 'Củng cố có kiểm chứng'};
    return {...day,
      title:prefixes[phase]+' · '+(final ? 'Kết nối các trọng tâm đã học' : entries.map(entry => entry.label).join(' và ')),phase,
      overview:final ? 'Tổng hợp kiến thức từ các tài liệu đã chọn, tự trả lời câu hỏi trước rồi mới mở đáp án và nguồn kiểm chứng.' : phase==='learn' ? 'Học qua lời giải thích ngắn, xem ví dụ minh họa rồi thử tự giải thích mà không nhìn tài liệu.' : mode[0]+': '+mode[1],
      topics:day.topics.map((topic,topicIndex) => ({...topic,content:topicContent(topic,entries[topicIndex],previouslySeen[topicIndex] ? phase : 'learn',mode)})),
      objectives:unique([...(final ? ['Kết nối và phân biệt các trọng tâm trong toàn bộ lộ trình.'] : []),...objectives]),
      examples:evenly(relevant,2).map(entry => ({...entry.example})),selfCheck:selfCheck.map(check => ({...check})),takeaways,
      practice:unique([mode[1],...selfCheck.slice(0,2).map(check => check.question),'Hoàn thành các câu tự kiểm tra trước khi mở gợi ý hoặc đáp án; ghi lại điểm cần ôn tiếp.'])
    };
  });
  return {...material,lessonFormat:'prototype-v1',
    overview:'Lộ trình mẫu '+days.length+' ngày được biên soạn thành bài học ngắn: hiểu kiến thức, xem ví dụ, tự nhớ lại và luyện vận dụng. '+bank.length+' trọng tâm từ các tài liệu đã chọn '+(days.length>1 ? 'được củng cố theo từng ngày; ngày cuối dành cho kết nối kiến thức và tự kiểm tra.' : 'được học và tự kiểm tra ngay trong một buổi ôn.'),days};
}
