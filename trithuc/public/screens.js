import {icon} from './icons.js';
import {mountSavedQuestions} from './saved-questions.js';
import {hintControl,mountAnswerCards} from './answer-cards.js';
import {mountConceptExplainer} from './concept-explainer.js';
import {mountRevisionMaterials} from './revision-materials.js';

let app;
let active;
let activeUpdate;
const quizReturns = new Map();
const studyReturns = new Map();

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const glyphNames={papers:'file',person:'user',stack:'layers',close:'x',conversation:'message',filter:'settings'};
const extraGlyphs={
  edit:'<path d="m5 15 10-10 4 4L9 19l-5 1z"/><path d="m13 7 4 4"/>',
  link:'<path d="m9.5 15 5-6m-2-2 1.5-1.6a4 4 0 0 1 6 5.3L17.5 13M6.5 11 4 13.5a4 4 0 0 0 5.7 5.7l1.8-1.9"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  refresh:'<path d="M4 11a8 8 0 1 1 2 6M4 4v7h7"/>',
};
function sym(name,size=19) {
  return extraGlyphs[name]
    ? '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+extraGlyphs[name]+'</svg>'
    : icon(glyphNames[name] || name,size);
}
const titles = { academic: 'Trợ lý học thuật', learning: 'Lộ trình ôn tập', hub: 'Trung tâm tri thức', auto: 'Trợ lý học thuật' };
const roleLabel = role => role === 'teacher' ? 'Giảng viên' : 'Sinh viên';
const prettyDate = date => {
  if (!date || Number.isNaN(new Date(date).getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {day:'numeric',month:'numeric',year:'numeric'}).format(new Date(date));
};
const option = (value, label, selected) => '<option value="' + esc(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>';
const button = (action, label, iconName, primary = false) => '<button type="button" class="sx-btn' + (primary ? ' sx-primary' : '') + '" data-sx="' + action + '">' + (iconName ? sym(iconName,17) : '') + esc(label) + '</button>';
function heading(title, subtitle = '', action = '') {
  return '<header class="sx-heading"><div><h1>' + esc(title) + '</h1>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' + action + '</header>';
}
function empty(iconName,title,description,action = '') {
  return '<div class="sx-empty"><span class="sx-empty-symbol">' + sym(iconName,29) + '</span><h2>' + esc(title) + '</h2><p>' + esc(description) + '</p>' + action + '</div>';
}
function errorText(err) { return err?.message || 'Đã có lỗi khi tải dữ liệu. Vui lòng thử lại.'; }
function errorBox(err) { return '<div class="sx-error" role="alert">' + esc(errorText(err)) + '</div>'; }
const actionOf = (target, selector = '[data-sx]') => target instanceof Element ? target.closest(selector) : null;
const api = (path, options) => app.api(path, options);
const post = (path,body) => api(path, {method:'POST',body});
const go = (route, params = {}) => app.navigate(route, params);
function reviewAddress(params = {}, tab) {
  const query = new URLSearchParams(params);
  query.delete('tab');
  if (tab) query.set('tab',tab);
  return '#review'+(query.size ? '?'+query : '');
}
function courseOptions(courses, selected = '', prompt = 'Tất cả môn học') {
  return (prompt ? option('',prompt,selected) : '') + courses.map(course => option(course.id,course.name,selected)).join('');
}
async function currentState() {
  const session = await api('/session');
  return { ...session, courses: session.courses || [] };
}
export function configureScreens(context) { app = context; }
export function updateScreen(root,route,params = {}) {
  if (!activeUpdate || activeUpdate.root!==root || activeUpdate.route!==route || activeUpdate.signal.aborted || !root.contains(activeUpdate.view)) return false;
  return activeUpdate.update(params)===true;
}
export async function renderScreen(root,route,params = {}) {
  active?.abort();
  activeUpdate = null;
  const events = new AbortController();
  active = events;
  const view = document.createElement('div');
  view.className = 'sx-view sx-' + route;
  root.replaceChildren(view);
  const bind = (element,event,handler) => element.addEventListener(event,handler,{signal:events.signal});
  const setRouteUpdater = update => {
    if (!events.signal.aborted && root.contains(view)) activeUpdate = {root,view,route,signal:events.signal,update};
  };
  const show = {library,review,academic:chat,learning,document:reader,account,management,history};
  if (!show[route]) return false;
  view.innerHTML = '<p class="sx-loading" role="status">Đang tải…</p>';
  try {
    await show[route]({view,bind,route,params,signal:events.signal,setRouteUpdater});
  } catch (err) {
    if (!events.signal.aborted) {
      view.innerHTML = errorBox(err) + button('retry','Thử lại','refresh');
      bind(view.querySelector('button'),'click',() => renderScreen(root,route,params));
    }
  }
  return true;
}

async function library({view,bind,params,signal}) {
  const [{documents:all},{courses}] = await Promise.all([api('/documents'),currentState()]);
  const distinct = key => [...new Set(all.map(doc => doc[key]).filter(Boolean))];
  const subjects = distinct('subject');
  const types = distinct('type');
  view.innerHTML = heading('Trung tâm tri thức','Tra cứu giáo trình, bài giảng và tài liệu tham khảo đã được phê duyệt.')
    + '<form class="sx-library-filters" role="search"><label class="sx-search">'+sym('search')+'<input name="query" aria-label="Tìm tài liệu" placeholder="Tìm theo tên tài liệu, khái niệm, từ khóa…" autocomplete="off" value="'+esc(params.query || params.q)+'"></label><div class="sx-filter-row">'+sym('filter')
    + '<label><span class="sx-sr">Lĩnh vực</span><select name="subject">'+option('','Tất cả lĩnh vực',params.subject)+subjects.map(x=>option(x,x,params.subject)).join('')+'</select></label>'
    + '<label><span class="sx-sr">Loại tài liệu</span><select name="type">'+option('','Mọi loại tài liệu',params.type)+types.map(x=>option(x,x,params.type)).join('')+'</select></label>'
    + '<label><span class="sx-sr">Môn học</span><select name="courseId">'+courseOptions(courses.filter(course=>all.some(doc=>doc.courseId===course.id)),params.courseId)+'</select></label><button type="button" class="sx-btn sx-saved-filter" aria-pressed="false" data-saved-filter>'+sym('bookmark',17)+'<span>Đã lưu</span></button><button class="sx-text-btn" type="reset">Xóa bộ lọc</button></div></form><div class="sx-results" aria-live="polite"></div>';
  const form = view.querySelector('form');
  const results = view.querySelector('.sx-results');
  const savedButton = form.querySelector('[data-saved-filter]');
  let savedOnly = params.saved==='1';
  let generation = 0;
  let timer;
  async function update() {
    const id = ++generation;
    const filters = new URLSearchParams();
    for (const [key,value] of new FormData(form)) {
      if (String(value).trim()) filters.set(key === 'query' ? 'q' : key,String(value).trim());
    }
    try {
      const [{documents:matched},{ids}] = await Promise.all([filters.size ? api('/documents?'+filters) : Promise.resolve({documents:all}),api('/favorites')]);
      const docs = savedOnly ? matched.filter(doc=>ids.includes(doc.id)) : matched;
      if (id !== generation || signal.aborted) return;
      savedButton.setAttribute('aria-pressed',String(savedOnly));
      savedButton.querySelector('span').textContent='Đã lưu ('+ids.length+')';
      const address = new URLSearchParams(filters); if(savedOnly)address.set('saved','1');
      window.history.replaceState(window.history.state,'','#library'+(address.size?'?'+address:''));
      results.innerHTML = '<div class="sx-result-count">'+docs.length+' tài liệu</div>'
        + (docs.length ? '<div class="screen-doc-grid">'+docs.map(doc=>app.documentCard(doc)).join('')+'</div>' : empty('search',savedOnly?'Không có tài liệu đã lưu phù hợp':'Chưa tìm thấy tài liệu',savedOnly?'Bấm biểu tượng lưu trên tài liệu hoặc thay đổi bộ lọc.':'Thử thay đổi từ khóa hoặc xóa bớt bộ lọc.',button('clear','Xóa bộ lọc')));
    } catch (err) { if (id === generation && !signal.aborted) results.innerHTML = errorBox(err); }
  }
  bind(savedButton,'click',()=>{savedOnly=!savedOnly;savedButton.setAttribute('aria-pressed',String(savedOnly));update();});
  document.addEventListener('favorites-changed',()=>update(),{signal});
  function clearFilters() {
    savedOnly=false;
    for (const name of ['query','subject','type','courseId']) form.elements[name].value = '';
    clearTimeout(timer);
    update();
  }
  bind(form,'input',event=>{ if(event.target.name==='query'){ ++generation; clearTimeout(timer); timer=setTimeout(update,170); } });
  bind(form,'change',event=>{ if(event.target.tagName==='SELECT') update(); });
  bind(form,'submit',event=>{ event.preventDefault(); clearTimeout(timer); update(); });
  bind(form,'reset',event=>{ event.preventDefault(); clearFilters(); });
  bind(results,'click',event=>{ if(actionOf(event.target)?.dataset.sx==='clear') clearFilters(); });
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  await update();
}

async function learning({view,bind,params,signal,setRouteUpdater}) {
  const [session,{documents}] = await Promise.all([currentState(),api('/documents')]);
  if (signal.aborted) return;
  const courses = session.courses.filter(course => session.user.role === 'teacher' || session.user.courseIds.includes(course.id));
  const userKey = session.user.id+':'+session.user.role;
  const remembered = studyReturns.get(params.studyReturnId);
  const previous = remembered?.userKey===userKey ? remembered : null;
  const initialCourse = previous?.courseId ?? params.courseId;
  const selectedCourse = courses.some(course => course.id === initialCourse) ? initialCourse : '';
  view.classList.add('sx-learning-theme');
  view.innerHTML = '<form class="sx-panel sx-revision-setup"><div class="sx-revision-intro"><span class="sx-quiz-eyebrow">LỘ TRÌNH ÔN TẬP · BẢN MẪU</span><h2>Bạn muốn ôn trong bao lâu?</h2><p>Chọn môn, tài liệu và số ngày để xem lộ trình minh họa với kiến thức trọng tâm và hoạt động tự luyện mỗi ngày.</p></div>'
    + '<label class="sx-field">Môn học<select name="courseId" required>'+courseOptions(courses,selectedCourse,'Chọn môn học')+'</select></label>'
    + '<fieldset class="sx-quiz-documents"><legend>Chọn tài liệu</legend><div class="sx-quiz-doc-tools"><button type="button" data-study-all>Chọn tất cả</button><button type="button" data-study-none>Bỏ chọn</button></div><div class="sx-quiz-doc-list"></div><p class="sx-revision-selection" aria-live="polite"></p></fieldset>'
    + '<fieldset class="sx-revision-duration"><legend>Số ngày ôn</legend><div class="sx-day-options">'+[1,3,7,14,'custom'].map(value => '<label><input type="radio" name="duration" value="'+value+'"'+(value===7?' checked':'')+'><span>'+(value==='custom'?'Số khác':value+' ngày')+'</span></label>').join('')+'</div><label class="sx-field sx-custom-days" hidden>Số ngày muốn ôn<input type="number" name="customDays" min="1" max="90" step="1" inputmode="numeric" placeholder="Nhập từ 1 đến 90" disabled required><small>Từ 1 đến 90 ngày.</small></label></fieldset>'
    + '<p class="sx-concept-hint">'+sym('sparkles',17)+'<span>Bạn vẫn có thể mở tài liệu và bôi đen khái niệm để được giải thích trước khi lên lộ trình.</span></p><div class="sx-revision-error" role="alert"></div><div class="sx-revision-submit"><button type="submit" class="sx-btn sx-primary" disabled>'+sym('sparkles',18)+'Tạo lộ trình ôn</button><p class="sx-revision-status" role="status" aria-live="polite">Bộ tài liệu mới sẽ được lưu trong Tài liệu ôn bên dưới.</p></div></form><section class="sx-revision-materials"></section>';
  const setup = view.querySelector('.sx-revision-setup');
  setup.hidden = Boolean(params.materialId);
  const select = setup.elements.courseId;
  const list = setup.querySelector('.sx-quiz-doc-list');
  const createButton = setup.querySelector('[type="submit"]');
  const errors = setup.querySelector('.sx-revision-error');
  const status = setup.querySelector('.sx-revision-status');
  const selectedIds = () => [...list.querySelectorAll('input:checked')].map(input => input.value);
  let studyReturnId = previous ? params.studyReturnId : null;
  function rememberSetup() {
    studyReturnId ||= crypto.randomUUID();
    studyReturns.delete(studyReturnId);
    studyReturns.set(studyReturnId,{userKey,courseId:select.value,documentIds:selectedIds(),duration:setup.elements.duration.value,customDays:setup.elements.customDays.value});
    if (studyReturns.size>20) studyReturns.delete(studyReturns.keys().next().value);
    return {courseId:select.value,studyReturnId};
  }
  let busy = false, ready = false;
  bind(setup,'submit',event => event.preventDefault());
  if (previous) {
    setup.elements.duration.value = previous.duration;
    setup.elements.customDays.value = previous.customDays;
  }
  function renderDocuments(ids = null) {
    const courseId = select.value;
    const available = documents.filter(doc => doc.courseId === courseId);
    list.innerHTML = available.length ? available.map(doc => '<div class="sx-quiz-doc-row"><label class="sx-quiz-doc-choice"><input type="checkbox" name="documentIds" value="'+esc(doc.id)+'"'+(!ids || ids.includes(doc.id)?' checked':'')+'><span><strong>'+esc(doc.title)+'</strong><small>'+esc(doc.type)+' · '+Number(doc.sectionCount || 0)+' mục</small></span></label><a class="sx-quiz-read" data-study-read href="#document?'+esc(new URLSearchParams({id:doc.id,from:'learning',courseId}))+'" aria-label="Đọc tài liệu '+esc(doc.title)+'">'+sym('book',16)+'Đọc tài liệu</a></div>').join('') : '<p>'+(courseId?'Môn học này chưa có tài liệu được phê duyệt.':'Chọn môn học để xem tài liệu.')+'</p>';
  }
  function updateSetup() {
    const custom = setup.elements.duration.value==='custom';
    setup.querySelector('.sx-custom-days').hidden = !custom;
    setup.querySelectorAll('input,select,button').forEach(control => { control.disabled=busy; });
    setup.elements.customDays.disabled = busy || !custom;
    const dayCount = Number(custom ? setup.elements.customDays.value : setup.elements.duration.value);
    const count = selectedIds().length;
    createButton.disabled = !ready || busy || !select.value || !count || count>24 || !Number.isInteger(dayCount) || dayCount<1 || dayCount>90;
    setup.querySelector('.sx-revision-selection').textContent = select.value ? 'Đã chọn '+count+'/'+documents.filter(doc => doc.courseId===select.value).length+' tài liệu.'+(count>24?' Mỗi lộ trình dùng tối đa 24 tài liệu.':'') : '';
    setup.setAttribute('aria-busy',String(busy));
  }
  bind(select,'change',() => {
    renderDocuments(); updateSetup();
    const query = new URLSearchParams(location.hash.split('?')[1]);
    query.delete('studyReturnId');
    if (select.value) query.set('courseId',select.value); else query.delete('courseId');
    window.history.replaceState(window.history.state,'','#learning'+(query.size?'?'+query:''));
  });
  bind(setup,'change',updateSetup);
  bind(setup.elements.customDays,'input',updateSetup);
  bind(setup,'click',event => {
    const all = actionOf(event.target,'[data-study-all]');
    if (!all && !actionOf(event.target,'[data-study-none]')) return;
    list.querySelectorAll('input').forEach(input => { input.checked=Boolean(all); });
    updateSetup();
  });
  bind(view,'click',event => {
    const link = actionOf(event.target,'a[href^="#document?"]');
    if (!link || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const query = new URLSearchParams(location.hash.split('?')[1]);
    const materialId = query.get('materialId');
    const day = query.get('day');
    const back = {...rememberSetup(),...(materialId?{courseId:query.get('courseId') || select.value,materialId}:{}),...(materialId && day?{day}:{})};
    window.history.replaceState(window.history.state,'','#learning?'+new URLSearchParams(back));
    const address = new URLSearchParams(link.hash.split('?')[1]);
    go('document',{...Object.fromEntries(address),...back});
  });
  renderDocuments(previous?.documentIds);
  updateSetup();
  const materials = await mountRevisionMaterials(view.querySelector('.sx-revision-materials'),{
    api,signal,materialId:params.materialId,day:params.day,
    onReadingChange:reading=>{
      setup.hidden=reading;
      view.parentElement?.style.removeProperty('min-height');
    },
    onDayChange:(material,day)=>{
      const query = new URLSearchParams(location.hash.split('?')[1]);
      if (query.get('materialId')===material.id && Number(query.get('day'))===day) return;
      const saved = rememberSetup();
      query.set('studyReturnId',saved.studyReturnId);
      window.history.replaceState(window.history.state,'','#learning?'+query);
      go('learning',{...saved,courseId:material.courseId || saved.courseId,materialId:material.id,day});
    }
  });
  if (signal.aborted) return;
  setRouteUpdater(next => {
    if (!materials.showDay(next.materialId,next.day)) return false;
    params = next;
    return true;
  });
  ready = true; updateSetup();
  bind(setup,'submit',async event => {
    event.preventDefault();
    if (busy || !setup.reportValidity()) return;
    errors.innerHTML = '';
    busy=true; updateSetup();
    createButton.innerHTML = sym('sparkles',18)+'Đang tạo lộ trình…';
    status.textContent = 'Đang chuẩn bị lộ trình mẫu và tài liệu ôn theo ngày…';
    try {
      const {material} = await post('/revision-materials',{courseId:select.value,documentIds:selectedIds(),dayCount:Number(setup.elements.duration.value==='custom' ? setup.elements.customDays.value : setup.elements.duration.value)});
      if (signal.aborted) return;
      await materials.add(material);
      status.textContent = 'Đã lưu bộ tài liệu ôn '+material.dayCount+' ngày bên dưới.';
      app.toast('Đã tạo và lưu tài liệu ôn.');
    } catch (err) {
      if (!signal.aborted) { errors.innerHTML=errorBox(err); status.textContent='Chưa tạo được tài liệu ôn. Các lựa chọn của bạn vẫn được giữ lại.'; }
    } finally {
      if (!signal.aborted) { busy=false; createButton.innerHTML=sym('sparkles',18)+'Tạo lộ trình ôn'; updateSetup(); }
    }
  });
}

async function review(context) {
  const {view,params,signal} = context;
  const wrong = params.tab === 'wrong';
  view.classList.add('sx-learning-theme');
  view.innerHTML = heading('Luyện tập','Tạo bài trắc nghiệm từ tài liệu hoặc luyện lại các câu trả lời sai.')
    + '<nav class="sx-review-tabs" aria-label="Nội dung luyện tập"><a data-review-practice href="'+esc(reviewAddress(params))+'"'+(!wrong ? ' aria-current="page"' : '')+'>'+sym('learning',18)+'Tạo trắc nghiệm</a><a data-review-wrong href="'+esc(reviewAddress(params,'wrong'))+'"'+(wrong ? ' aria-current="page"' : '')+'>'+sym('refresh',18)+'Câu trả lời sai</a></nav><section class="sx-review-content"></section>';
  const panel = view.querySelector('.sx-review-content');
  function updateAddress(next) {
    const address = reviewAddress(next);
    window.history.replaceState(window.history.state,'',address);
    view.querySelector('[data-review-practice]').href = address;
    view.querySelector('[data-review-wrong]').href = reviewAddress(next,'wrong');
  }
  if (!wrong) return practiceQuiz({...context,view:panel,updateAddress,wrongTab:view.querySelector('[data-review-wrong]')});
  const {items,achievement} = await api('/wrong-answers');
  if (signal.aborted) return;
  panel.classList.add('sx-saved','sx-saved-wrong');
  mountSavedQuestions(panel,{items,achievement,api});
}

async function reader({view,bind,params,signal}) {
  const [{document:doc},{ids}] = await Promise.all([api('/documents/'+encodeURIComponent(params.id)+(params.version ? '?version='+encodeURIComponent(params.version) : '')),api('/favorites')]);
  if (signal.aborted) return;
  let marked = ids.includes(doc.id);
  const returnRoute = ['learning','review'].includes(params.from) ? params.from : 'library';
  const returnLabel = {learning:'Lộ trình ôn tập',review:'Luyện tập',library:'Kho tài liệu'}[returnRoute];
  const markButton = ()=>button('mark',marked ? 'Đã lưu' : 'Lưu tài liệu',marked ? 'check' : 'bookmark');
  view.innerHTML = '<div class="sx-reader-top">'+button(returnRoute,returnLabel,returnRoute==='library'?'book':'learning')+'<span class="sx-mark-wrap">'+markButton()+'</span></div>'
    + '<article class="sx-reader"><div class="sx-reader-intro"><span class="sx-type">'+esc(doc.type)+'</span><h1>'+esc(doc.title)+'</h1><div class="sx-meta">'+esc(doc.subject)+'<i>·</i>'+esc(doc.author)+'<i>·</i>Phiên bản '+esc(doc.version)+'</div><p>'+esc(doc.summary)+'</p><p class="sx-concept-hint">'+sym('sparkles',17)+'<span>Bôi đen một từ hoặc cụm từ trong nội dung, rồi chọn <strong>Giải thích khái niệm</strong>.</span></p></div>'
    + '<div class="sx-reader-layout"><aside class="sx-contents"><h2>Trong tài liệu</h2>'+doc.sections.map((section,i)=>'<button type="button" data-section-index="'+i+'">'+esc(section.title)+'</button>').join('')+'</aside><div>'
    + doc.sections.map((section,i)=>'<section class="sx-doc-section" data-concept-section="'+esc(section.id)+'" id="sx-part-'+i+'" tabindex="-1"><h2>'+esc(section.title)+'</h2><div class="sx-prose">'+esc(section.text)+'</div>'+(section.exercise ? '<div class="sx-exercise"><strong>Tự kiểm tra</strong><p>'+esc(section.exercise)+'</p></div>' : '')+'</section>').join('')
    + '</div></div></article>';
  function jump(index) {
    const section = view.querySelector('#sx-part-'+index);
    if (!section) return;
    view.querySelector('.sx-section-focus')?.classList.remove('sx-section-focus');
    section.classList.add('sx-section-focus');
    section.focus({preventScroll:true});
    section.scrollIntoView({block:'start',behavior:'instant'});
  }
  bind(view,'click',async event=>{
    const toc = actionOf(event.target,'[data-section-index]');
    if (toc) return jump(toc.dataset.sectionIndex);
    const btn = actionOf(event.target);
    if (btn?.dataset.sx===returnRoute) return go(returnRoute,returnRoute==='library' ? {} : {courseId:params.courseId || doc.courseId,...(params.quizId ? {quizId:params.quizId} : {}),...(params.returnId ? {returnId:params.returnId} : {}),...(params.studyReturnId ? {studyReturnId:params.studyReturnId} : {}),...(params.materialId ? {materialId:params.materialId} : {}),...(params.materialId && params.day ? {day:params.day} : {})});
    if (btn?.dataset.sx!=='mark') return;
    btn.disabled=true;
    try {
      const next = await api('/favorites/'+encodeURIComponent(doc.id),{method:'PUT',body:{saved:!marked}});
      marked=next.ids.includes(doc.id);
      await app.refresh();
      view.querySelector('.sx-mark-wrap').innerHTML=markButton();
      app.toast(marked ? 'Đã lưu tài liệu.' : 'Đã bỏ lưu tài liệu.');
    } catch(err) { btn.disabled=false; app.toast(errorText(err)); }
  });
  mountConceptExplainer(view,{doc,api,signal});
  if(params.sectionId) requestAnimationFrame(()=>jump(doc.sections.findIndex(section=>section.id===params.sectionId)));
}

async function history({view,bind}) {
  const {items} = await api('/history');
  view.innerHTML=heading('Lịch sử hội thoại','Tiếp tục các cuộc trao đổi với trợ lý của bạn.')
    +(items.length ? '<div class="sx-history">'+items.map((item,index)=>'<button type="button" data-history="'+index+'"><span class="sx-icon-tile '+(item.mode==='learning'?'sx-green':'')+'">'+sym(item.mode==='learning'?'cap':'conversation')+'</span><span><strong>'+esc(item.title)+'</strong><small>'+esc(titles[item.mode] || titles.academic)+' · '+esc(prettyDate(item.updatedAt))+'</small></span>'+sym('chevron',16)+'</button>').join('')+'</div>'
      : empty('clock','Chưa có hội thoại','Bắt đầu với một câu hỏi về môn học của bạn.',button('academic','Hỏi trợ lý học thuật','conversation',true)));
  bind(view,'click',event=>{
    const item=items[Number(actionOf(event.target,'[data-history]')?.dataset.history ?? -1)];
    if(item) go('academic',{sessionId:item.id,...(item.mode==='hub' ? {mode:'auto'}:{})});
    if(actionOf(event.target)?.dataset.sx==='academic') go('academic');
  });
}

async function practiceQuiz({view,bind,params,signal,updateAddress,wrongTab}) {
  const [session,{documents}] = await Promise.all([currentState(),api('/documents')]);
  if (signal.aborted) return;
  const courses = session.courses.filter(course => session.user.role === 'teacher' || session.user.courseIds.includes(course.id));
  const userKey = session.user.id+':'+session.user.role;
  const remembered = quizReturns.get(params.returnId);
  const returnState = remembered?.userKey===userKey ? remembered : null;
  const resumeQuizId = returnState ? returnState.quizId : params.quizId;
  let quiz = null, result = null, busy = false;
  let configuring = true;
  const initialCourse = returnState?.courseId ?? params.courseId;
  let selectedCourse = courses.some(course => course.id === initialCourse) ? initialCourse : '';
  view.classList.add('sx-practice');
  view.innerHTML = '<nav class="sx-practice-flow" aria-label="Các bước luyện tập"></nav><div class="sx-practice-tools"><button type="button" class="sx-btn" data-quiz-config>Tạo đề mới</button><button type="button" class="sx-btn" data-quiz-return hidden>Quay lại bài hiện tại</button></div>'
    + '<div class="sx-quiz-layout"><aside class="sx-quiz-config"><span class="sx-quiz-eyebrow">LUYỆN TẬP THEO MÔN</span><h2>Bạn muốn ôn phần nào?</h2><p>Chọn môn, tài liệu và số câu để bắt đầu bài luyện.</p>'
    + '<form class="sx-quiz-setup"><label>Môn học<select name="courseId" required>'+courseOptions(courses,selectedCourse,'Chọn môn học')+'</select></label><p class="sx-quiz-materials" aria-live="polite"></p><fieldset class="sx-quiz-documents"><legend>Chọn tài liệu</legend><div class="sx-quiz-doc-tools"><button type="button" data-docs-all>Chọn tất cả</button><button type="button" data-docs-none>Bỏ chọn</button></div><div class="sx-quiz-doc-list"></div></fieldset><label>Số câu mong muốn<select name="count">'+[5,10,15].map(count => option(count,count+' câu',5)).join('')+'</select></label><button type="submit" class="sx-btn sx-primary">'+sym('learning',18)+'Tạo bộ trắc nghiệm</button></form><p class="sx-quiz-help">Mỗi câu chỉ trả lời một lần. Chọn sai sẽ mở gợi ý và lưu câu hỏi để ôn lại.</p></aside><section class="sx-quiz-main" aria-label="Bài trắc nghiệm"><div class="sx-quiz-error" role="alert"></div><div class="sx-quiz-content"></div></section></div>';
  const setup = view.querySelector('.sx-quiz-setup');
  const content = view.querySelector('.sx-quiz-content');
  const errors = view.querySelector('.sx-quiz-error');
  const materials = view.querySelector('.sx-quiz-materials');
  const documentList = setup.querySelector('.sx-quiz-doc-list');
  const createButton = setup.querySelector('button[type="submit"]');
  const selectedDocumentIds = () => [...documentList.querySelectorAll('input:checked')].map(input => input.value);
  function rememberSetup() {
    const returnId = crypto.randomUUID();
    quizReturns.set(returnId,{userKey,courseId:setup.elements.courseId.value,documentIds:selectedDocumentIds(),count:Number(setup.elements.count.value),configuring,quizId:quiz?.id || null});
    if (quizReturns.size>20) quizReturns.delete(quizReturns.keys().next().value);
    return {courseId:setup.elements.courseId.value,returnId,...(quiz ? {quizId:quiz.id} : {})};
  }
  bind(wrongTab,'click',event => {
    if (event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const next = rememberSetup();
    updateAddress(next);
    go('review',{...next,tab:'wrong'});
  });
  function updateLayout() {
    view.classList.toggle('sx-is-configuring',configuring);
    view.classList.toggle('sx-has-quiz',Boolean(quiz));
    view.querySelector('.sx-quiz-config').hidden = !configuring;
    content.hidden = configuring;
    const phase = configuring ? 0 : result ? 2 : 1;
    view.querySelector('.sx-practice-flow').innerHTML = ['Chọn tài liệu','Làm trắc nghiệm','Kết quả'].map((label,index) => '<span'+(index===phase ? ' aria-current="step"' : '')+' class="'+(index<phase?'is-done':'')+'"><b>'+(index<phase?'✓':index+1)+'</b>'+label+'</span>').join('');
    view.querySelector('[data-quiz-config]').hidden = configuring;
    view.querySelector('[data-quiz-return]').hidden = !configuring || !quiz;
  }
  bind(view.querySelector('[data-quiz-config]'),'click',() => { configuring = true; updateLayout(); });
  bind(view.querySelector('[data-quiz-return]'),'click',() => { configuring = false; updateLayout(); });
  function readingLink(doc,version) {
    return '#document?'+new URLSearchParams({id:doc.documentId || doc.id,from:'review',courseId:doc.courseId || selectedCourse,...(quiz ? {quizId:quiz.id} : {}),...(version ? {version} : {})});
  }
  function renderDocuments(ids = null) {
    const available = documents.filter(doc => doc.courseId === setup.elements.courseId.value);
    documentList.innerHTML = available.length ? available.map(doc => '<div class="sx-quiz-doc-row"><label class="sx-quiz-doc-choice"><input type="checkbox" name="documentIds" value="'+esc(doc.id)+'"'+(!ids || ids.includes(doc.id) ? ' checked' : '')+'><span><strong>'+esc(doc.title)+'</strong><small>'+esc(doc.type)+' · '+Number(doc.sectionCount || 0)+' mục</small></span></label><a class="sx-quiz-read" data-quiz-read href="'+esc(readingLink(doc))+'" aria-label="Đọc tài liệu '+esc(doc.title)+'">'+sym('book',16)+'Đọc tài liệu</a></div>').join('') : '<p>'+(setup.elements.courseId.value ? 'Chưa có tài liệu đã duyệt cho môn này.' : 'Chọn môn học để xem tài liệu.')+'</p>';
  }
  function updateSetup() {
    selectedCourse = setup.elements.courseId.value;
    const count = documents.filter(doc => doc.courseId === selectedCourse).length;
    materials.textContent = selectedCourse ? 'Đã chọn '+selectedDocumentIds().length+'/'+count+' tài liệu đã duyệt.' : 'Chọn môn để xem phạm vi tài liệu.';
    view.querySelectorAll('[data-quiz-config],[data-quiz-return]').forEach(button => { button.disabled = busy; });
    createButton.disabled = busy || !selectedCourse || !selectedDocumentIds().length;
    setup.querySelectorAll('.sx-quiz-documents input,.sx-quiz-documents button').forEach(control => { control.disabled = busy; });
  }
  function setBusy(value) {
    busy = value;
    setup.elements.courseId.disabled = value;
    setup.elements.count.disabled = value;
    createButton.innerHTML = value ? 'Đang tạo câu hỏi…' : sym('learning',18)+'Tạo bộ trắc nghiệm';
    updateSetup();
  }
  function intro() {
    content.innerHTML = '<div class="sx-quiz-welcome"><span class="sx-empty-symbol">'+sym('learning',34)+'</span><h2>Học chủ động, nhớ lâu hơn</h2><p>Chọn một môn học để bắt đầu. Bộ câu hỏi được tạo từ tài liệu bạn có quyền đọc trong Trung tâm tri thức.</p><div class="sx-quiz-steps"><span>Chọn môn học</span><span>Làm trắc nghiệm</span><span>Xem lại câu sai</span></div></div>';
  }
  function resultMarkup() {
    const wrong = result.total-result.correct;
    return '<section class="sx-single-result" aria-label="Kết quả bài luyện"><div role="status"><h3>Đã hoàn thành bài luyện</h3><p>Đúng '+result.correct+'/'+result.total+' câu · '+wrong+' câu cần ôn lại.</p></div><p>'+(wrong ? 'Các câu trả lời sai đã được lưu trong bộ sưu tập của bạn.' : 'Bạn đã trả lời đúng tất cả câu hỏi trong bài này.')+'</p><div class="sx-study-actions"><a class="sx-btn sx-primary" href="'+esc(reviewAddress({quizId:quiz.id,courseId:quiz.courseId},'wrong'))+'">Ôn lại câu trả lời sai</a><button type="button" class="sx-btn" data-quiz-new>Tạo bài luyện mới</button></div></section>';
  }
  function liveProgressMarkup() {
    const checks=quiz.answerChecks || [];
    const total=quiz.questions.length;
    const correct=result ? result.correct : checks.filter(check=>check.correct).length;
    const answered=result ? total : checks.length;
    const wrong=answered-correct;
    const score=Math.round(correct/total*100);
    return '<div class="sx-live-score" aria-live="polite"><div><strong>'+score+'<small>/100 điểm</small></strong><span>'+ (answered===total ? 'Đã hoàn thành' : 'Đã trả lời '+answered+'/'+total+' câu')+'</span></div><div class="sx-score-track" role="progressbar" aria-label="Tiến độ trả lời: '+correct+' đúng, '+wrong+' sai, '+(total-answered)+' chưa trả lời" aria-valuemin="0" aria-valuemax="'+total+'" aria-valuenow="'+answered+'"><span class="sx-score-correct" style="width:'+correct/total*100+'%"></span><span class="sx-score-wrong" style="width:'+wrong/total*100+'%"></span></div><p><span>Đúng '+correct+'</span><span>Sai '+wrong+'</span><span>Chưa trả lời '+(total-answered)+'</span></p></div>';
  }
  function updateLiveScore() {
    content.querySelector('[data-live-progress]').innerHTML=liveProgressMarkup();
    if (result) {
      content.querySelector('[data-live-result]').innerHTML=resultMarkup();
      updateLayout();
      content.querySelector('.sx-quiz-eyebrow').textContent='KẾT QUẢ BÀI LUYỆN';
    }
  }
  function connectCards() {
    const checks = result ? result.reviews.map((question,questionIndex)=>({questionIndex,selectedIndex:question.selectedIndex,correct:question.correct,hint:question.correct ? '' : question.explanation})) : quiz.answerChecks || [];
    mountAnswerCards(content,{quizId:quiz.id,api,checks,onAnswered:(answer,response)=>{quiz.answerChecks=[...(quiz.answerChecks || []).filter(check=>check.questionIndex!==answer.questionIndex),answer]; if(response.result) result=response.result; updateLiveScore();}});
  }
  function drawQuiz() {
    if (!quiz || signal.aborted) return;
    configuring = false; updateLayout();
    const questions = result ? result.reviews : quiz.questions;
    const answered = result ? questions.length : (quiz.answerChecks || []).length;
    content.innerHTML = '<header class="sx-quiz-title"><span class="sx-quiz-eyebrow">'+(result?'KẾT QUẢ BÀI LUYỆN':'BÀI TRẮC NGHIỆM')+'</span><h2>'+esc(quiz.courseName)+'</h2><p>'+questions.length+' câu · '+(quiz.method === 'generated'?'Câu hỏi tổng hợp từ tài liệu':'Nhận diện khái niệm từ đoạn trích')+'</p></header>'
      + (quiz.sourceDocuments?.length ? '<details class="sx-quiz-sources"><summary>'+quiz.sourceDocuments.length+' tài liệu trong bài này</summary><p>'+quiz.sourceDocuments.map(doc => '<a data-quiz-read href="'+esc(readingLink(doc,doc.version))+'">'+esc(doc.title)+'</a>').join(' · ')+'</p></details>' : '')
      + (quiz.reviewOf ? '<details class="sx-quiz-sources"><summary>Bài kiểm tra lại · '+(quiz.focusTopics || []).length+' chủ đề</summary><p>'+esc((quiz.focusTopics || []).join(', '))+'. Điểm phản ánh các chủ đề này, không phải toàn môn.</p></details>' : '')
      + (quiz.questions.length < quiz.requestedCount ? '<p class="sx-quiz-notice">Tài liệu hiện có phù hợp để tạo '+quiz.questions.length+' câu khác nhau trong bộ này.</p>' : '')
      + '<div class="sx-quiz-progress" data-live-progress>'+liveProgressMarkup()+'</div><div data-live-result>'+(result ? resultMarkup() : '')+'</div>'
      + (result ? '<details class="sx-answer-review"><summary>Xem lại câu hỏi và đáp án đã chọn</summary>' : '')
      + '<form class="sx-quiz-answers">'+questions.map((question,index) => '<fieldset class="sx-quiz-question" data-answer-card="'+index+'"><legend><span>Câu '+(index+1)+'</span>'+esc(question.prompt)+'</legend>'+hintControl()+'<div class="sx-quiz-options">'+question.options.map((text,choice) => '<label class="sx-quiz-option'+(result && choice === question.correctIndex?' is-correct':'')+(result && choice === question.selectedIndex && !question.correct?' is-wrong':'')+'"><input type="radio" name="q'+index+'" value="'+choice+'" required'+(result?' disabled':'')+(result && choice === question.selectedIndex?' checked':'')+'><b>'+String.fromCharCode(65+choice)+'</b><span>'+esc(text)+'</span>'+(result && choice === question.correctIndex?'<em>Đáp án đúng</em>':'')+'</label>').join('')+'</div>'
      + '</fieldset>').join('')
      + '</form>'+(result ? '</details>' : '');
    connectCards();
  }
  bind(setup.elements.courseId,'change',() => { renderDocuments(); updateSetup(); });
  bind(documentList,'change',updateSetup);
  bind(setup,'click',event => {
    const all = event.target.closest('[data-docs-all]');
    if (!all && !event.target.closest('[data-docs-none]')) return;
    documentList.querySelectorAll('input').forEach(input => { input.checked = Boolean(all); });
    updateSetup();
  });
  async function generatePractice(reviewOf = null, courseId = selectedCourse, allCourse = false) {
    if (busy) return;
    errors.innerHTML = '';
    const documentIds = reviewOf ? (quiz.documentIds || documents.filter(doc => doc.courseId === courseId).map(doc => doc.id)) : allCourse ? documents.filter(doc => doc.courseId === courseId).map(doc => doc.id) : selectedDocumentIds();
    if (!documentIds.length) { errors.innerHTML = errorBox(new Error('Hãy chọn ít nhất một tài liệu để tạo bộ câu hỏi.')); return; }
    setBusy(true);
    configuring = false; updateLayout();
    const previous = content.innerHTML;
    content.innerHTML = '<div class="sx-quiz-welcome" role="status"><span class="sx-empty-symbol">'+sym('learning',34)+'</span><h2>Đang chuẩn bị bài luyện tập</h2><p>Đang đọc tài liệu và tạo câu hỏi cho môn bạn chọn. Quá trình có thể mất khoảng một phút.</p></div>';
    try {
      const response = await post('/quizzes',{courseId,documentIds,count:Number(setup.elements.count.value),...(reviewOf ? {reviewOf} : {})});
      if (signal.aborted) return;
      quiz = response.quiz;
      setup.elements.courseId.value = quiz.courseId;
      renderDocuments(quiz.documentIds);
      result = null;
      updateAddress({quizId:quiz.id,courseId:quiz.courseId});
      drawQuiz();
    } catch (err) {
      if (!signal.aborted) { configuring = !quiz; updateLayout(); errors.innerHTML = errorBox(err); content.innerHTML = previous; if (quiz) connectCards(); }
    } finally { if (!signal.aborted) setBusy(false); }
  }
  bind(setup,'submit',event => { event.preventDefault(); generatePractice(); });
  bind(content,'submit',event=>event.preventDefault());
  bind(content,'click',event => {
    if (event.target.closest('[data-quiz-retest]')) return generatePractice(quiz.id,quiz.courseId);
    if (event.target.closest('[data-quiz-course]')) return generatePractice(null,quiz.courseId,true);
    if (event.target.closest('[data-quiz-new]')) { configuring = true; updateLayout(); }
  });
  bind(view,'click',event => {
    const link = actionOf(event.target,'[data-quiz-read]');
    if (!link || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const next = rememberSetup();
    updateAddress(next);
    const address = new URLSearchParams(link.hash.slice(link.hash.indexOf('?')+1));
    address.set('returnId',next.returnId);
    go('document',Object.fromEntries(address));
  });
  renderDocuments();
  updateSetup();
  intro();
  updateLayout();
  if (resumeQuizId) {
    const response = await api('/quizzes/'+encodeURIComponent(resumeQuizId));
    if (signal.aborted) return;
    quiz = response.quiz; result = quiz.result || null;
    setup.elements.courseId.value = quiz.courseId; setup.elements.count.value = String(quiz.requestedCount); renderDocuments(quiz.documentIds); updateSetup(); drawQuiz();
  }
  if (returnState) {
    setup.elements.courseId.value = selectedCourse = courses.some(course=>course.id===returnState.courseId) ? returnState.courseId : '';
    setup.elements.count.value = String(returnState.count);
    renderDocuments(returnState.documentIds);
    configuring = returnState.configuring || !quiz;
    updateSetup(); updateLayout();
  }
}

const examples = {
  academic:['Học có giám sát là gì?', 'Phân biệt ma trận và vectơ', 'Chi phí cơ hội được xác định như thế nào?'],
  learning:['Giải thích quá khớp bằng ví dụ', 'Lập lộ trình ôn tập đại số tuyến tính', 'Giải thích chi phí cơ hội cho người mới học'],
};
function renderAnswer(answer,refIndex) {
  const citations=answer.citations || [];
  const paragraphs = (answer.text || '').split(/\n\s*\n|\n/).filter(Boolean);
  function linkedText(raw) {
    return esc(raw).replace(/\[(\d+)\]/g,(label,index)=>{
      const source=citations[Number(index)-1];
      return source ? '<button type="button" class="sx-inline-cite" title="'+esc(source.title+' · '+source.sectionTitle)+'" data-answer="'+refIndex+'" data-cite="'+(Number(index)-1)+'">'+label+'</button>' : label;
    });
  }
  const answerBody=paragraphs.length ? paragraphs.map(text=>'<p>'+linkedText(text)+'</p>').join('') : (answer.items || []).map(item=>'<p>'+linkedText(item.text)+' '+(item.citationIds || []).map(n=>linkedText('['+n+']')).join(' ')+'</p>').join('');
  const sourceList=citations.length ? '<div class="sx-citations"><h4>'+sym('link',14)+'Nguồn tham khảo</h4>'+citations.map((source,i)=>'<button type="button" data-answer="'+refIndex+'" data-cite="'+i+'"><b>['+(i+1)+']</b><span><strong>'+esc(source.title)+'</strong><small>'+esc(source.sectionTitle)+(source.version ? ' · Phiên bản '+esc(source.version) : '')+'</small></span>'+sym('chevron',15)+'</button>').join('')+'</div>' : '';
  let status='';
  if(answer.status==='guarded') status='<span class="sx-answer-status">'+sym('shield',14)+'Hướng dẫn tự học</span>';
  if(answer.status==='insufficient') status='<span class="sx-answer-status">'+sym('search',14)+'Chưa đủ nguồn</span>';
  return '<div class="sx-answer">'+status+answerBody+sourceList+'</div>';
}
async function chat({view,bind,route,params,signal}) {
  const session = await currentState();
  const learning=route==='learning';
  let selectedMode=params.mode==='auto' ? 'auto' : route;
  let threadId=params.sessionId || params.conversationId || null;
  let messages=[];
  if(threadId) ({conversation:{messages}}=await api('/conversations/'+encodeURIComponent(threadId)));
  const courses=session.courses.filter(course=>session.user.role==='teacher' || session.user.courseIds.includes(course.id));
  let busy=false;
  function keepThreadAddress(id) {
    if(!view.isConnected || signal.aborted) return;
    const query=new URLSearchParams();
    if(id) query.set('sessionId',id);
    if(selectedMode==='auto') query.set('mode','auto');
    const courseId=view.querySelector('[name=courseId]')?.value;
    if(courseId) query.set('courseId',courseId);
    const address='#'+route+(query.size?'?'+query:'');
    if(location.hash!==address) window.history.replaceState(window.history.state,'',address);
  }
  const iconName=learning?'learning':'cap';
  const subtitle=learning?'Hiểu khái niệm và xây dựng lộ trình ôn tập theo môn học.':'Trao đổi chuyên sâu theo môn học, với trích dẫn từ kho tài liệu.';
  view.classList.toggle('sx-learning-theme',learning);
  view.innerHTML=heading(titles[route],subtitle,button('new','Hội thoại mới','plus'))
    +'<section class="sx-chat"><div class="sx-chat-toolbar"><span>'+sym(iconName,18)+'Phạm vi tài liệu</span><label><span class="sx-sr">Chọn môn học</span><select name="courseId">'+courseOptions(courses,params.courseId)+'</select></label><label class="sx-auto"><input type="checkbox" name="auto"'+(selectedMode==='auto'?' checked':'')+'>Tự chọn trợ lý</label></div>'
    +'<div class="sx-thread" aria-live="polite" aria-relevant="additions"></div><div class="sx-compose-wrap"><div class="sx-chat-error"></div><form class="sx-compose"><label class="sx-sr" for="sx-question">Câu hỏi của bạn</label><textarea id="sx-question" name="question" rows="2" required maxlength="2000" placeholder="'+(learning?'Bạn muốn hiểu rõ khái niệm nào?':'Nhập câu hỏi về môn học của bạn…')+'"></textarea><button type="submit" title="Gửi câu hỏi" aria-label="Gửi câu hỏi">'+sym('send',19)+'</button></form><div class="sx-compose-note">'+sym('shield',14)+'Trợ lý hướng dẫn tự học và bảo vệ liêm chính học thuật.</div></div></section>';
  const thread=view.querySelector('.sx-thread');
  const composer=view.querySelector('.sx-compose');
  const ask=composer.elements.question;
  const sendButton=composer.querySelector('button');
  const error=view.querySelector('.sx-chat-error');
  function messageMarkup(message,index) {
    return '<div class="sx-turn"><div class="sx-question"><span>Bạn</span><p>'+esc(message.question)+'</p></div>'+
      (message.answer ? '<div class="sx-assistant-byline"><span class="sx-assistant-symbol">'+sym(iconName,17)+'</span><strong>'+esc(titles[message.answer.mode] || titles[route])+'</strong></div>'+renderAnswer(message.answer,index)
      : '<div class="sx-thinking" role="status">'+sym('search',16)+'Đang tra cứu tài liệu…</div>')+'</div>';
  }
  function draw() {
    thread.innerHTML=messages.length ? messages.map(messageMarkup).join('') : '<div class="sx-chat-welcome"><span class="sx-welcome-icon">'+sym(iconName,31)+'</span><h2>'+(learning?'Hôm nay bạn muốn học gì?':'Bạn muốn tìm hiểu điều gì?')+'</h2><p>'+(learning?'Chọn một gợi ý hoặc bắt đầu bằng khái niệm bạn đang học.':'Bắt đầu bằng một câu hỏi hoặc chọn gợi ý bên dưới.')+'</p><div class="sx-suggestions">'+examples[route].map((text,i)=>'<button type="button" data-example="'+i+'">'+esc(text)+'</button>').join('')+'</div></div>';
    sendButton.disabled=busy || !ask.value.trim();
    view.querySelector('[name=courseId]').disabled=busy;
    view.querySelector('[name=auto]').disabled=busy;
  }
  async function submit(text) {
    const question=String(text || '').trim();
    if(!question || busy) return;
    if(question.length>2000) { error.innerHTML=errorBox(new Error('Câu hỏi tối đa 2.000 ký tự.')); return; }
    error.replaceChildren();
    busy=true;
    const draft={question};
    messages.push(draft);
    ask.value='';
    draw();
    thread.scrollTop=thread.scrollHeight;
    try {
      const scope=view.querySelector('[name=courseId]').value;
      const {answer,conversationId}=await post('/ask',{question,mode:selectedMode,...(scope ? {courseId:scope}:{}),...(threadId ? {conversationId:threadId}:{})});
      threadId=conversationId;
      draft.answer=answer;
      keepThreadAddress(threadId);
    } catch(err) {
      messages.pop();
      ask.value=question;
      error.innerHTML=errorBox(err);
    } finally {
      busy=false;
      if(!signal.aborted && view.isConnected) {
        draw();
        if(!messages.length) ask.focus();
        else thread.lastElementChild?.scrollIntoView({behavior:'instant',block:'nearest'});
      }
    }
  }
  bind(view.querySelector('[name=auto]'),'change',event=>{
    selectedMode=event.target.checked ? 'auto' : route;
    keepThreadAddress(threadId);
  });
  bind(view.querySelector('[name=courseId]'),'change',()=>keepThreadAddress(threadId));
  bind(composer,'submit',event=>{ event.preventDefault(); submit(ask.value); });
  bind(ask,'input',()=>{sendButton.disabled=busy || !ask.value.trim();});
  bind(ask,'keydown',event=>{if(event.key==='Enter' && !event.shiftKey && !event.isComposing){event.preventDefault();submit(ask.value);}});
  bind(view,'click',event=>{
    const suggestion=actionOf(event.target,'[data-example]');
    if(suggestion) return submit(examples[route][Number(suggestion.dataset.example)]);
    if(actionOf(event.target)?.dataset.sx==='new') {
      if(busy) return;
      messages=[]; threadId=null; keepThreadAddress(null); ask.value=''; error.replaceChildren(); draw(); ask.focus();
      return;
    }
    const cite=actionOf(event.target,'[data-cite]');
    const source = cite && messages[Number(cite.dataset.answer)]?.answer?.citations?.[Number(cite.dataset.cite)];
    if(source) go('document',{id:source.documentId,sectionId:source.sectionId,...(source.version ? {version:source.version}:{})});
  });
  draw();
  if(params.question && !threadId && !signal.aborted) await submit(params.question);
}

async function account({view,bind}) {
  const session=await currentState();
  const {user,teacherAccess}=session;
  const isTeacher=user.role==='teacher';
  const demo=session.teacherDemo || teacherAccess==='demo';
  const isEnabled=teacherAccess==='password' || demo;
  const initials=String(user.name || '').trim().split(/\s+/).slice(-2).map(part=>part[0]).join('');
  const courses=session.courses.filter(course=>user.courseIds.includes(course.id));
  view.innerHTML=heading('Tài khoản','Quản lý vai trò và quyền truy cập tài liệu.')
    +'<div class="sx-account-layout"><section class="sx-panel sx-profile"><div class="sx-avatar">'+esc(initials)+'</div><h2>'+esc(user.name)+'</h2><span class="sx-type">'+esc(roleLabel(user.role))+'</span><hr><h3>Môn học được cấp quyền</h3>'+(courses.length ? '<ul class="sx-course-list">'+courses.map(c=>'<li>'+esc(c.name)+'</li>').join('')+'</ul>' : '<p>Chưa có môn học được cấp quyền.</p>')+'</section><section class="sx-panel"><div class="sx-icon-tile">'+sym('shield',23)+'</div><h2>Vai trò truy cập</h2><p>'+(isTeacher?'Giảng viên có thể gửi tài liệu, duyệt nội dung và cập nhật phiên bản.':'Sinh viên có thể hỏi trợ lý, đọc và lưu tài liệu trong các môn được cấp quyền.')+'</p>'
    +(demo ? '<div class="sx-callout">'+sym('lock',16)+'<p>Đây là không gian trải nghiệm riêng. Tài liệu và thay đổi của bạn được lưu trong phiên demo của trình duyệt này.</p></div>' : '')
    +'<form class="sx-role-form"><div class="sx-form-error"></div>'
    +(!isTeacher && teacherAccess==='password' ? '<label class="sx-field">Mật khẩu giảng viên<input name="password" autocomplete="current-password" type="password" required></label>' : '')
    +(isTeacher || isEnabled ? '<button class="sx-btn sx-primary" type="submit">'+sym('person',17)+(isTeacher?'Chuyển sang sinh viên':demo?'Trải nghiệm vai trò giảng viên':'Đăng nhập giảng viên')+'</button>' : '<div class="sx-callout">Quyền giảng viên chưa được mở trên hệ thống này.</div>')
    +'</form>'+(isTeacher?button('manage','Quản lý tài liệu','stack'):'')+'</section></div>';
  bind(view,'click',e=>{ if(actionOf(e.target)?.dataset.sx==='manage') go('management'); });
  const form=view.querySelector('form');
  bind(form,'submit',async e=>{
    e.preventDefault();
    const btn=form.querySelector('[type=submit]');
    if(!btn || btn.disabled) return;
    btn.disabled=true;
    const errEl=form.querySelector('.sx-form-error');
    errEl.replaceChildren();
    try {
      await post('/session',{role:isTeacher?'student':'teacher',...(form.elements.password ? {password:form.elements.password.value}:{})});
      await app.refresh();
      app.toast('Đã chuyển sang vai trò '+(isTeacher?'sinh viên.':'giảng viên.'));
      go(isTeacher?'account':'management');
    } catch(err) { errEl.innerHTML=errorBox(err); btn.disabled=false; }
  });
}

const statusLabels={approved:'Đã duyệt',pending:'Chờ duyệt',rejected:'Đã từ chối'};
const accessLabels={public:'Công khai',course:'Theo môn học',faculty:'Chỉ giảng viên'};
function sectionRow(section = {}) {
  return '<fieldset class="sx-section-fields"><legend>Mục tài liệu</legend><label class="sx-field">Tiêu đề mục<input name="sectionTitle" required maxlength="220" value="'+esc(section.title)+'"></label><label class="sx-field">Nội dung mục<textarea name="sectionText" rows="5" required maxlength="18000">'+esc(section.text)+'</textarea></label><button type="button" class="sx-text-btn" data-sx="remove-section">Xóa mục</button></fieldset>';
}
async function management({view,bind,signal}) {
  const {user,courses}=await currentState();
  if(user.role!=='teacher') {
    view.innerHTML=heading('Quản lý tài liệu')+empty('lock','Khu vực giảng viên','Chuyển sang vai trò giảng viên để gửi và phê duyệt tài liệu.',button('account','Đến tài khoản','person',true));
    bind(view,'click',e=>{if(actionOf(e.target)?.dataset.sx==='account') go('account');});
    return;
  }
  let docs=(await api('/manage')).documents;
  let filter='all';
  let editing=null;
  let making=false;
  let processing=false;
  const allowedCourses=courses.filter(course=>user.courseIds.includes(course.id));
  let qualityOpen=false;
  let qualityReport=null;
  let qualityError='';
  function qualityPanel() {
    if(!qualityOpen) return '';
    const explanation='<p>Chấm trợ lý trích xuất trên 30 câu hỏi có nhãn nội bộ, với các tài liệu đã duyệt mà sinh viên được phép đọc. Mỗi câu cần đúng khái niệm, đúng mục nguồn và có dẫn chứng cho từng ý.</p>';
    let result='<p role="status">Đang chấm câu trả lời…</p>';
    if(qualityError) result=errorBox(new Error(qualityError))+button('quality-retry','Thử lại','refresh');
    if(qualityReport) {
      const {accuracy,passed,total,target,mismatches}=qualityReport;
      const pct=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1}).format(accuracy)+'%';
      const score='<div class="sx-quality-score"><strong>'+esc(pct)+'</strong><span>'+passed+'/'+total+' câu đạt · Mục tiêu ≥ '+target+'%</span></div>';
      const missed=mismatches.length ? '<details class="sx-quality-details"><summary>'+mismatches.length+' câu chưa đạt</summary><ul>'+mismatches.map(item=>'<li><strong>'+esc(item.question)+'</strong><p>'+esc(item.reasons.join(' '))+'</p><small>Mục nguồn theo nhãn: '+esc(item.expected)+' · Mục đã trích: '+esc(item.cited.join(', ') || 'chưa có')+'</small></li>').join('')+'</ul></details>' : '';
      result=score+missed;
    }
    return '<section id="sx-quality-panel" class="sx-quality-panel" aria-labelledby="sx-quality-heading"><h2 id="sx-quality-heading">Chất lượng trả lời</h2>'+explanation+'<div aria-live="polite">'+result+'</div></section>';
  }
  async function runQuality() {
    qualityError='';
    const update=()=>{const block=view.querySelector('.sx-quality-slot'); if(block) block.innerHTML=qualityPanel();};
    update();
    try {qualityReport=await api('/evaluation');}
    catch(err) {qualityError=errorText(err);}
    if(!signal.aborted) update();
  }
  function managementList() {
    const filtered=docs.filter(doc=>filter==='all' || doc.status===filter);
    return '<div class="sx-manage-filters" aria-label="Trạng thái tài liệu">'+['all','pending','approved','rejected'].map(key=>'<button type="button" class="'+(filter===key?'sx-tab-active':'')+'" aria-pressed="'+(filter===key)+'" data-filter="'+key+'">'+esc(key==='all'?'Tất cả':statusLabels[key])+' <span>'+docs.filter(doc=>key==='all'||doc.status===key).length+'</span></button>').join('')+'</div><div class="sx-manage-list">'
      +(filtered.length ? filtered.map(doc=>'<details class="sx-manage-row"><summary><span class="sx-file-icon">'+sym('papers',22)+'</span><span class="sx-manage-title"><strong>'+esc(doc.title)+'</strong><small>'+esc(doc.type)+' · '+esc(doc.courseId)+' · Phiên bản '+esc(doc.version)+'</small></span><span class="sx-status sx-status-'+esc(doc.status)+'">'+esc(statusLabels[doc.status])+'</span></summary><div class="sx-manage-detail"><div class="sx-meta">'+esc(accessLabels[doc.access] || doc.access)+'<i>·</i>'+esc(doc.author)+'</div><p>'+esc(doc.summary)+'</p>'
        +(doc.sections || []).map(section=>'<details class="sx-review-section"><summary>'+esc(section.title)+'</summary><p class="sx-prose">'+esc(section.text)+'</p></details>').join('')
        +(doc.reviewNote || doc.note ? '<p><strong>Nhận xét</strong> '+esc(doc.reviewNote || doc.note)+'</p>' : '')
        +'<div class="sx-review-actions" data-doc="'+esc(doc.id)+'">'+(doc.status==='pending' ? '<label class="sx-field">Nhận xét <span>(tùy chọn)</span><input name="reviewNote" maxlength="500"></label><div>'+button('approve','Phê duyệt','check',true)+button('reject','Từ chối','close')+'</div>' : doc.status==='approved' ? button('revision','Tạo phiên bản mới','edit') : '')+'</div></div></details>').join('')
          : empty('papers','Chưa có tài liệu ở trạng thái này','Các tài liệu phù hợp sẽ xuất hiện tại đây.'))+'</div>';
  }
  function editor() {
    const doc=editing || {};
    const scopes=['course','faculty','public'];
    const types=[...new Set(['Giáo trình','Bài giảng','Đề cương','Tài liệu tham khảo',doc.type].filter(Boolean))];
    return '<form class="sx-editor"><div class="sx-editor-heading"><h2>'+(editing?'Phiên bản mới':'Gửi tài liệu để duyệt')+'</h2>'+button('cancel','Đóng','close')+'</div><div class="sx-form-error"></div><div class="sx-form-grid"><label class="sx-field sx-wide">Tên tài liệu<input name="title" maxlength="180" required value="'+esc(doc.title)+'"></label><label class="sx-field">Môn học<select name="courseId" required>'+courseOptions(allowedCourses,doc.courseId,'')+'</select></label><label class="sx-field">Loại tài liệu<select name="type">'+types.map(t=>option(t,t,doc.type)).join('')+'</select></label><label class="sx-field">Quyền truy cập<select name="access">'+scopes.map(v=>option(v,accessLabels[v],doc.access)).join('')+'</select></label><label class="sx-field sx-wide">Mô tả ngắn<textarea rows="2" name="summary" maxlength="1400">'+esc(doc.summary)+'</textarea></label></div><label class="sx-upload"><span>Nhập nội dung từ tệp văn bản</span><small>TXT hoặc Markdown · Tối đa 250 KB. Nội dung được thêm thành các mục để bạn kiểm tra.</small><input type="file" name="importText" accept=".txt,.md,.markdown,text/plain,text/markdown"></label><div class="sx-editor-sections">'+(doc.sections?.length ? doc.sections:[{}]).map(sectionRow).join('')+'</div>'+button('add-section','Thêm mục','plus')+'<div class="sx-editor-footer"><span>'+sym('shield',16)+'Nội dung sẽ được gửi vào hàng chờ duyệt.</span><button class="sx-btn sx-primary" type="submit">Gửi để duyệt</button></div></form>';
  }
  function draw() {
    const actions='<div class="sx-manage-tools"><button type="button" class="sx-btn" data-sx="quality" aria-expanded="'+qualityOpen+'">'+sym('shield',17)+'Kiểm tra chất lượng</button>'+button('add','Thêm tài liệu','plus',true)+'</div>';
    view.innerHTML=heading('Quản lý tài liệu','Quản lý phiên bản, phạm vi truy cập và phê duyệt nội dung trong kho tri thức.',making?'':actions)+'<div class="sx-manage-error"></div>'+(making ? editor() : '<div class="sx-quality-slot">'+qualityPanel()+'</div>'+managementList());
  }
  async function reload() {
    docs=(await api('/manage')).documents;
    qualityReport=null; qualityError=''; qualityOpen=false;
    await app.refresh();
    if(!signal.aborted) draw();
  }
  bind(view,'click',async event=>{
    const f=actionOf(event.target,'[data-filter]');
    if(f) { filter=f.dataset.filter; draw(); return; }
    const btn=actionOf(event.target);
    if(!btn || processing) return;
    const act=btn.dataset.sx;
    const id=btn.closest('[data-doc]')?.dataset.doc;
    if(act==='quality' || act==='quality-retry') {
      qualityOpen=act==='quality-retry' || !qualityOpen;
      view.querySelector('[data-sx="quality"]').setAttribute('aria-expanded',String(qualityOpen));
      view.querySelector('.sx-quality-slot').innerHTML=qualityPanel();
      if(qualityOpen && !qualityReport) await runQuality();
      return;
    }
    if(act==='add' || act==='revision') {
      editing=act==='revision'?docs.find(doc=>doc.id===id):null;
      making=true; draw(); view.querySelector('[name=title]').focus();
    } else if(act==='cancel') { making=false; editing=null; draw(); }
    else if(act==='add-section') {
      const wrap=view.querySelector('.sx-editor-sections');
      wrap.insertAdjacentHTML('beforeend',sectionRow());
      wrap.lastElementChild.querySelector('input').focus();
    } else if(act==='remove-section') {
      const wrap=btn.closest('.sx-editor-sections');
      if(wrap.children.length>1) btn.closest('fieldset').remove();
      else app.toast('Tài liệu cần ít nhất một mục.');
    } else if(act==='approve' || act==='reject') {
      const note=btn.closest('[data-doc]').querySelector('[name=reviewNote]').value.trim();
      processing=true; btn.disabled=true;
      try {
        await post('/manage/'+encodeURIComponent(id)+'/review',{decision:act,note});
        await reload();
        app.toast(act==='approve'?'Đã phê duyệt tài liệu.':'Đã từ chối tài liệu.');
      } catch(err) { view.querySelector('.sx-manage-error').innerHTML=errorBox(err); btn.disabled=false; }
      finally { processing=false; }
    }
  });
  bind(view,'change',async event=>{
    const input=event.target;
    if(input.name!=='importText' || !input.files.length) return;
    const file=input.files[0];
    const form=input.form;
    const errors=form.querySelector('.sx-form-error');
    errors.replaceChildren();
    try {
      if(file.size>250000 || !/\.(txt|md|markdown)$/i.test(file.name)) throw new Error('Hãy chọn tệp TXT hoặc Markdown, tối đa 250 KB.');
      const content=(await file.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
      if(!content || content.includes('\u0000')) throw new Error('Tệp cần chứa văn bản UTF-8 có thể đọc được.');
      const originalName=file.name.replace(/\.[^.]+$/,'');
      const sections=[];
      let title=originalName;
      let lines=[];
      const addPart=()=>{
        const text=lines.join('\n').trim();
        if(text) sections.push({title:title.slice(0,220),text});
        lines=[];
      };
      for(const line of content.split('\n')) {
        const heading=line.match(/^#{1,6}\s+(.+)$/);
        if(heading) {addPart(); title=heading[1].trim();}
        else lines.push(line);
      }
      addPart();
      if(!sections.length || sections.some(section=>section.text.length>18000)) throw new Error('Mỗi mục cần có nội dung và dài tối đa 18.000 ký tự. Dùng tiêu đề Markdown để chia mục.');
      const wrap=form.querySelector('.sx-editor-sections');
      const existing=[...wrap.querySelectorAll('fieldset')];
      const blanks=existing.filter(row=>!row.querySelector('input').value.trim() && !row.querySelector('textarea').value.trim());
      if(existing.length-blanks.length+sections.length>48) throw new Error('Mỗi tài liệu có thể chứa tối đa 48 mục.');
      blanks.forEach(row=>row.remove());
      wrap.insertAdjacentHTML('beforeend',sections.map(sectionRow).join(''));
      if(!form.elements.title.value.trim()) form.elements.title.value=originalName.slice(0,180);
      app.toast('Đã nhập '+sections.length+' mục từ tệp.');
    } catch(err) { errors.innerHTML=errorBox(err); }
    finally { input.value=''; }
  });
  bind(view,'submit',async event=>{
    event.preventDefault();
    if(processing) return;
    const form=event.target;
    const values=new FormData(form);
    const data={title:values.get('title').trim(),type:values.get('type'),courseId:values.get('courseId'),access:values.get('access'),summary:values.get('summary').trim(),sections:[...form.querySelectorAll('fieldset')].map(row=>({title:row.querySelector('input').value.trim(),text:row.querySelector('textarea').value.trim()}))};
    if(editing) data.documentId=editing.id;
    const btn=form.querySelector('[type=submit]');
    processing=true; btn.disabled=true;
    try {
      await post('/manage',data);
      making=false; editing=null; filter='pending';
      await reload(); app.toast('Đã gửi tài liệu để duyệt.');
    } catch(err) { form.querySelector('.sx-form-error').innerHTML=errorBox(err); btn.disabled=false; }
    finally { processing=false; }
  });
  draw();
}
