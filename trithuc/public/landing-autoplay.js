const durations = {ask:19000,plan:22500,quiz:22000,concept:18500};
const playbackRate = 1.15;
const settledTimes = {ask:16000,plan:21000,quiz:19000,concept:10000};
const question = 'Học có giám sát là gì?';
const answer = 'Học có giám sát dùng dữ liệu đã gắn nhãn để học cách dự đoán.';
const lessons = [
  ['Ngày 1 · Nắm vững nền tảng','Phân biệt học có giám sát và không giám sát qua ví dụ có nhãn.'],
  ['Ngày 2 · Hiểu về quá khớp','So sánh ghi nhớ dữ liệu cũ với khả năng dự đoán trên dữ liệu mới.'],
  ['Ngày 3 · Tự kiểm tra','Tự nêu ví dụ, rồi đối chiếu các khái niệm với giáo trình.']
];
let initialized = false;

function typed(text,time,start,end) {
  const characters = Array.from(text);
  const count = Math.floor(characters.length*Math.max(0,Math.min(1,(time-start)/(end-start))));
  return characters.slice(0,count).join('');
}

// Pure timeline samples keep the visual sequence independently verifiable.
function contentFrame(kind,elapsed,settled = false) {
  if (!Object.hasOwn(durations,kind)) return null;
  const time = settled ? settledTimes[kind] : Math.max(0,Number(elapsed) || 0)%durations[kind];
  const progress = settled ? 1 : time/durations[kind];
  if (kind === 'ask') {
    const phase = time < 5900 ? 'question' : time < 8000 ? 'thinking' : time < 11200 ? 'answer' : 'source';
    return {
      phase,progress,
      status:{question:'Nhập câu hỏi mẫu',thinking:'Đang đối chiếu giáo trình',answer:'Tổng hợp câu trả lời',source:'Đối chiếu với nguồn gốc'}[phase],
      question:typed(question,time,1650,3400),answer:typed(answer,time,8000,11200),
      thinking:phase === 'thinking',source:phase === 'source'
    };
  }
  if (kind === 'plan') {
    const day = time < 7900 ? 0 : time < 14800 ? 1 : 2;
    const completed = [5200,12100,19000].filter(at => time >= at).length;
    return {
      phase:completed === 3 ? 'complete' : 'day-'+(day+1),progress,day,completed,dayCompleted:completed > day,
      status:completed === 3 ? 'Hoàn thành lộ trình mẫu' : 'Đang ôn ngày '+(day+1)+' / 3',
      title:lessons[day][0],copy:lessons[day][1],
      days:lessons.map((_,index) => index < completed ? 'done' : index === day ? 'active' : 'pending')
    };
  }
  if (kind === 'concept') {
    const phase = time < 2300 ? 'read' : time < 4300 ? 'selecting' : time < 6100 ? 'selected' : time < 6400 ? 'pressing' : time < 15100 ? 'explanation' : time < 16200 ? 'closing' : 'reset';
    const selection = time < 2300 || time >= 16200 ? 0 : time < 4300 ? (time-2300)/2000 : time >= 15100 ? (16200-time)/1100 : 1;
    return {
      phase,progress,selection,
      action:phase === 'selected' || phase === 'pressing',
      explanation:phase === 'explanation',
      pressing:phase === 'pressing',
      cursor:phase === 'selected' ? Math.min(1,(time-4300)/1200) : phase === 'pressing' ? 1 : 0,
      status:{read:'Đọc đoạn giáo trình',selecting:'Bôi đen thuật ngữ cần hiểu',selected:'Nút giải thích xuất hiện dưới thuật ngữ',pressing:'Nhấn “Giải thích khái niệm”',explanation:'Hiểu khái niệm trong ngữ cảnh',closing:'Trở lại mạch đọc',reset:'Tiếp tục đọc tài liệu'}[phase]
    };
  }
  const phase = time < 3700 ? 'question' : time < 6500 ? 'wrong' : time < 8400 ? 'hint' : time < 12000 ? 'saved' : time < 15800 ? 'retry' : 'correct';
  const correct = phase === 'correct', wrong = phase === 'wrong' || phase === 'hint';
  return {
    phase,progress,tab:time < 8400 ? 'questions' : 'wrong',view:phase === 'saved' ? 'saved' : 'question',
    wrongCount:time < 3700 || correct ? 0 : 1,
    status:{question:'Chọn đáp án cho câu hỏi',wrong:'Chưa đúng · Đã lưu câu sai',hint:'Mở tab Luyện đáp án sai',saved:'1 câu đã sai cần luyện lại',retry:'Chọn lại đáp án cho câu đã sai',correct:'Đã luyện đúng · Không còn câu sai'}[phase],
    options:[wrong ? 'wrong' : 'neutral',correct ? 'correct' : 'neutral','neutral'],
    explanation:correct ? 'Nhãn cung cấp kết quả mẫu để mô hình học cách dự đoán.' : wrong ? 'Gợi ý: các ví dụ học cần kèm kết quả mẫu.' : phase === 'retry' ? 'Thử lại: tìm dữ liệu có kèm nhãn kết quả.' : 'Học có giám sát sử dụng loại dữ liệu nào?',
    score:correct ? 'Đã luyện đúng' : wrong ? 'Đã lưu 1 câu vào tab câu sai' : phase === 'retry' ? 'Lượt luyện lại' : 'Câu hỏi 1/1'
  };
}

