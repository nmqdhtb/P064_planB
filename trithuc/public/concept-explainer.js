import {icon} from './icons.js';

export function mountConceptExplainer(view,{doc,api,signal,requestExplanation,stopOnHashChange = true}) {
  if (signal.aborted) return;
  const events = new AbortController();
  const listen = (target,type,handler,options={}) => target.addEventListener(type,handler,{...options,signal:events.signal});
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'sx-btn sx-primary sx-concept-trigger';
  trigger.hidden = true;
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-controls','sx-concept-dialog');
  trigger.innerHTML = icon('sparkles',17)+'Giải thích khái niệm';
  const dialog = document.createElement('dialog');
  dialog.id = 'sx-concept-dialog';
  dialog.className = 'sx-concept-dialog';
  dialog.setAttribute('aria-labelledby','sx-concept-title');
  dialog.innerHTML = '<header class="sx-concept-header"><span class="sx-concept-byline">'+icon('learning',19)+'Lộ trình ôn tập</span><button type="button" class="sx-btn sx-concept-close" aria-label="Đóng giải thích" autofocus>'+icon('x',18)+'</button></header><h2 id="sx-concept-title"></h2><div class="sx-concept-body" aria-live="polite" aria-atomic="true"></div><footer class="sx-concept-footer"></footer>';
  view.append(trigger,dialog);
  const title = dialog.querySelector('h2');
  const body = dialog.querySelector('.sx-concept-body');
  const footer = dialog.querySelector('footer');
  let selected = null, origin = null, request = null, frame = 0, activating = false;

  function hide() { trigger.hidden = true; }
  function position() {
    if (!selected || dialog.open || !view.isConnected) return hide();
    const rect = selected.range.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
    const width = viewport?.width || window.innerWidth, height = viewport?.height || window.innerHeight;
    if (!rect.width || !rect.height || rect.bottom < top || rect.top > top+height || rect.right < left || rect.left > left+width) return hide();
    trigger.hidden = false;
    const size = trigger.getBoundingClientRect();
    trigger.style.left = Math.max(left+8,Math.min(rect.left+rect.width/2-size.width/2,left+width-size.width-8))+'px';
    const above = rect.top-size.height-10;
    trigger.style.top = Math.max(top+8,Math.min(above >= top+8 ? above : rect.bottom+10,top+height-size.height-8))+'px';
  }
  function selectionChanged() {
    if (dialog.open || activating || document.activeElement===trigger) return;
    const selection = window.getSelection();
    selected = null;
    if (!selection || selection.isCollapsed || selection.rangeCount!==1) return hide();
    const range = selection.getRangeAt(0);
    const element = node => node.nodeType===Node.ELEMENT_NODE ? node : node.parentElement;
    const start = element(range.startContainer)?.closest('[data-concept-section]');
    const end = element(range.endContainer)?.closest('[data-concept-section]');
    const concept = selection.toString().trim().replace(/\s+/g,' ');
    if (!start || start!==end || !view.contains(start) || !concept || concept.length>200) return hide();
    const section = doc.sections.find(section=>section.id===start.dataset.conceptSection);
    const normalize = text => text.normalize('NFC').replace(/\s+/g,' ').trim().toLocaleLowerCase('vi');
    if (!section || !normalize([section.title,section.text,section.exercise].filter(Boolean).join('\n')).includes(normalize(concept))) return hide();
    selected = {concept,sectionId:start.dataset.conceptSection,range:range.cloneRange(),element:start};
    position();
  }
  function scheduleSelection() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(selectionChanged);
  }
  async function explain() {
    activating = false;
    if (!selected || signal.aborted) return;
    const choice = selected;
    origin = choice.element;
    hide();
    title.textContent = choice.concept;
    footer.textContent = doc.title+' · '+doc.sections.find(section=>section.id===choice.sectionId).title+' · Phiên bản '+doc.version;
    body.innerHTML = '<p class="sx-concept-loading" role="status">Đang chuẩn bị giải thích…</p>';
    body.setAttribute('aria-busy','true');
    dialog.showModal();
    await load(choice);
  }
  async function load(choice) {
    request?.abort();
    const pending = new AbortController();
    request = pending;
    body.setAttribute('aria-busy','true');
    try {
      const result = await (requestExplanation
        ? requestExplanation({sectionId:choice.sectionId,concept:choice.concept,signal:pending.signal})
        : api('/concepts/explain',{method:'POST',body:{documentId:doc.id,sectionId:choice.sectionId,version:doc.version,concept:choice.concept},signal:pending.signal}));
      if (pending.signal.aborted || !dialog.open || events.signal.aborted || request!==pending) return;
      const label = document.createElement('p');
      label.className = 'sx-concept-method';
      label.textContent = result.method==='generated' ? 'AI giải thích từ tài liệu' : result.prototype ? 'Bản mẫu · Trích từ tài liệu' : 'Trích nguyên văn từ tài liệu';
      const explanation = document.createElement('p');
      explanation.className = 'sx-concept-explanation';
      explanation.textContent = result.explanation;
      body.replaceChildren(label,explanation);
    } catch (error) {
      if (pending.signal.aborted || !dialog.open || events.signal.aborted || request!==pending) return;
      const message = document.createElement('p');
      message.className = 'sx-error';
      message.setAttribute('role','alert');
      message.textContent = error.message || 'Chưa thể giải thích khái niệm. Vui lòng thử lại.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'sx-btn';
      retry.textContent = 'Thử lại';
      listen(retry,'click',()=>{
        body.innerHTML = '<p class="sx-concept-loading" role="status">Đang chuẩn bị giải thích…</p>';
        load(choice);
      });
      body.replaceChildren(message,retry);
    } finally {
      if (request===pending) body.removeAttribute('aria-busy');
    }
  }
  function stop() {
    request?.abort();
    cancelAnimationFrame(frame);
    events.abort();
    if (dialog.open) dialog.close();
    trigger.remove();
    dialog.remove();
  }
  listen(document,'selectionchange',scheduleSelection);
  listen(document,'pointerup',()=>{activating=false;scheduleSelection();});
  listen(document,'pointercancel',()=>{activating=false;scheduleSelection();});
  listen(trigger,'pointerdown',event=>{activating=true;event.preventDefault();});
  listen(trigger,'click',explain);
  listen(window,'scroll',position,{capture:true,passive:true});
  listen(window,'resize',position);
  if (window.visualViewport) {
    listen(window.visualViewport,'resize',position);
    listen(window.visualViewport,'scroll',position);
  }
  listen(document,'keydown',event=>{if(event.key==='Escape' && !dialog.open){selected=null;hide();}});
  listen(dialog.querySelector('.sx-concept-close'),'click',()=>dialog.close());
  listen(dialog,'click',event=>{
    if (event.target!==dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) dialog.close();
  });
  listen(dialog,'close',()=>{
    request?.abort();
    selected = null;
    hide();
    if (origin?.isConnected && !events.signal.aborted) origin.focus({preventScroll:true});
  });
  signal.addEventListener('abort',stop,{once:true});
  if (stopOnHashChange) listen(window,'hashchange',stop,{once:true});
}
