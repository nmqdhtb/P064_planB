import {test} from 'node:test';
import assert from 'node:assert/strict';
import {featureAutoplayFrame as frame} from '../public/landing-autoplay.js';

test('Assistant cursor enters the question, sends it, then opens its source', () => {
  assert.equal(frame('ask',1500).pointer.to,'question');
  assert.equal(frame('ask',1500).pointer.pressing,true);
  assert.equal(frame('ask',1500).question,'');
  assert.notEqual(frame('ask',2600).question,'');
  const sending = frame('ask',5750);
  assert.equal(sending.pointer.from,'question');
  assert.equal(sending.pointer.to,'send');
  assert.equal(sending.pointer.pressing,true);
  assert.equal(sending.thinking,false);
  assert.equal(frame('ask',5900).thinking,true);
  const source = frame('ask',14050);
  assert.equal(source.pointer.to,'source');
  assert.equal(source.pointer.pressing,true);
  assert.equal(source.source,true);
});

test('Plan cursor selects each day and marks it complete before advancing', () => {
  for (const [time,target] of [[950,'day-0'],[5050,'complete'],[7750,'day-1'],[11950,'complete'],[14650,'day-2'],[18850,'complete']]) {
    const sample = frame('plan',time);
    assert.equal(sample.pointer.to,target);
    assert.equal(sample.pointer.pressing,true);
  }
  assert.equal(frame('plan',5050).completed,0);
  assert.equal(frame('plan',5050).dayCompleted,false);
  assert.equal(frame('plan',5200).completed,1);
  assert.equal(frame('plan',5200).dayCompleted,true);
  assert.equal(frame('plan',7750).day,0);
  assert.equal(frame('plan',7900).day,1);
  assert.equal(frame('plan',7900).dayCompleted,false);
  assert.equal(frame('plan',19000).completed,3);
  assert.equal(frame('plan',0).pointer.from,'day-0');
  assert.equal(frame('plan',20000).pointer.visible,false);
});

