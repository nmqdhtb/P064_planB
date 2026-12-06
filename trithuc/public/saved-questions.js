const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const trash='<svg aria-hidden="true" width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
export function mountSavedQuestions(root,{items,achievement=0,api}) {
 let started=false;
 const answered=new Set();
 root.innerHTML='<header class="sx-retry-heading"><div><h2>Câu trả lời sai <small data-wrong-count>'+items.length+'</small></h2><p>Mỗi câu chỉ trả lời một lần trong lượt ôn. Câu sai sẽ giữ lại cho lần sau.</p><button type="button" class="sx-btn sx-primary" data-retry-all'+(!items.length?' disabled':'')+'>Làm lại các câu sai</button></div><div class="sx-trash-board" role="status" aria-label="Thành tích loại bỏ câu sai">'+trash+'<strong data-trash-count>'+achievement+'</strong><span>Câu đã loại bỏ</span><b class="sx-trash-plus" aria-hidden="true"></b></div></header><div class="sx-retry-list">'+items.map((item,index)=>'<fieldset class="sx-quiz-question sx-retry-card" data-retry-card="'+index+'"><legend><span>'+esc(item.courseName)+' · Câu '+(index+1)+'</span>'+esc(item.prompt)+'</legend><div class="sx-card-hint"><button type="button" class="sx-btn" data-retry-hint aria-expanded="false">Xem gợi ý</button><div data-retry-help hidden>'+esc(item.explanation)+'</div></div><div class="sx-quiz-options">'+item.options.map((option,choice)=>'<label class="sx-quiz-option"><input type="radio" name="saved-q'+index+'" value="'+choice+'" disabled'+((item.retrySelectedIndex??item.selectedIndex)===choice?' checked':'')+'><b>'+String.fromCharCode(65+choice)+'</b><span>'+esc(option)+'</span></label>').join('')+'</div><p class="sx-answer-state" role="status">Câu trả lời trước chưa đúng. Bấm “Làm lại các câu sai” để bắt đầu lượt ôn.</p></fieldset>').join('')+'</div><p class="sx-retry-empty"'+(items.length?' hidden':'')+'>Không còn câu sai cần ôn. Những câu mới trả lời sai sẽ xuất hiện ở đây.</p>';
 function reset(card) {
  if(card.dataset.saving||card.dataset.resolved)return;
  card.querySelectorAll('input').forEach(input=>{input.disabled=false;input.checked=false;});
  const hint=card.querySelector('[data-retry-hint]');hint.disabled=true;hint.textContent='Xem gợi ý · đang khóa';hint.setAttribute('aria-expanded','false');
  card.querySelector('[data-retry-help]').hidden=true;
  card.querySelector('.sx-answer-state').textContent='Chọn một đáp án. Trả lời đúng sẽ loại câu này vào thùng rác.';
 }
 root.addEventListener('click',event=>{
  if(event.target.closest('[data-retry-all]')) {if(started)return;started=true;const button=root.querySelector('[data-retry-all]');button.disabled=true;button.textContent='Đang ôn · mỗi câu một lần';root.querySelectorAll('[data-retry-card]').forEach(reset);return;}
  const card=event.target.closest('[data-retry-card]');if(!card)return;
  const hint=event.target.closest('[data-retry-hint]');
  if(hint&&!hint.disabled){const help=card.querySelector('[data-retry-help]');help.hidden=!help.hidden;hint.setAttribute('aria-expanded',String(!help.hidden));}
 });
 root.addEventListener('change',async event=>{
  const input=event.target.closest('input[type=radio]'),card=input?.closest('[data-retry-card]');
  if(!started||!card||card.dataset.saving||card.dataset.resolved||answered.has(card.dataset.retryCard))return;
  card.dataset.saving='true';card.querySelectorAll('input').forEach(input=>input.disabled=true);
  const status=card.querySelector('.sx-answer-state');status.textContent='Đang ghi nhận…';
  const item=items[Number(card.dataset.retryCard)];
  try {
   const response=await api('/wrong-answers/retry',{method:'POST',body:{quizId:item.quizId,questionIndex:item.questionIndex,selectedIndex:Number(input.value)}});
   answered.add(card.dataset.retryCard);
   if(response.correct) {
    card.dataset.resolved='true';status.textContent='Chính xác! Câu hỏi đã được loại bỏ.';
    const board=root.querySelector('.sx-trash-board');const from=card.getBoundingClientRect(),to=board.getBoundingClientRect();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) {
     try { await card.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${to.left+to.width/2-from.left-from.width/2}px,${to.top+to.height/2-from.top-from.height/2}px) scale(.05)`,opacity:0}],{duration:800,easing:'cubic-bezier(.4,0,.2,1)'}).finished; } catch {}
    }
    card.remove();
    // A server count prevents retries or multiple tabs awarding a question twice.
    const counter=root.querySelector('[data-trash-count]');counter.textContent=String(Math.max(Number(counter.textContent),response.achievement));
    if(response.awarded){const plus=board.querySelector('.sx-trash-plus');plus.textContent='+1';if(!matchMedia('(prefers-reduced-motion: reduce)').matches)plus.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-35px)'}],{duration:1100,fill:'forwards'});}
    const remaining=root.querySelectorAll('[data-retry-card]').length;root.querySelector('[data-wrong-count]').textContent=String(remaining);root.querySelector('.sx-retry-empty').hidden=remaining>0;
   } else {
    status.textContent='Chưa đúng. Đáp án đã khóa trong lượt này. Bạn có thể xem gợi ý và làm lại câu này ở lần ôn sau.';
    card.querySelector('[data-retry-help]').textContent=response.hint;
    const hint=card.querySelector('[data-retry-hint]');hint.disabled=false;hint.textContent='Xem gợi ý';
   }
  } catch(error) {status.textContent=(error.message||'Chưa lưu được kết quả.')+' Hãy chọn lại đáp án để thử lưu.';card.querySelectorAll('input').forEach(input=>{input.disabled=false;input.checked=false;});}
  finally {delete card.dataset.saving;if(answered.size===items.length){root.querySelector('[data-retry-all]').textContent='Đã hoàn thành lượt ôn';}}
 });
}
