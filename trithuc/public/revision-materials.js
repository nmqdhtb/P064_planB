import {mountConceptExplainer} from './concept-explainer.js';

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
const methodLabel = material => material.method === 'prototype' ? material.lessonFormat==='prototype-v1' ? 'Bài ôn mô phỏng AI' : 'Bản mẫu' : material.method === 'generated' ? 'AI tổng hợp từ tài liệu' : 'Trích xuất từ tài liệu';
const sourceCount = material => material.sourceDocuments?.length ?? material.documentIds?.length ?? 0;
const metadata = material => [material.courseName || material.courseId, (material.dayCount ?? material.days?.length ?? 0)+' ngày',sourceCount(material)+' tài liệu nguồn',dateLabel(material.createdAt)].filter(Boolean);

export async function mountRevisionMaterials(root,{api,signal,materialId,day:initialDay,onCreated,onReadingChange,onDayChange} = {}) {
  const events = new AbortController();
  const summaries = new Map();
  const cache = new Map();
  let listRequest, detailRequest, materialController, currentPlan, loadVersion = 0;
  const alive = () => !events.signal.aborted;
  const setReading = value => onReadingChange?.(value);
  const listen = (node,type,handler) => node.addEventListener(type,handler,{signal:events.signal});
  const stopMaterial = () => { materialController?.abort(); materialController = null; currentPlan = null; };
  const stop = () => { stopMaterial(); events.abort(); listRequest?.abort(); detailRequest?.abort(); };
  if (signal?.aborted) { stop(); return {add:()=>{},open:async()=>{},showDay:()=>false}; }
  signal?.addEventListener('abort',stop,{once:true});
  root.classList.add('sx-revision-materials');
  const heading = element('header','sx-materials-heading');
  const headingCopy = element('div');
  const title = element('h2','','Tài liệu ôn');
  const count = element('span','sx-materials-count','0');
  title.append(' ',count);
  headingCopy.append(title);
  heading.append(headingCopy);
  const listArea = element('div','sx-materials-list-area');
  const listStatus = element('div','sx-materials-list-status');
  const list = element('ul','sx-materials-list');
  listArea.append(listStatus,list);
  const detail = element('div','sx-material-detail');
  detail.hidden = true;
  root.replaceChildren(heading,listArea,detail);

  function updateAddress(material = null,dayNumber) {
    const [route,query] = window.location.hash.slice(1).split('?');
    if (route !== 'learning') return;
    const params = new URLSearchParams(query);
    if (material) {
      params.set('materialId',material.id);
      if (material.courseId) params.set('courseId',material.courseId);
      if (dayNumber !== undefined) params.set('day',dayNumber); else params.delete('day');
    } else { params.delete('materialId'); params.delete('day'); }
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
    setReading(false);
    stopMaterial();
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
  function sourceLink(source,material,{section = true,day} = {}) {
    const params = new URLSearchParams({id:source.documentId,from:'learning',materialId:material.id});
    if (material.courseId) params.set('courseId',material.courseId);
    if (day !== undefined) params.set('day',day);
    if (source.version) params.set('version',source.version);
    if (section && source.sectionId) params.set('sectionId',source.sectionId);
    const label = [source.documentTitle || source.title || 'Tài liệu nguồn',section && source.sectionTitle,source.version && 'Phiên bản '+source.version].filter(Boolean).join(' · ');
    const link = element('a','sx-material-source-link',label);
    link.href = '#document?'+params;
    return link;
  }
  function renderMaterial(material,{focus = true,day:requestedDay} = {}) {
    if (!alive()) return;
    setReading(true);
    stopMaterial();
    const controller = new AbortController();
    materialController = controller;
    const isCurrent = () => alive() && !controller.signal.aborted && materialController===controller;
    const listenMaterial = (node,type,handler) => node.addEventListener(type,handler,{signal:controller.signal});
    let savedMaterial = material;
    let activeDayNumber, dayController, dayPage, pagination, activeControls;
    let saving = false, mutationStatus = '', mutationError = '';
    const days = (material.days || []).map((value,index)=>({value,number:value.day ?? index+1})).filter(item=>Number.isInteger(item.number) && item.number>0);
    controller.signal.addEventListener('abort',()=>{dayController?.abort();activeControls=null;},{once:true});
    cache.set(material.id,material);
    summaries.set(material.id,material);
    renderList();
    if (listStatus.querySelector('.sx-materials-empty')) listStatus.replaceChildren();
    listArea.hidden = true;
    detail.hidden = false;
    detail.removeAttribute('aria-busy');
    detail.replaceChildren();
    const back = action('← Tất cả tài liệu ôn','sx-btn sx-material-back');
    listenMaterial(back,'click',()=>showList({focus:true}));
    const article = element('article','sx-material-paper');
    article.dataset.materialId = material.id;
    const intro = element('header','sx-material-intro');
    intro.append(element('span','sx-material-method',methodLabel(material)));
    const planTitle = element('h3','sx-material-title',material.title || 'Tài liệu ôn');
    planTitle.tabIndex = -1;
    intro.append(planTitle,element('p','sx-material-meta',metadata(material).join(' · ')));
    const progress = element('p','sx-material-progress');
    progress.hidden = !days.length;
    intro.append(progress);
    if (material.overview) intro.append(element('p','sx-material-overview',material.overview));
    if (material.method === 'prototype') intro.append(element('p','sx-material-fallback','Nội dung minh họa theo tài liệu bạn chọn.'));
    else if (material.method !== 'generated') intro.append(element('p','sx-material-fallback','Nội dung được trích từ tài liệu nguồn.'));
    intro.append(element('p','sx-material-concept-hint','Bôi đen một thuật ngữ trong kiến thức trọng tâm, rồi chọn Giải thích khái niệm.'));
    const introSourceLinks = [];
    const sources = material.sourceDocuments || [];
    if (sources.length) {
      const disclosure = element('details','sx-material-sources');
      disclosure.append(element('summary','','Tài liệu nguồn ('+sources.length+')'));
      const sourceList = element('ul');
      for (const source of sources) {
        const row = element('li');
        const link = sourceLink(source,material,{section:false});
        introSourceLinks.push(link);
        row.append(link);
        sourceList.append(row);
      }
      disclosure.append(sourceList);
      intro.append(disclosure);
    }
    article.append(intro);
    const dayLinks = new Map();
    function dayAddress(dayNumber) {
      const params = new URLSearchParams({materialId:material.id,day:dayNumber});
      if (material.courseId) params.set('courseId',material.courseId);
      const returnId = new URLSearchParams(window.location.hash.split('?')[1]).get('studyReturnId');
      if (returnId) params.set('studyReturnId',returnId);
      return '#learning?'+params;
    }
    function dayLink(dayNumber,label,className = 'sx-material-day-button',eventSignal = controller.signal) {
      const link = element('a',className,label);
      link.href = dayAddress(dayNumber);
      link.addEventListener('click',event=>{
        if (!onDayChange || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onDayChange(savedMaterial,dayNumber);
      },{signal:eventSignal});
      return link;
    }
    if (days.length) {
      const dayNav = element('nav','sx-material-day-nav');
      dayNav.setAttribute('aria-label','Các ngày ôn tập');
      for (const item of days) {
        const link = dayLink(item.number,'Ngày '+item.number);
        const check = element('span','sx-material-day-check','✓');
        check.setAttribute('aria-hidden','true');
        link.append(check);
        dayLinks.set(item.number,link);
        dayNav.append(link);
      }
      article.append(dayNav);
    }
    function completedDaySet() {
      return new Set(Array.isArray(savedMaterial.completedDays) ? savedMaterial.completedDays : []);
    }
    function allDaysCompleted() {
      const completed = completedDaySet();
      return days.length>0 && days.every(item=>completed.has(item.number));
    }
    function updatePlanUi() {
      const completed = completedDaySet();
      progress.textContent = 'Đã học xong '+days.filter(item=>completed.has(item.number)).length+'/'+days.length+' ngày';
      for (const [dayNumber,link] of dayLinks) {
        const done = completed.has(dayNumber);
        link.classList.toggle('is-completed',done);
        link.setAttribute('aria-label','Ngày '+dayNumber+(done ? ', đã học xong' : ''));
        if (dayNumber===activeDayNumber) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
        link.href = dayAddress(dayNumber);
      }
      for (const link of introSourceLinks) {
        const params = new URLSearchParams(link.hash.split('?')[1]);
        if (activeDayNumber !== undefined) params.set('day',activeDayNumber); else params.delete('day');
        link.href = '#document?'+params;
      }
      activeControls?.update();
    }
    async function saveCompletion(dayNumber,button) {
      if (saving || !isCurrent()) return;
      const restoreFocus = document.activeElement===button;
      const completed = !completedDaySet().has(dayNumber);
      saving = true; mutationError = ''; mutationStatus = 'Đang lưu trạng thái ngày ôn…';
      updatePlanUi();
      try {
        const response = await api('/revision-materials/'+encodeURIComponent(material.id)+'/days/'+dayNumber,{
          method:'PUT',body:{completed},signal:controller.signal
        });
        if (!isCurrent()) return;
        if (response.material?.id!==material.id) throw new Error('Chưa nhận được trạng thái đã lưu. Vui lòng thử lại.');
        savedMaterial = response.material;
        cache.set(material.id,savedMaterial);
        summaries.set(material.id,savedMaterial);
        renderList();
        mutationStatus = completed ? 'Đã lưu ngày '+dayNumber+' học xong.' : 'Đã bỏ đánh dấu ngày '+dayNumber+'.';
      } catch (error) {
        if (!isCurrent()) return;
        mutationStatus = ''; mutationError = error.message || 'Chưa lưu được trạng thái ngày ôn. Vui lòng thử lại.';
      } finally {
        if (isCurrent()) {
          saving = false; updatePlanUi();
          if (restoreFocus && button.isConnected && document.activeElement===document.body) button.focus({preventScroll:true});
        }
      }
    }
    async function deleteMaterial(button) {
      if (saving || !isCurrent() || !allDaysCompleted()) return;
      const restoreFocus = document.activeElement===button;
      saving = true; mutationError = ''; mutationStatus = 'Đang xóa lộ trình…';
      updatePlanUi();
      try {
        const response = await api('/revision-materials/'+encodeURIComponent(material.id),{method:'DELETE',signal:controller.signal});
        if (!isCurrent()) return;
        if (!response.deleted || response.id!==material.id) throw new Error('Chưa xóa được lộ trình. Vui lòng thử lại.');
        summaries.delete(material.id);
        cache.delete(material.id);
        renderList();
        const notice = element('p','sx-material-list-notice','Đã xóa lộ trình.');
        notice.setAttribute('role','status');
        listStatus.replaceChildren(notice);
        if (!summaries.size) listStatus.append(element('p','sx-materials-empty','Chưa có tài liệu ôn. Chọn môn và tài liệu ở phía trên để tạo tài liệu ôn đầu tiên.'));
        showList({focus:true});
      } catch (error) {
        if (!isCurrent()) return;
        mutationStatus = ''; mutationError = error.message || 'Chưa xóa được lộ trình. Vui lòng thử lại.';
      } finally {
        if (isCurrent()) {
          saving = false; updatePlanUi();
          if (restoreFocus && button.isConnected && document.activeElement===document.body) button.focus({preventScroll:true});
        }
      }
    }
    function renderDay(rawDay) {
      if (!isCurrent() || !days.length) return false;
      const selectedDay = days.find(item=>item.number===Number(rawDay)) || days[0];
      const dayNumber = selectedDay.number;
      updateAddress(savedMaterial,dayNumber);
      if (activeDayNumber===dayNumber && dayPage) { updatePlanUi(); return true; }
      const focused = document.activeElement;
      const restoreFocus = dayPage?.contains(focused) || pagination?.contains(focused);
      const nextController = new AbortController();
      const listenDay = (node,type,handler) => node.addEventListener(type,handler,{signal:nextController.signal});
      const day = selectedDay.value;
      const page = element('section','sx-material-day');
      page.id = 'sx-material-day-'+dayNumber;
      page.dataset.day = String(dayNumber);
      const dayHeading = element('header','sx-material-day-heading');
      const dayLabels = element('div','sx-material-day-labels');
      dayLabels.append(element('span','sx-material-day-number','Ngày '+dayNumber));
      const phases = {learn:'Học kiến thức',recall:'Tự nhớ lại',apply:'Vận dụng',review:'Củng cố'};
      if (phases[day.phase]) dayLabels.append(element('span','sx-material-day-phase',phases[day.phase]));
      dayHeading.append(dayLabels,element('h4','',day.title || 'Nội dung ôn tập'));
      page.append(dayHeading);
      const body = element('div','sx-material-day-body');
      const conceptSections = [];
      const topicLocations = new Map();
      const objectives = Array.isArray(day.objectives) ? day.objectives : [];
      const examples = Array.isArray(day.examples) ? day.examples : [];
      const selfCheck = Array.isArray(day.selfCheck) ? day.selfCheck.filter(item=>typeof item?.question==='string' && item.question.trim()) : [];
      const takeaways = Array.isArray(day.takeaways) ? day.takeaways : [];
      const richLesson = Boolean(objectives.length || examples.length || selfCheck.length || takeaways.length);
      function lessonSection(label,className) {
        const section = element('section','sx-material-lesson '+className);
        section.append(element('h5','sx-material-lesson-heading',label));
        return section;
      }
      if (day.overview) body.append(element('p','sx-material-day-overview',day.overview));
      if (objectives.length) {
        const section = lessonSection('Mục tiêu hôm nay','sx-material-objectives');
        const list = element('ul');
        for (const objective of objectives) list.append(element('li','',objective));
        section.append(list);
        body.append(section);
      }
      const core = richLesson ? lessonSection('Kiến thức trọng tâm','sx-material-core') : body;
      for (const [topicIndex,topic] of (day.topics || []).entries()) {
        const sectionId = 'day-'+dayNumber+'-topic-'+topicIndex;
        const section = element('section','sx-material-topic');
        section.dataset.conceptSection = sectionId;
        section.tabIndex = -1;
        section.append(element(richLesson?'h6':'h5','',topic.title || 'Kiến thức cần nhớ'),element('p','sx-material-topic-content',topic.content));
        conceptSections.push({id:sectionId,title:'Ngày '+dayNumber+' · '+(topic.title || 'Kiến thức cần nhớ'),text:topic.content});
        topicLocations.set(sectionId,{day:dayNumber,topicIndex});
        if (topic.source?.documentId) {
          const citation = element('div','sx-material-citation');
          citation.append(sourceLink(topic.source,material,{day:dayNumber}));
          if (topic.source.quote) {
            const excerpt = element('details','sx-material-excerpt');
            excerpt.append(element('summary','','Xem đoạn nguồn'));
            excerpt.append(element('blockquote','',topic.source.quote));
            citation.append(excerpt);
          }
          section.append(citation);
        }
        core.append(section);
      }
      if (richLesson) body.append(core);
      if (examples.length) {
        const section = lessonSection('Ví dụ minh họa','sx-material-examples');
        const list = element('div','sx-material-example-list');
        for (const [index,example] of examples.entries()) {
          const card = element('article','sx-material-example');
          card.append(element('h6','',example.title || 'Ví dụ '+(index+1)),element('p','',example.content));
          list.append(card);
        }
        section.append(list);
        body.append(section);
      }
      if (selfCheck.length) {
        const section = lessonSection('Tự kiểm tra','sx-material-self-check');
        const list = element('ol','sx-material-check-list');
        for (const [index,item] of selfCheck.entries()) {
          const card = element('li','sx-material-check');
          card.append(element('h6','','Câu '+(index+1)),element('p','sx-material-check-question',item.question));
          if (item.hint) {
            const hint = element('details','sx-material-check-help');
            hint.append(element('summary','','Xem gợi ý'),element('p','',item.hint));
            card.append(hint);
          }
          if (item.answer) {
            const answer = element('details','sx-material-check-help sx-material-check-answer');
            answer.append(element('summary','','Xem đáp án'),element('p','',item.answer));
            card.append(answer);
          }
          list.append(card);
        }
        section.append(list);
        body.append(section);
      } else if (day.practice?.length) {
        const practice = element('section','sx-material-practice');
        practice.append(element('h5','','Tự luyện trong ngày'));
        const prompts = element('ol');
        for (const prompt of day.practice) prompts.append(element('li','',prompt));
        practice.append(prompts);
        body.append(practice);
      }
      if (takeaways.length) {
        const section = lessonSection('Chốt kiến thức','sx-material-takeaways');
        const list = element('ul');
        for (const takeaway of takeaways) list.append(element('li','',takeaway));
        section.append(list);
        body.append(section);
      }
      page.append(body);
      const completion = element('section','sx-material-completion');
      completion.setAttribute('aria-label','Hoàn thành ngày ôn');
      const completionActions = element('div','sx-material-completion-actions');
      const completeButton = action('Đánh dấu đã học xong','sx-btn sx-material-complete');
      const deleteButton = action('Xóa lộ trình','sx-btn sx-material-delete');
      completionActions.append(completeButton,deleteButton);
      const completionHelp = element('p','sx-material-completion-help','Bấm lại để bỏ đánh dấu ngày này khi bạn muốn học lại.');
      const completionStatus = element('p','sx-material-completion-status');
      completionStatus.setAttribute('role','status');
      const completionError = element('p','sx-error');
      completionError.setAttribute('role','alert');
      completion.append(completionActions,completionHelp,completionStatus,completionError);
      page.append(completion);
      listenDay(completeButton,'click',()=>saveCompletion(dayNumber,completeButton));
      listenDay(deleteButton,'click',()=>deleteMaterial(deleteButton));
      let nextPagination;
      const activeIndex = days.indexOf(selectedDay);
      if (days.length>1) {
        nextPagination = element('nav','sx-material-day-pagination');
        nextPagination.setAttribute('aria-label','Chuyển ngày ôn');
        if (activeIndex>0) nextPagination.append(dayLink(days[activeIndex-1].number,'← Ngày trước','sx-btn sx-material-day-direction',nextController.signal));
        if (activeIndex<days.length-1) nextPagination.append(dayLink(days[activeIndex+1].number,'Ngày tiếp theo →','sx-btn sx-material-day-direction sx-material-day-next',nextController.signal));
      }
      dayController?.abort();
      dayController = nextController;
      if (dayPage) dayPage.replaceWith(page); else article.append(page);
      if (pagination) {
        if (nextPagination) pagination.replaceWith(nextPagination); else pagination.remove();
      } else if (nextPagination) article.append(nextPagination);
      dayPage = page; pagination = nextPagination; activeDayNumber = dayNumber;
      if (!saving) { mutationStatus = ''; mutationError = ''; }
      activeControls = {update:()=>{
        const done = completedDaySet().has(dayNumber);
        completeButton.textContent = done ? 'Đã học xong' : 'Đánh dấu đã học xong';
        completeButton.setAttribute('aria-pressed',String(done));
        completeButton.disabled = saving;
        deleteButton.hidden = !allDaysCompleted();
        deleteButton.disabled = saving;
        completion.setAttribute('aria-busy',String(saving));
        completionStatus.textContent = mutationStatus;
        completionError.textContent = mutationError;
        completionError.hidden = !mutationError;
      }};
      updatePlanUi();
      mountConceptExplainer(page,{
        doc:{id:material.id,title:material.title,version:1,sections:conceptSections},api,
        signal:nextController.signal,stopOnHashChange:false,
        requestExplanation:({sectionId,concept,signal:requestSignal})=>{
          const location = topicLocations.get(sectionId);
          if (!location) throw new Error('Không tìm thấy kiến thức trọng tâm đã chọn.');
          return api('/revision-materials/'+encodeURIComponent(material.id)+'/explain',{
            method:'POST',body:{...location,concept},signal:requestSignal
          });
        }
      });
      if (restoreFocus) dayLinks.get(dayNumber)?.focus({preventScroll:true});
      return true;
    }
    detail.append(back,article);
    currentPlan = {id:material.id,article,isCurrent,renderDay};
    if (!renderDay(requestedDay)) {
      article.append(element('p','sx-material-no-days','Tài liệu ôn này chưa có nội dung theo ngày.'));
      updateAddress(material); updatePlanUi();
    }
    if (focus) {
      planTitle.focus({preventScroll:true});
      detail.scrollIntoView({block:'start',behavior:'instant'});
    }
  }
  function showDay(id,day) {
    if (!currentPlan || currentPlan.id!==id || !cache.has(id) || !currentPlan.isCurrent() || detail.hidden || !currentPlan.article.isConnected || !detail.contains(currentPlan.article)) return false;
    return currentPlan.renderDay(day);
  }
  async function open(id,{focus = true,day:requestedDay} = {}) {
    if (!alive() || !id) return;
    setReading(true);
    stopMaterial();
    detailRequest?.abort();
    const version = ++loadVersion;
    if (cache.has(id)) { renderMaterial(cache.get(id),{focus,day:requestedDay}); return; }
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
      renderMaterial(material,{focus,day:requestedDay});
    } catch (error) {
      if (!alive() || request.signal.aborted || version!==loadVersion) return;
      setReading(false);
      detail.removeAttribute('aria-busy');
      const message = element('p','sx-error',error.message || 'Chưa thể mở tài liệu ôn. Các tài liệu đã lưu vẫn ở bên trên.');
      message.setAttribute('role','alert');
      const retry = action('Thử mở lại');
      listen(retry,'click',()=>open(id,{day:requestedDay}));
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
  if (materialId && alive()) await open(materialId,{focus:false,day:initialDay});
  return {add,open,showDay};
}