// Each step is move-start, arrival, target, press-start and release.
// Arrival and pressing are separate so the pointer can pause before clicking.
const choreography = {
  ask:[[0,1000,'question',1400,1650],[4100,5200,'send',5600,5900],[12400,13500,'source',13900,14200]],
  plan:[[0,0,'day-0',800,1100],[3300,4500,'complete',4900,5200],[6000,7200,'day-1',7600,7900],[10200,11400,'complete',11800,12100],[12900,14100,'day-2',14500,14800],[17100,18300,'complete',18700,19000]],
  quiz:[[0,0,'tab-questions',800,1100],[1800,3000,'option-0',3400,3700],[6500,7700,'tab-wrong',8100,8400],[10100,11300,'retry',11700,12000],[13900,15100,'option-1',15500,15800]],
  concept:[[0,1500,'term-start',0,0],[2300,4300,'term-end',2300,4300],[4300,5500,'action',6100,6400],[13200,14400,'close',14800,15100]]
};
export function featureAutoplayFrame(kind,elapsed,settled = false) {
  const frame = contentFrame(kind,elapsed,settled);
  if (!frame) return null;
  const time = settled ? settledTimes[kind] : Math.max(0,Number(elapsed) || 0)%durations[kind];
  const steps = choreography[kind];
  let index = 0;
  steps.forEach((step,i) => { if (time >= step[0]) index = i; });
  const [start,end,to,pressStart,pressEnd] = steps[index];
  frame.pointer = {
    segment:index,
    from:index ? steps[index-1][2] : kind === 'plan' ? 'day-0' : kind === 'quiz' ? 'tab-questions' : 'rest',to,
    progress:end === start ? 1 : Math.max(0,Math.min(1,(time-start)/(end-start))),
    pressing:time >= pressStart && time < pressEnd,
    visible:!settled && (kind !== 'concept' || time < 6400 || (time >= 13200 && time < 15100)) && (kind !== 'plan' || time < 20000) && (kind !== 'quiz' || time < 17000) && (kind !== 'ask' || time < 15000)
  };
  return frame;
}

