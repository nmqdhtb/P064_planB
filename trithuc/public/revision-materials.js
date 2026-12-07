const dateLabel = value => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat('vi-VN',{day:'numeric',month:'numeric',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'}).format(date)
    : '';
};
const element = (tag,className,text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
};
const action = (label,className = 'sx-btn') => {
  const button = element('button',className,label);
  button.type = 'button';
  return button;
};
const methodLabel = material => material.method === 'prototype' ? 'Bản mẫu' : material.method === 'generated' ? 'AI tổng hợp từ tài liệu' : 'Trích xuất từ tài liệu';
const sourceCount = material => material.sourceDocuments?.length ?? material.documentIds?.length ?? 0;
const metadata = material => [material.courseName || material.courseId, (material.dayCount ?? material.days?.length ?? 0)+' ngày',sourceCount(material)+' tài liệu nguồn',dateLabel(material.createdAt)].filter(Boolean);

export async function mountRevisionMaterials(root,{api,signal,materialId,onCreated} = {}) {
  const events = new AbortController();
  const summaries = new Map();
  const cache = new Map();
  let listRequest, detailRequest, loadVersion = 0;
  const alive = () => !events.signal.aborted;
  const listen = (node,type,handler) => node.addEventListener(type,handler,{signal:events.signal});
  const stop = () => { events.abort(); listRequest?.abort(); detailRequest?.abort(); };
  if (signal?.aborted) { stop(); return {add:()=>{},open:async()=>{}}; }
  signal?.addEventListener('abort',stop,{once:true});
  root.classList.add('sx-revision-materials');
  const heading = element('header','sx-materials-heading');
  const headingCopy = element('div');
  const title = element('h2','','Tài liệu ôn');
  const count = element('span','sx-materials-count','0');
  title.append(' ',count);
  headingCopy.append(title,element('p','','Các tài liệu ôn đã lưu, được sắp xếp theo từng ngày học.'));
  heading.append(headingCopy);
  const listArea = element('div','sx-materials-list-area');
  const listStatus = element('div','sx-materials-list-status');
  const list = element('ul','sx-materials-list');
  listArea.append(listStatus,list);
  const detail = element('div','sx-material-detail');
  detail.hidden = true;
  root.replaceChildren(heading,listArea,detail);

  function updateAddress(material = null) {
    const [route,query] = window.location.hash.slice(1).split('?');
    if (route !== 'learning') return;
    const params = new URLSearchParams(query);
    if (material) {
      params.set('materialId',material.id);
      if (material.courseId) params.set('courseId',material.courseId);
    } else params.delete('materialId');
    window.history.replaceState(window.history.state,'','#learning'+(params.size ? '?'+params : ''));
  }
  function renderList() {
    count.textContent = String(summaries.size);
    list.replaceChildren();
    const items = [...summaries.values()].sort((a,b) => (Date.parse(b.createdAt) || 0)-(Date.parse(a.createdAt) || 0));
    for (const item of items) {
      const row = element('li');
      const button = action('','sx-material-card');
      button.dataset.materialId = item.id;
      button.append(element('span','sx-material-card-method',methodLabel(item)),element('strong','sx-material-card-title',item.title || 'Tài liệu ôn '+(item.courseName || item.courseId || '')));
      button.append(element('span','sx-material-card-meta',metadata(item).join(' · ')));
      if (item.overview) button.append(element('span','sx-material-card-overview',item.overview));
      button.append(element('span','sx-material-card-action','Mở tài liệu ôn →'));
      row.append(button);
      list.append(row);
    }
  }
  function showList({focus = false} = {}) {
    detailRequest?.abort();
    ++loadVersion;
    detail.hidden = true;
    detail.replaceChildren();
    listArea.hidden = false;
    updateAddress();
    if (focus) {
      title.tabIndex = -1;
      title.focus({preventScroll:true});
      title.scrollIntoView({block:'start',behavior:'instant'});
    }
  }
  function sourceLink(source,material,{section = true} = {}) {
    const params = new URLSearchParams({id:source.documentId,from:'learning',materialId:material.id});
    if (material.courseId) params.set('courseId',material.courseId);
    if (source.version) params.set('version',source.version);
    if (section && source.sectionId) params.set('sectionId',source.sectionId);
    const label = [source.documentTitle || source.title || 'Tài liệu nguồn',section && source.sectionTitle,source.version && 'Phiên bản '+source.version].filter(Boolean).join(' · ');
    const link = element('a','sx-material-source-link',label);
    link.href = '#document?'+params;
    return link;
  }
  function renderMaterial(material,{focus = true} = {}) {
    if (!alive()) return;
    cache.set(material.id,material);
    summaries.set(material.id,material);
    renderList();
    if (listStatus.querySelector('.sx-materials-empty')) listStatus.replaceChildren();
    listArea.hidden = true;
    detail.hidden = false;
    detail.removeAttribute('aria-busy');
    detail.replaceChildren();
    const back = action('← Tất cả tài liệu ôn','sx-btn sx-material-back');
    listen(back,'click',()=>showList({focus:true}));
    const article = element('article','sx-material-paper');
    const intro = element('header','sx-material-intro');
    intro.append(element('span','sx-material-method',methodLabel(material)));
    const planTitle = element('h3','sx-material-title',material.title || 'Tài liệu ôn');
    planTitle.tabIndex = -1;
    intro.append(planTitle,element('p','sx-material-meta',metadata(material).join(' · ')));
    if (material.overview) intro.append(element('p','sx-material-overview',material.overview));
    if (material.method === 'prototype') intro.append(element('p','sx-material-fallback','Nội dung minh họa theo tài liệu bạn chọn.'));
    else if (material.method !== 'generated') intro.append(element('p','sx-material-fallback','Nội dung được trích từ tài liệu nguồn.'));
    const sources = material.sourceDocuments || [];
    if (sources.length) {
      const disclosure = element('details','sx-material-sources');
      disclosure.append(element('summary','','Tài liệu nguồn ('+sources.length+')'));
      const sourceList = element('ul');
      for (const source of sources) {
        const row = element('li');
        row.append(sourceLink(source,material,{section:false}));
        sourceList.append(row);
      }
      disclosure.append(sourceList);
      intro.append(disclosure);
    }
    article.append(intro);
    const days = material.days || [];
    if (days.length) {
      const dayNav = element('nav','sx-material-day-nav');
      dayNav.setAttribute('aria-label','Các ngày ôn tập');
      const dayList = element('div','sx-material-days');
      const dayButtons = [];
      days.forEach((day,index)=>{
        const dayNumber = day.day ?? index+1;
        const disclosure = element('details','sx-material-day');
        disclosure.id = 'sx-material-day-'+index;
        disclosure.open = index===0;
        const summary = element('summary');
        summary.append(element('span','sx-material-day-number','Ngày '+dayNumber),element('strong','',day.title || 'Nội dung ôn tập'));
        disclosure.append(summary);
        const body = element('div','sx-material-day-body');
        if (day.overview) body.append(element('p','sx-material-day-overview',day.overview));
        for (const topic of day.topics || []) {
          const section = element('section','sx-material-topic');
          section.append(element('h4','',topic.title || 'Kiến thức cần nhớ'),element('p','sx-material-topic-content',topic.content));
          if (topic.source?.documentId) {
            const citation = element('div','sx-material-citation');
            citation.append(sourceLink(topic.source,material));
            if (topic.source.quote) {
              const excerpt = element('details','sx-material-excerpt');
              excerpt.append(element('summary','','Xem đoạn nguồn'));
              excerpt.append(element('blockquote','',topic.source.quote));
              citation.append(excerpt);
            }
            section.append(citation);
          }
          body.append(section);
        }
        if (day.practice?.length) {
          const practice = element('section','sx-material-practice');
          practice.append(element('h4','','Tự luyện trong ngày'));
          const prompts = element('ol');
          for (const prompt of day.practice) prompts.append(element('li','',prompt));
          practice.append(prompts);
          body.append(practice);
        }
        disclosure.append(body);
        dayList.append(disclosure);
        const button = action('Ngày '+dayNumber,'sx-material-day-button');
        button.setAttribute('aria-controls',disclosure.id);
        button.setAttribute('aria-expanded',String(disclosure.open));
        if (index===0) button.setAttribute('aria-current','step');
        listen(button,'click',()=>{
          disclosure.open = true;
          dayButtons.forEach(item=>item.removeAttribute('aria-current'));
          button.setAttribute('aria-current','step');
          summary.focus({preventScroll:true});
          disclosure.scrollIntoView({block:'start',behavior:'instant'});
        });
        listen(disclosure,'toggle',()=>{
          button.setAttribute('aria-expanded',String(disclosure.open));
          if (disclosure.open) {
            dayButtons.forEach(item=>item.removeAttribute('aria-current'));
            button.setAttribute('aria-current','step');
          } else button.removeAttribute('aria-current');
        });
        dayButtons.push(button);
        dayNav.append(button);
      });
      article.append(dayNav,dayList);
    } else article.append(element('p','sx-material-no-days','Tài liệu ôn này chưa có nội dung theo ngày.'));
    detail.append(back,article);
    updateAddress(material);
    if (focus) {
      planTitle.focus({preventScroll:true});
      detail.scrollIntoView({block:'start',behavior:'instant'});
    }
  }
  async function open(id,{focus = true} = {}) {
    if (!alive() || !id) return;
    detailRequest?.abort();
    const version = ++loadVersion;
    if (cache.has(id)) { renderMaterial(cache.get(id),{focus}); return; }
    const request = new AbortController();
    detailRequest = request;
    listArea.hidden = false;
    detail.hidden = false;
    detail.setAttribute('aria-busy','true');
    const loading = element('p','sx-material-loading','Đang mở tài liệu ôn…');
    loading.setAttribute('role','status');
    detail.replaceChildren(loading);
    try {
      const {material} = await api('/revision-materials/'+encodeURIComponent(id),{signal:request.signal});
      if (!alive() || request.signal.aborted || version!==loadVersion) return;
      renderMaterial(material,{focus});
    } catch (error) {
      if (!alive() || request.signal.aborted || version!==loadVersion) return;
      detail.removeAttribute('aria-busy');
      const message = element('p','sx-error',error.message || 'Chưa thể mở tài liệu ôn. Các tài liệu đã lưu vẫn ở bên trên.');
      message.setAttribute('role','alert');
      const retry = action('Thử mở lại');
      listen(retry,'click',()=>open(id));
      const back = action('Quay lại danh sách');
      listen(back,'click',()=>showList({focus:true}));
      const actions = element('div','sx-material-error-actions');
      actions.append(retry,back);
      detail.replaceChildren(message,actions);
    }
  }
  async function loadList() {
    listRequest?.abort();
    const request = new AbortController();
    listRequest = request;
    const loading = element('p','sx-material-loading','Đang tải tài liệu ôn…');
    loading.setAttribute('role','status');
    listStatus.replaceChildren(loading);
    try {
      const {items} = await api('/revision-materials',{signal:request.signal});
      if (!alive() || request.signal.aborted) return;
      for (const item of items || []) if (!summaries.has(item.id)) summaries.set(item.id,item);
      renderList();
      listStatus.replaceChildren();
      if (!summaries.size) listStatus.append(element('p','sx-materials-empty','Chưa có tài liệu ôn. Chọn môn và tài liệu ở phía trên để tạo tài liệu ôn đầu tiên.'));
    } catch (error) {
      if (!alive() || request.signal.aborted) return;
      const message = element('p','sx-error',error.message || 'Chưa thể tải danh sách tài liệu ôn.');
      message.setAttribute('role','alert');
      const retry = action('Tải lại danh sách');
      listen(retry,'click',loadList);
      listStatus.replaceChildren(message,retry);
    }
  }
  function add(material) {
    if (!alive() || !material?.id) return;
    detailRequest?.abort();
    ++loadVersion;
    listStatus.replaceChildren();
    renderMaterial(material);
    onCreated?.(material);
  }
  listen(list,'click',event=>{
    const button = event.target.closest('[data-material-id]');
    if (button && list.contains(button)) open(button.dataset.materialId);
  });
  await loadList();
  if (materialId && alive()) await open(materialId,{focus:false});
  return {add,open};
}