test('Plan cursor hits stable day and completion button centers, and hides for missing targets', async () => {
  const keys = ['document','window','MutationObserver','requestAnimationFrame','cancelAnimationFrame'];
  const saved = new Map(keys.map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const frames = new Map();
  const events = {};
  let nextId = 0;
  const node = (left=0,top=0,width=100,height=30) => ({
    textContent:'',hidden:false,dataset:{},
    style:{setProperty(name,value) { this[name] = value; }},
    getBoundingClientRect:() => ({left,top,width,height})
  });
  const pointer = node();
  const complete = node(25,270,122,36);
  const label = node();
  const targets = {
    '[data-auto-status]':node(),
    '[data-auto-day-title]':node(),
    '[data-auto-day-copy]':node(),
    '[data-auto-progress]':node(170,275,80,25),
    '[data-auto-day="0"]':node(20,60,70,32),
    '[data-auto-day="1"]':node(100,60,70,32),
    '[data-auto-day="2"]':node(180,60,70,32),
    '[data-auto-complete]':complete,
    '[data-auto-complete-label]':label,
    '[data-auto-pointer]':pointer
  };
  const card = {
    classList:{contains:() => true,toggle() {}},matches:() => false,
    addEventListener(name,callback) { events[name] = callback; }
  };
  const simulation = Object.assign(node(0,0,300,400),{
    dataset:{simulation:'plan',phase:'complete'},
    querySelector:selector => targets[selector] || null,closest:() => card
  });
  const runFrame = time => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(time === 0 ? 0 : (time+.01)/1.15));
  };
  const point = () => [Number.parseFloat(pointer.style.left),Number.parseFloat(pointer.style.top)];
  try {
    Object.assign(globalThis,{
      document:{documentElement:{classList:{contains:() => false}},hidden:false,querySelectorAll:() => [simulation],addEventListener() {}},
      window:{addEventListener() {},matchMedia:() => ({matches:false})},
      MutationObserver:class { observe() {} },
      requestAnimationFrame:callback => { frames.set(++nextId,callback); return nextId; },
      cancelAnimationFrame:id => frames.delete(id)
    });
    const {initFeatureAutoplay} = await import('../public/landing-autoplay.js?plan-targets');
    initFeatureAutoplay();
    events.pointerenter({pointerType:'mouse'});
    runFrame(0);
    assert.deepEqual(point(),[55,76],'the loop starts at Day 1, without crossing from a random corner');
    for (const [time,expected] of [[5050,[86,288]],[7750,[135,76]],[11950,[86,288]],[14650,[215,76]],[18850,[86,288]]]) {
      runFrame(time);
      assert.deepEqual(point(),expected);
      assert.equal(pointer.dataset.pressing,'true');
    }
    runFrame(19000);
    assert.equal(complete.disabled,true);
    assert.equal(complete.dataset.state,'done');
    assert.equal(label.textContent,'Đã hoàn thành');
    runFrame(20000);
    assert.equal(pointer.hidden,true,'hide during the reset gap instead of sweeping back');
    runFrame(22500);
    assert.deepEqual(point(),[55,76]);
    assert.equal(complete.disabled,false);
    assert.equal(label.textContent,'Hoàn thành');
    complete.getBoundingClientRect = () => ({left:0,top:0,width:0,height:0});
    runFrame(27550);
    assert.equal(pointer.hidden,true,'an unavailable button must not redirect the cursor to the progress text');
  } finally {
    for (const [key,descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});

test('Quiz saves a mistake, opens the wrong-answer tab, retries it and clears it after a correct answer', () => {
  const wrong = frame('quiz',3550);
  assert.equal(wrong.pointer.to,'option-0');
  assert.equal(wrong.pointer.pressing,true);
  assert.deepEqual(wrong.options,['neutral','neutral','neutral']);
  assert.equal(frame('quiz',3700).options[0],'wrong');
  assert.equal(frame('quiz',3700).wrongCount,1);
  const switching = frame('quiz',8250);
  assert.equal(switching.pointer.to,'tab-wrong');
  assert.equal(switching.pointer.pressing,true);
  assert.equal(switching.tab,'questions');
  assert.equal(frame('quiz',8400).tab,'wrong');
  assert.equal(frame('quiz',8400).view,'saved');
  const opening = frame('quiz',11850);
  assert.equal(opening.pointer.to,'retry');
  assert.equal(opening.pointer.pressing,true);
  assert.equal(opening.view,'saved');
  assert.equal(frame('quiz',12000).view,'question');
  const retry = frame('quiz',15650);
  assert.equal(retry.pointer.to,'option-1');
  assert.equal(retry.pointer.pressing,true);
  assert.equal(retry.phase,'retry');
  assert.equal(retry.wrongCount,1);
  assert.equal(frame('quiz',15800).options[1],'correct');
  assert.equal(frame('quiz',15800).wrongCount,0);
  assert.equal(frame('quiz',17000).pointer.visible,false);
});

test('Quiz tab panels switch after clicks and the cursor reaches B after the retry button disappears', async () => {
  const saved = new Map(['document','window','MutationObserver','requestAnimationFrame','cancelAnimationFrame'].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const frames = new Map();
  const events = {};
  let nextId = 0;
  const node = (left=0,top=0,width=100,height=30) => ({
    textContent:'',hidden:false,dataset:{},
    style:{setProperty(name,value) { this[name] = value; }},
    getBoundingClientRect:() => ({left,top,width,height})
  });
  const pointer = node();
  const questionPanel = node();
  const wrongList = node();
  const retry = node(30,270,100,34);
  retry.getBoundingClientRect = () => ({left:30,top:270,width:wrongList.hidden ? 0 : 100,height:wrongList.hidden ? 0 : 34});
  const options = [130,170,210].map(top => {
    const option = node(20,top,240,32);
    option.getBoundingClientRect = () => ({left:20,top,width:questionPanel.hidden ? 0 : 240,height:questionPanel.hidden ? 0 : 32});
    return option;
  });
  const tabs = [node(20,30,70,34),node(96,30,150,34)];
  const count = node();
  const targets = {
    '[data-auto-status]':node(),'[data-auto-explanation]':node(),'[data-auto-score]':node(),
    '[data-auto-option="0"]':options[0],'[data-auto-option="1"]':options[1],'[data-auto-option="2"]':options[2],
    '[data-auto-tab="questions"]':tabs[0],'[data-auto-tab="wrong"]':tabs[1],
    '[data-auto-wrong-count]':count,'[data-auto-question-panel]':questionPanel,
    '[data-auto-wrong-list]':wrongList,'[data-auto-retry]':retry,'[data-auto-pointer]':pointer
  };
  const card = {classList:{contains:() => true,toggle() {}},matches:() => false,addEventListener(name,callback) { events[name] = callback; }};
  const simulation = Object.assign(node(0,0,300,400),{dataset:{simulation:'quiz',phase:'correct'},querySelector:selector => targets[selector] || null,closest:() => card});
  const runFrame = time => {
    const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(time === 0 ? 0 : (time+.01)/1.15));
  };
  const point = () => [Number.parseFloat(pointer.style.left),Number.parseFloat(pointer.style.top)];
  try {
    Object.assign(globalThis,{
      document:{documentElement:{classList:{contains:() => false}},hidden:false,querySelectorAll:() => [simulation],addEventListener() {}},
      window:{addEventListener() {},matchMedia:() => ({matches:false})},MutationObserver:class { observe() {} },
      requestAnimationFrame:callback => { frames.set(++nextId,callback); return nextId; },cancelAnimationFrame:id => frames.delete(id)
    });
    const {initFeatureAutoplay} = await import('../public/landing-autoplay.js?quiz-panels');
    initFeatureAutoplay(); events.pointerenter({pointerType:'mouse'}); runFrame(0);
    assert.deepEqual(point(),[55,47]);
    runFrame(3550); assert.deepEqual(point(),[140,146]);
    runFrame(3700); assert.equal(count.textContent,'1');
    runFrame(8250);
    assert.deepEqual(point(),[171,47]);
    assert.equal(tabs[0].dataset.state,'active');
    assert.equal(wrongList.hidden,true);
    runFrame(8400);
    assert.equal(tabs[1].dataset.state,'active');
    assert.equal(questionPanel.hidden,true);
    assert.equal(wrongList.hidden,false);
    runFrame(11850); assert.deepEqual(point(),[80,287]);
    runFrame(12000);
    assert.equal(wrongList.hidden,true);
    assert.equal(questionPanel.hidden,false);
    assert.equal(pointer.hidden,true);
    runFrame(13900);
    assert.equal(pointer.hidden,false);
    assert.deepEqual(point(),[80,287],'resume from the last click instead of an unrelated corner');
    runFrame(15650); assert.deepEqual(point(),[140,186]);
    runFrame(15800);
    assert.equal(count.textContent,'0');
    assert.equal(options[1].dataset.state,'correct');
  } finally {
    for (const [key,descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor); else delete globalThis[key];
    }
  }
});

test('Concept cursor drags the selected term, presses its action and closes its popup', () => {
  const dragging = frame('concept',3300);
  assert.equal(dragging.pointer.from,'term-start');
  assert.equal(dragging.pointer.to,'term-end');
  assert.equal(dragging.pointer.progress,dragging.selection);
  assert.equal(dragging.pointer.pressing,true);
  assert.equal(frame('concept',5000).pointer.to,'action');
  const pressing = frame('concept',6250);
  assert.equal(pressing.pointer.pressing,true);
  assert.equal(pressing.explanation,false);
  assert.equal(frame('concept',6400).explanation,true);
  assert.equal(frame('concept',6400).pointer.visible,false);
  const closing = frame('concept',14950);
  assert.equal(closing.pointer.to,'close');
  assert.equal(closing.pointer.pressing,true);
  assert.equal(closing.explanation,true);
  assert.equal(frame('concept',15100).explanation,false);
});

test('Settled reduced-motion examples hide all cursors and loop boundaries restart motion', () => {
  for (const [kind,duration] of [['ask',19000],['plan',22500],['quiz',22000],['concept',18500]]) {
    assert.equal(frame(kind,0,true).pointer.visible,false);
    assert.deepEqual(frame(kind,duration),frame(kind,0));
    for (let time=0;time<duration;time+=137) {
      const pointer = frame(kind,time).pointer;
      assert(pointer.progress >= 0 && pointer.progress <= 1);
    }
  }
});

test('Pointers travel slowly, dwell before pressing and hold their result before moving again', () => {
  for (const [kind,start,arrival,dwell,press,result,hold,target] of [
    ['ask',4100,5200,5450,5750,5900,6500,'send'],
    ['plan',3300,4500,4700,5050,5200,5900,'complete'],
    ['quiz',6500,7700,7950,8250,8400,9200,'tab-wrong'],
    ['concept',4300,5500,5900,6250,6400,7000,'action']
  ]) {
    assert(arrival-start >= 1000,'travel should take at least one second');
    const middle = frame(kind,(start+arrival)/2).pointer;
    assert.equal(middle.to,target);
    assert.equal(middle.progress,.5);
    assert.equal(middle.pressing,false);
    const hovering = frame(kind,dwell).pointer;
    assert.equal(hovering.progress,1);
    assert.equal(hovering.pressing,false,'pause at the target before clicking');
    assert.equal(frame(kind,press).pointer.pressing,true);
    assert.equal(frame(kind,result).pointer.pressing,false);
    assert.equal(frame(kind,hold).pointer.to,target,'stay at the same target after the result');
  }
});

test('Hover playback pauses and resumes without a time jump or per-frame geometry reads', async () => {
  const saved = new Map(['document','window','MutationObserver','requestAnimationFrame','cancelAnimationFrame'].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const frames = new Map();
  const observers = [];
  let nextId = 0;
  let geometryReads = 0;
  const classes = (...initial) => {
    const values = new Set(initial);
    return {
      contains:value => values.has(value),
      toggle(value,on) { if (on) values.add(value); else values.delete(value); }
    };
  };
  const node = (x=0,y=0,width=100,height=30) => ({
    textContent:'',hidden:false,dataset:{},
    style:{setProperty(name,value) { this[name] = value; }},
    getBoundingClientRect() { geometryReads++; return {left:x,top:y,width,height}; }
  });
  const pointer = node();
  const targets = {
    '[data-auto-status]':node(),
    '[data-auto-question]':node(30,50,180,50),
    '[data-auto-answer]':node(),
    '[data-auto-thinking]':node(),
    '[data-auto-source]':node(20,200,220,45),
    '[data-auto-send]':node(235,70,30,30),
    '[data-auto-pointer]':pointer
  };
  const events = {};
  const card = {
    classList:classes('motion-active'),matches:() => false,
    addEventListener(name,callback) { events[name] = callback; }
  };
  const simulation = Object.assign(node(0,0,300,400),{
    dataset:{simulation:'ask',phase:'source'},
    querySelector:selector => targets[selector] || null,
    closest:() => card
  });
  const html = {classList:classes('motion-ready')};
  const document = {documentElement:html,hidden:false,querySelectorAll:() => [simulation],addEventListener() {}};
  const window = {addEventListener() {},matchMedia:() => ({matches:false})};
  const runFrame = time => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(time === 0 ? 0 : (time+.01)/1.15));
  };
  try {
    Object.assign(globalThis,{
      document,window,
      MutationObserver:class { constructor(callback) { observers.push(callback); } observe() {} },
      requestAnimationFrame:callback => { frames.set(++nextId,callback); return nextId; },
      cancelAnimationFrame:id => frames.delete(id)
    });
    const {initFeatureAutoplay} = await import('../public/landing-autoplay.js?hover-lifecycle');
    initFeatureAutoplay();
    assert.equal(frames.size,0,'idle cards must not schedule frames');
    assert.equal(pointer.hidden,true);
    events.pointerenter({pointerType:'mouse'});
    runFrame(0);
    const firstLeft = pointer.style.left;
    const baselineReads = geometryReads;
    runFrame(150);
    assert.notEqual(pointer.style.left,firstLeft,'cursor must move toward its target');
    assert.equal(geometryReads,baselineReads,'a steady phase must reuse measured geometry');
    assert.equal(pointer.hidden,false);
    events.pointerleave({pointerType:'mouse'});
    const pausedProgress = simulation.style['--auto-progress'];
    assert.equal(frames.size,0);
    assert.equal(pointer.hidden,true);
    events.pointerenter({pointerType:'touch'});
    assert.equal(frames.size,0,'touch must not trigger hover playback');
    events.pointerenter({pointerType:'mouse'});
    runFrame(10000);
    assert.equal(simulation.style['--auto-progress'],pausedProgress,'time spent away must not advance the preview');
    html.classList.toggle('motion-reduced',true);
    observers[0]();
    assert.equal(frames.size,0);
    assert.equal(pointer.hidden,true);
    assert.equal(targets['[data-auto-answer]'].textContent.includes('gắn nhãn'),true);
  } finally {
    for (const [key,descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
