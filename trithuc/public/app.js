import { icon } from './icons.js';
import { configureScreens, renderScreen, updateScreen } from './screens.js';

const state = {user:null, courses:[], documents:[], ids:[]};
const pageNames = {overview:'Tổng quan',academic:'Trợ lý học thuật',learning:'Lộ trình ôn tập',library:'Trung tâm tri thức',review:'Luyện tập',history:'Lịch sử hội thoại',account:'Tài khoản',management:'Quản lý tài liệu',document:'Đọc tài liệu'};
const groups = [
  ['KHÔNG GIAN LÀM VIỆC',[['overview','grid'],['academic','cap'],['learning','learning'],['library','library']]],
  ['THƯ VIỆN CÁ NHÂN',[['review','learning'],['history','history']]],
];
const featured = ['ai-intro','linear-algebra','microeconomics'];
const main = document.querySelector('#main');
let current = 'overview', docType = '', ready = false;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
async function api(path, options = {}) {
  const init = {...options, headers:{...options.headers},credentials:'same-origin'};
  if (options.body && typeof options.body !== 'string') {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  const resp = await fetch('/api'+path, init);
  let data;
  try { data = await resp.json(); } catch { throw new Error('Máy chủ chưa trả về dữ liệu. Vui lòng thử lại.'); }
  if (!resp.ok) throw new Error(data.error || 'Không thể thực hiện yêu cầu.');
  return data;
}
async function refresh() {
  const session = await api('/session');
  const [{documents},{ids}] = await Promise.all([api('/documents'),api('/favorites')]);
  Object.assign(state,session,{documents,ids});
  shell();
}
function urlFor(route,params={}) {
  const q = new URLSearchParams(Object.entries(params).filter(([,v])=>v!==undefined && v!==null && v!==''));
  return '#'+route+(q.size?'?'+q:'');
}
function navigate(route,params={}) {
  const hash = urlFor(route,params);
  if (window.location.hash===hash) render();
  else window.location.hash=hash;
}
function toast(message) {
  const area = document.querySelector('#toasts');
  area.textContent = message;
  area.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(()=>area.classList.remove('show'),3000);
}
function shell() {
  const sections = state.user?.role==='teacher' ? [...groups,['GIẢNG VIÊN',[['management','folder']]]] : groups;
  const readerFrom = new URLSearchParams(location.hash.split('?')[1]).get('from');
  const readerSection = ['learning','review'].includes(readerFrom) ? readerFrom : 'library';
  document.querySelector('#navigation').innerHTML = sections.map(([label,rows]) => '<div class="nav-group"><p>'+label+'</p>'+rows.map(([route,symbol]) => {
    const selected = current === route || (current === 'document' && route === readerSection);
    return '<a href="'+urlFor(route)+'" class="nav-item'+(selected?' current':'')+'"'+(selected?' aria-current="page"':'')+'>'+icon(symbol,19)+'<span>'+pageNames[route]+'</span></a>';
  }).join('')+'</div>').join('');
  if (state.user) {
    const name = state.user.name;
    let initials = name.trim().split(/\s+/).map(part=>part[0]).slice(-2).join('');
    document.querySelector('#profile-link').innerHTML = '<span class="avatar">'+esc(initials)+'</span><span class="account-text"><strong>'+esc(name)+'</strong><small>'+(state.user.role==='teacher'?'Giảng viên':'Sinh viên')+'</small></span>'+icon('swap',15);
  }
  document.querySelector('#current-page').textContent=pageNames[current] || pageNames.overview;
  document.title=(pageNames[current] || pageNames.overview)+' · Tri Thức';
}
function documentCard(doc,{from,courseId}={}) {
  const kind = doc.subject==='Khoa học máy tính'?'ai':doc.subject==='Toán học'?'math':doc.subject==='Kinh tế'?'economics':'library-engraving';
  const saved = state.ids.includes(doc.id);
  const href = urlFor('document',{id:doc.id,from,courseId});
  const markLabel = (saved?'Bỏ lưu ':'Lưu ')+doc.title;
  return '<article class="doc-card '+kind+'"><div class="doc-art"><a class="art-link" href="'+esc(href)+'" aria-label="Đọc '+esc(doc.title)+'"><img src="/assets/'+kind+'.jpg" alt="" loading="lazy"></a><span class="doc-kind">'+icon(doc.type==='Bài giảng'?'slides':'file',13)+esc(doc.type)+'</span><button type="button" class="bookmark-button'+(saved?' marked':'')+'" data-bookmark="'+esc(doc.id)+'" aria-pressed="'+saved+'" aria-label="'+esc(markLabel)+'" title="'+esc(markLabel)+'">'+icon('bookmark',17)+'</button></div><div class="doc-info"><span class="doc-subject">'+esc(doc.subject)+'</span><h3><a href="'+esc(href)+'">'+esc(doc.title)+'</a></h3><div class="doc-meta">'+icon('file',14)+'<span>'+Number(doc.sectionCount ?? doc.sections?.length ?? 0)+' mục</span><i></i><span>'+esc(doc.courseId)+'</span></div></div></article>';
}
function toolsSection() {
  const catalog = [
    ['academic','cap','wine','Trợ lý học thuật','Hỏi đáp chuyên sâu theo môn học với trích dẫn từ tài liệu đã kiểm chứng.','Đặt câu hỏi'],
    ['learning','learning','sage','Lộ trình ôn tập','Chọn tài liệu, lên lộ trình ôn theo ngày và lưu bộ kiến thức trọng tâm.','Bắt đầu học'],
    ['library','library','gold','Trung tâm tri thức','Tìm kiếm, khám phá và tổng hợp tài liệu trong thư viện học thuật.','Khám phá kho tài liệu'],
  ];
  return '<section class="tool-section" aria-labelledby="tools-title"><div class="section-head"><h2 id="tools-title">Công cụ học thuật</h2></div><div class="tool-grid">'+catalog.map(([route,sym,theme,title,desc,action])=>'<a class="tool-card '+theme+'" href="#'+route+'"><span class="tool-symbol '+theme+'">'+icon(sym,25)+'</span><h3>'+title+'</h3><p>'+desc+'</p><span class="tool-action">'+action+icon('chevron',13)+'</span></a>').join('')+'</div></section>';
}
function shelf() {
  const docs=[...state.documents].sort((a,b)=>(featured.includes(a.id)?featured.indexOf(a.id):100)-(featured.includes(b.id)?featured.indexOf(b.id):100));
  const types=['',...new Set(docs.map(d=>d.type))];
  if (!types.includes(docType)) docType='';
  const filtered=docs.filter(d=>!docType||d.type===docType).slice(0,3);
  return '<div class="section-head"><h2 id="shelf-title">Tài liệu nổi bật</h2><a class="library-link" href="#library">Xem tất cả '+icon('chevron',14)+'</a></div><div class="topic-filters" aria-label="Lọc tài liệu nổi bật">'+types.map(t=>'<button type="button" data-type="'+esc(t)+'" aria-pressed="'+(t===docType)+'">'+esc(t==='Tài liệu tham khảo'?'Tham khảo':t||'Tất cả')+'</button>').join('')+'</div><div class="doc-grid">'+filtered.map(doc=>documentCard(doc)).join('')+'</div>';
}
function overview() {
  main.innerHTML = '<section class="hero" aria-labelledby="page-heading"><div class="hero-art" aria-hidden="true"><img src="/assets/library-engraving.jpg" alt="" fetchpriority="high"></div><div class="hero-copy"><p class="eyebrow"><span></span>TRUNG TÂM HỖ TRỢ HỌC THUẬT</p><h1 id="page-heading">Không gian học thuật</h1><p class="hero-desc">Tra cứu tài liệu, khám phá tri thức và học tập cùng trợ lý AI.</p><form id="hero-search" class="hero-search" role="search">'+icon('search',20)+'<input name="q" aria-label="Tìm kiếm tài liệu, môn học hoặc chủ đề" placeholder="Tìm tài liệu, môn học hoặc chủ đề…" autocomplete="off"><button type="submit">Tìm kiếm</button></form><div class="suggestions"><span>Gợi ý</span>'+['Trí tuệ nhân tạo','Đại số tuyến tính','Kinh tế vi mô'].map((s,i)=>'<a href="'+esc(urlFor('library',{query:i===2?'Kinh tế học vi mô':s}))+'">'+s+'</a>').join('')+'</div></div></section>'+toolsSection()+'<section class="shelf-section" id="shelf" aria-labelledby="shelf-title">'+shelf()+'</section>';
  document.querySelector('#hero-search').addEventListener('submit',e=>{
    e.preventDefault();
    navigate('library',{query:new FormData(e.currentTarget).get('q').trim()});
  });
}
const narrowScreen = window.matchMedia('(max-width:760px)');
const sidebar = document.querySelector('#sidebar');
function closeMenu() {
  const wasOpen = document.body.classList.contains('menu-open');
  document.querySelector('.workspace').inert = false;
  sidebar.inert = narrowScreen.matches;
  document.body.classList.remove('menu-open');
  document.querySelector('#mobile-scrim').hidden = true;
  document.querySelector('#menu-toggle').setAttribute('aria-expanded','false');
  if (wasOpen && narrowScreen.matches) document.querySelector('#menu-toggle').focus();
}
async function render() {
  if (!ready) return;
  let [route,query] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  let redirected = false;
  if (route==='saved') {
    route='review'; params.set('tab','wrong'); redirected=true;
  } else if (route==='learning' && (params.has('quizId') || params.has('returnId'))) {
    route='review'; redirected=true;
  } else if (route==='document' && params.get('from')==='learning' && (params.has('quizId') || params.has('returnId'))) {
    params.set('from','review'); redirected=true;
  }
  if (redirected) history.replaceState(history.state,'',urlFor(route,Object.fromEntries(params)));
  const scrollPosition = {left:window.scrollX,top:window.scrollY,behavior:'instant'};
  const materialId = route==='learning' ? params.get('materialId') : null;
  if (materialId && main.querySelector('.sx-material-paper')?.dataset.materialId===materialId) {
    // A shorter day still needs to fill the current viewport without clamping the scroll position.
    main.style.minHeight = Math.max(0,window.innerHeight-main.getBoundingClientRect().top)+'px';
  }
  if (updateScreen(main,route,Object.fromEntries(params))) {
    window.scrollTo(scrollPosition);
    return;
  }
  main.style.removeProperty('min-height');
  current = Object.hasOwn(pageNames,route)?route:'overview';
  closeMenu();
  shell();
  window.scrollTo(0,0);
  if (current === 'overview') overview();
  else await renderScreen(main,current,Object.fromEntries(params));
}
async function boot() {
  try { await refresh(); ready=true; await render(); }
  catch(err) {
    main.innerHTML='<div class="load-error"><h1>Chưa thể mở không gian học tập</h1><p>'+esc(err.message)+'</p><button id="retry" class="primary-button">Thử lại</button></div>';
    document.querySelector('#retry').onclick=boot;
  }
}
document.querySelector('#crumb-symbol').innerHTML=icon('layers',16);
document.querySelector('#menu-toggle').innerHTML=icon('menu',22);
document.querySelector('#menu-close').innerHTML=icon('x',18);
document.querySelector('#menu-close').onclick=closeMenu;
narrowScreen.addEventListener('change',closeMenu);
closeMenu();
document.querySelector('.skip').onclick=event=>{event.preventDefault();main.focus();};
document.querySelector('#integrity-open').innerHTML=icon('shield',18)+'Liêm chính học thuật';
document.querySelector('#integrity-close').innerHTML=icon('x',17);
document.querySelector('#integrity-symbol').innerHTML=icon('shield',24);
document.querySelector('#today').innerHTML=icon('calendar',16)+'<span>'+esc(new Intl.DateTimeFormat('vi-VN',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date()))+'</span>';
const panel = document.querySelector('#integrity-panel');
document.querySelector('#integrity-open').onclick=()=>{closeMenu();panel.showModal()};
for(const id of ['integrity-close','integrity-done']) document.getElementById(id).onclick=()=>panel.close();
panel.addEventListener('click',event=>{if(event.target===panel){const r=panel.getBoundingClientRect();if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) panel.close();}});
document.querySelector('#mobile-scrim').onclick=closeMenu;
document.querySelector('#menu-toggle').onclick=()=>{
  const open=document.body.classList.toggle('menu-open');
  document.querySelector('#mobile-scrim').hidden=!open;
  document.querySelector('#menu-toggle').setAttribute('aria-expanded',String(open));
  sidebar.inert=!open && narrowScreen.matches;
  document.querySelector('.workspace').inert=open;
  if(open) document.querySelector('#menu-close').focus();
};
document.addEventListener('keydown',e=>{if(e.key==='Escape') closeMenu()});
document.querySelector('#navigation').addEventListener('click',e=>{if(e.target.closest('a')) closeMenu()});
main.addEventListener('click',async event=>{
  const type=event.target.closest('[data-type]');
  if (type) {
    docType=type.dataset.type;
    document.querySelector('#shelf').innerHTML=shelf();
    [...main.querySelectorAll('[data-type]')].find(el=>el.dataset.type===docType)?.focus({preventScroll:true});
    return;
  }
  const button=event.target.closest('[data-bookmark]');
  if(!button || button.disabled) return;
  const id=button.dataset.bookmark;
  button.disabled=true;
  const saved=!state.ids.includes(id);
  try {
    const result=await api('/favorites/'+encodeURIComponent(id),{method:'PUT',body:{saved}});
    state.ids=result.ids;
    const title=state.documents.find(d=>d.id===id)?.title||'tài liệu';
    button.setAttribute('aria-pressed',String(saved));
    button.classList.toggle('marked',saved);
    button.title=(saved?'Bỏ lưu ':'Lưu ')+title;
    button.setAttribute('aria-label',button.title);
    document.dispatchEvent(new CustomEvent('favorites-changed'));
    toast(saved?'Đã lưu tài liệu trong Trung tâm tri thức.':'Đã bỏ lưu tài liệu.');
  } catch(err) {toast(err.message)} finally { button.disabled=false; }
});
configureScreens({api,navigate,documentCard,icon,escapeHtml:esc,refresh,toast,state});
window.addEventListener('hashchange',render);
shell();
boot();
