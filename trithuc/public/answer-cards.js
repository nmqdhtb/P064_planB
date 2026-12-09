const listeners = new WeakMap();
export function hintControl() {
  return '<div class="sx-card-hint"><button type="button" class="sx-btn" data-hint-toggle disabled aria-expanded="false">Xem gợi ý · đang khóa</button><div data-hint-body hidden></div></div><p class="sx-answer-state" role="status"></p>';
}
function flyToSaved(card) {
  const target = document.querySelector('#sidebar a[href="#review"]');
  const bounds = card.getBoundingClientRect(), destination = target?.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className='sx-answer-flying';ghost.setAttribute('aria-hidden','true');
  ghost.textContent=card.querySelector('legend')?.textContent || 'Câu trả lời sai';
  Object.assign(ghost.style,{left:bounds.left+'px',top:Math.max(0,bounds.top)+'px',width:Math.min(bounds.width,380)+'px'});
  document.body.append(ghost);
  const x=destination?.width ? destination.left+destination.width/2 : innerWidth-40;
  const y=destination?.width ? destination.top+destination.height/2 : 40;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { ghost.remove();return; }
  const animation=ghost.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${x-bounds.left}px,${y-Math.max(0,bounds.top)}px) scale(.08)`,opacity:.2}],{duration:850,easing:'cubic-bezier(.4,0,.2,1)'});
  animation.finished.then(()=>{ghost.remove();target?.animate([{background:'var(--green-soft)'},{background:'transparent'}],{duration:700});}).catch(()=>ghost.remove());
}
export function mountAnswerCards(root,{quizId,round=1,api,checks=[],onAnswered=()=>{}}) {
  const previous=listeners.get(root);if(previous){ root.removeEventListener('change',previous.change);root.removeEventListener('click',previous.click); }
  function apply(card,answer) {
    card.dataset.locked='true';
    card.querySelectorAll('input[type=radio]').forEach(input=>{input.checked=Number(input.value)===answer.selectedIndex;input.disabled=true;});
    const toggle=card.querySelector('[data-hint-toggle]'),body=card.querySelector('[data-hint-body]');
    toggle.disabled=answer.correct;toggle.textContent=answer.correct?'Gợi ý không cần thiết':'Xem gợi ý';
    body.textContent=answer.hint || '';
    card.classList.toggle('sx-card-wrong',!answer.correct);
    card.querySelector('.sx-answer-state').textContent=answer.correct?'Chính xác. Đáp án đã được khóa.':'Chưa đúng. Đã lưu vào Luyện tập → Câu trả lời sai. Đáp án đã khóa; bạn có thể mở gợi ý.';
  }
  checks.forEach(answer=>{const card=root.querySelector('[data-answer-card="'+answer.questionIndex+'"]');if(card)apply(card,answer);});
  const change=async event=>{
    const input=event.target.closest('input[type=radio]'),card=input?.closest('[data-answer-card]');
    if(!card||card.dataset.locked||card.dataset.saving)return;
    card.dataset.saving='true';card.querySelectorAll('input').forEach(input=>{input.disabled=true;});
    const status=card.querySelector('.sx-answer-state');status.textContent='Đang ghi nhận đáp án…';
    try {
      const response=await api('/quizzes/'+encodeURIComponent(quizId)+'/answer',{method:'POST',body:{questionIndex:Number(card.dataset.answerCard),selectedIndex:Number(input.value),round}});
      const {answer}=response;
      apply(card,answer);
      if(!answer.correct)flyToSaved(card);
      onAnswered(answer,response);
    } catch(error) {
      status.textContent=(error.message || 'Chưa lưu được đáp án.')+' Hãy chọn lại để thử lưu.';
      card.querySelectorAll('input').forEach(input=>{input.disabled=false;input.checked=false;});
    } finally {delete card.dataset.saving;}
  };
  const click=event=>{const toggle=event.target.closest('[data-hint-toggle]');if(!toggle||toggle.disabled)return;const body=toggle.closest('[data-answer-card]').querySelector('[data-hint-body]');body.hidden=!body.hidden;toggle.setAttribute('aria-expanded',String(!body.hidden));};
  root.addEventListener('change',change);root.addEventListener('click',click);listeners.set(root,{change,click});
}