function setText(node,text) {
  if (node.textContent !== text) node.textContent = text;
}
function setState(node,value) {
  if (node.dataset.state !== value) node.dataset.state = value;
}
function positionConcept(record) {
  const {stage,term,action} = record.nodes;
  if (!stage || typeof stage.getBoundingClientRect !== 'function') return;
  const bounds = stage.getBoundingClientRect();
  const word = term.getBoundingClientRect();
  const control = action.getBoundingClientRect();
  const width = stage.clientWidth || bounds.width;
  if (width <= 0 || word.width <= 0 || control.width <= 0) return;
  const top = word.bottom-bounds.top+7;
  const desiredLeft = word.left-bounds.left+(word.width-control.width)/2;
  const left = Math.max(8,Math.min(Math.max(8,width-control.width-8),desiredLeft));
  const geometry = [left,top,control.width,control.height].map(value => Math.round(value*100)/100).join(',');
  if (record.geometry === geometry) return;
  record.geometry = geometry;
  action.style.left = left+'px';
  action.style.top = top+'px';
}
function cachePointer(record) {
  if (!record.nodes.pointer) return;
  const {nodes,kind,simulation} = record;
  const surface = kind === 'concept' ? nodes.stage : simulation;
  if (typeof surface.getBoundingClientRect !== 'function') return;
  const bounds = surface.getBoundingClientRect();
  const points = record.points || {};
  points.rest = {x:Math.max(8,bounds.width-26),y:Math.max(8,bounds.height-28)};
  const targets = kind === 'ask' ? {question:nodes.question,send:nodes.send || nodes.question,source:nodes.source} : kind === 'plan' ? {'day-0':nodes.days[0],'day-1':nodes.days[1],'day-2':nodes.days[2],complete:nodes.complete} : kind === 'quiz' ? {'tab-questions':nodes.tabs?.[0],'tab-wrong':nodes.tabs?.[1],retry:nodes.retry,'option-0':nodes.options[0],'option-1':nodes.options[1]} : {'term-start':nodes.term,'term-end':nodes.term,action:nodes.action,close:nodes.close};
  Object.entries(targets).forEach(([name,node]) => {
    delete points[name];
    if (!node || typeof node.getBoundingClientRect !== 'function') return;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    points[name] = {
      x:Math.max(12,Math.min(bounds.width-12,rect.left-bounds.left+(name === 'term-start' ? 2 : name === 'term-end' ? rect.width-2 : rect.width/2))),
      y:Math.max(12,Math.min(bounds.height-12,rect.top-bounds.top+rect.height/2))
    };
  });
  record.points = points;
}
function renderPointer(record,frame,phaseChanged) {
  const pointer = record.nodes.pointer;
  if (!pointer) return;
  if (phaseChanged || record.pointerTarget !== frame.pointer.to) cachePointer(record);
  record.pointerTarget = frame.pointer.to;
  const {from,to,progress,pressing,visible,segment} = frame.pointer;
  if (record.pointerSegment !== segment) {
    record.pointerStart = segment > 0 && record.pointerPosition ? record.pointerPosition : record.points?.[from];
    record.pointerSegment = segment;
  }
  const start = record.pointerStart || record.points?.[from];
  const end = record.points?.[to];
  pointer.hidden = !visible || !start || !end;
  record.pointerVisible = !pointer.hidden;
  pointer.dataset.pressing = String(visible && pressing);
  if (pointer.hidden) return;
  const amount = to === 'term-end' ? progress : progress*progress*(3-2*progress);
  record.pointerPosition = {x:start.x+(end.x-start.x)*amount,y:start.y+(end.y-start.y)*amount};
  pointer.style.left = record.pointerPosition.x.toFixed(2)+'px';
  pointer.style.top = record.pointerPosition.y.toFixed(2)+'px';
}
function render(record,frame) {
  const {simulation,nodes,kind} = record;
  const previousPhase = simulation.dataset.phase;
  if (simulation.dataset.phase !== frame.phase) simulation.dataset.phase = frame.phase;
  simulation.style.setProperty('--auto-progress',frame.progress.toFixed(3));
  setText(nodes.status,frame.status);
  if (kind === 'ask') {
    setText(nodes.question,frame.question);
    setText(nodes.answer,frame.answer);
    nodes.thinking.hidden = !frame.thinking;
    nodes.source.hidden = !frame.source;
  } else if (kind === 'plan') {
    nodes.days.forEach((node,index) => setState(node,frame.days[index]));
    setText(nodes.title,frame.title);
    setText(nodes.copy,frame.copy);
    setText(nodes.progress,frame.completed+'/3 ngày');
    if (nodes.complete) {
      setState(nodes.complete,frame.dayCompleted ? 'done' : 'ready');
      nodes.complete.disabled = frame.dayCompleted;
      nodes.complete.dataset.pressing = String(frame.pointer.to === 'complete' && frame.pointer.pressing);
      if (nodes.completeLabel) setText(nodes.completeLabel,frame.dayCompleted ? 'Đã hoàn thành' : 'Hoàn thành');
    }
  } else if (kind === 'concept') {
    simulation.style.setProperty('--selection-progress',frame.selection.toFixed(3));
    simulation.style.setProperty('--pointer-progress',frame.cursor.toFixed(3));
    nodes.action.hidden = !frame.action;
    nodes.panel.hidden = !frame.explanation;
    if (nodes.hint) nodes.hint.hidden = frame.phase !== 'selecting' && frame.phase !== 'selected';
    if (frame.action && previousPhase !== frame.phase) positionConcept(record);
  } else {
    nodes.tabs?.forEach((node,index) => {
      setState(node,frame.tab === (index === 0 ? 'questions' : 'wrong') ? 'active' : 'idle');
      node.dataset.pressing = String(frame.pointer.to === (index === 0 ? 'tab-questions' : 'tab-wrong') && frame.pointer.pressing);
    });
    if (nodes.wrongCount) setText(nodes.wrongCount,String(frame.wrongCount));
    if (nodes.questionPanel) nodes.questionPanel.hidden = frame.view !== 'question';
    if (nodes.wrongList) nodes.wrongList.hidden = frame.view !== 'saved';
    if (nodes.retry) nodes.retry.dataset.pressing = String(frame.pointer.to === 'retry' && frame.pointer.pressing);
    nodes.options.forEach((node,index) => setState(node,frame.options[index]));
    setText(nodes.explanation,frame.explanation);
    setText(nodes.score,frame.score);
  }
  renderPointer(record,frame,previousPhase !== frame.phase);
}

export function initFeatureAutoplay() {
  if (initialized) return;
  initialized = true;
  const html = document.documentElement;
  const selectors = {
    ask:{question:'[data-auto-question]',answer:'[data-auto-answer]',thinking:'[data-auto-thinking]',source:'[data-auto-source]'},
    plan:{title:'[data-auto-day-title]',copy:'[data-auto-day-copy]',progress:'[data-auto-progress]'},
    quiz:{explanation:'[data-auto-explanation]',score:'[data-auto-score]'},
    concept:{stage:'[data-auto-reading-stage]',term:'[data-auto-term]',action:'[data-auto-explain-action]',panel:'[data-auto-explanation-panel]'}
  };
  const records = [];
  document.querySelectorAll('.feature-card .feature-simulation[data-simulation],.reading-feature .reading-demo[data-simulation="concept"]').forEach(simulation => {
    const kind = simulation.dataset.simulation;
    if (!Object.hasOwn(selectors,kind)) return;
    const card = simulation.closest('.feature-card,.reading-feature');
    const nodes = {status:simulation.querySelector('[data-auto-status]')};
    Object.entries(selectors[kind]).forEach(([key,selector]) => { nodes[key] = simulation.querySelector(selector); });
    if (kind === 'plan') nodes.days = [0,1,2].map(index => simulation.querySelector('[data-auto-day="'+index+'"]'));
    if (kind === 'quiz') nodes.options = [0,1,2].map(index => simulation.querySelector('[data-auto-option="'+index+'"]'));
    if (!card || !Object.values(nodes).flat().every(Boolean)) return;
    nodes.pointer = simulation.querySelector('[data-auto-pointer]');
    if (kind === 'ask') nodes.send = simulation.querySelector('[data-auto-send]');
    if (kind === 'plan') {
      nodes.complete = simulation.querySelector('[data-auto-complete]');
      nodes.completeLabel = simulation.querySelector('[data-auto-complete-label]');
    }
    if (kind === 'quiz') {
      nodes.tabs = ['questions','wrong'].map(name => simulation.querySelector('[data-auto-tab="'+name+'"]')).filter(Boolean);
      nodes.wrongCount = simulation.querySelector('[data-auto-wrong-count]');
      nodes.questionPanel = simulation.querySelector('[data-auto-question-panel]');
      nodes.wrongList = simulation.querySelector('[data-auto-wrong-list]');
      nodes.retry = simulation.querySelector('[data-auto-retry]');
    }
    if (kind === 'concept') {
      nodes.hint = simulation.querySelector('[data-auto-selection-hint]');
      nodes.close = simulation.querySelector('.concept-popup-close');
    }
    const record = {kind,card,simulation,nodes,elapsed:0,lastTime:null,hovered:false,started:false};
    records.push(record);
    render(record,featureAutoplayFrame(kind,0,true));
    if (kind === 'concept') positionConcept(record);
    cachePointer(record);
  });
  if (records.length) {
    const positionAll = () => records.forEach(record => {
      if (record.kind === 'concept') positionConcept(record);
      cachePointer(record);
    });
    window.addEventListener('resize',positionAll,{passive:true});
    if (typeof ResizeObserver === 'function') {
      const resizeObserver = new ResizeObserver(positionAll);
      records.forEach(({kind,nodes,simulation}) => (kind === 'concept' ? [nodes.stage,nodes.term,nodes.action] : [simulation]).forEach(node => resizeObserver.observe(node)));
    }
    document.fonts?.ready.then(positionAll).catch(() => {});
  }
  if (!records.length || typeof MutationObserver !== 'function' || typeof requestAnimationFrame !== 'function') return;

  let pendingFrame = null;
  let wasReduced = false;
  function enabled() {
    return !document.hidden && !['motion-paused','motion-reduced','motion-tab-hidden'].some(name => html.classList.contains(name));
  }
  function visible(record) {
    return enabled() && record.card.classList.contains('motion-active') && (record.kind === 'concept' || record.hovered);
  }
  function tick(timestamp) {
    pendingFrame = null;
    let playing = false;
    records.forEach(record => {
      if (!visible(record)) { record.lastTime = null; if (record.nodes.pointer) record.nodes.pointer.hidden = true; return; }
      playing = true;
      if (record.kind !== 'concept' && !record.started) {
        record.elapsed = 0;
        record.started = true;
      }
      const delta = record.lastTime === null ? 0 : Math.max(0,timestamp-record.lastTime);
      record.elapsed = (record.elapsed+delta*playbackRate)%durations[record.kind];
      record.lastTime = timestamp;
      render(record,featureAutoplayFrame(record.kind,record.elapsed));
    });
    if (playing) pendingFrame = requestAnimationFrame(tick);
  }
  function sync() {
    const reduced = html.classList.contains('motion-reduced');
    if (reduced && !wasReduced) records.forEach(record => {
      record.elapsed = settledTimes[record.kind];
      record.lastTime = null;
      render(record,featureAutoplayFrame(record.kind,0,true));
    });
    wasReduced = reduced;
    records.forEach(record => {
      if (!visible(record)) { record.lastTime = null; if (record.nodes.pointer) record.nodes.pointer.hidden = true; }
    });
    if (records.some(visible)) {
      if (pendingFrame === null) pendingFrame = requestAnimationFrame(tick);
    } else if (pendingFrame !== null) {
      cancelAnimationFrame(pendingFrame);
      pendingFrame = null;
    }
  }
  const observer = new MutationObserver(sync);
  observer.observe(html,{attributes:true,attributeFilter:['class']});
  records.forEach(record => observer.observe(record.card,{attributes:true,attributeFilter:['class']}));
  const canInitiallyHover = typeof window.matchMedia === 'function' && window.matchMedia('(any-hover: hover)').matches;
  records.filter(record => record.kind !== 'concept').forEach(record => {
    function hover(hovered,event) {
      if (event && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      record.hovered = hovered;
      record.lastTime = null;
      record.card.classList.toggle('is-demo-hovered',hovered);
      sync();
    }
    record.card.addEventListener('pointerenter',event => hover(true,event));
    record.card.addEventListener('pointerleave',event => hover(false,event));
    if (canInitiallyHover && typeof record.card.matches === 'function' && record.card.matches(':hover')) hover(true);
  });
  document.addEventListener('visibilitychange',sync);
  sync();
}
