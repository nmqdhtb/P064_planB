let initialized = false;

export function initLandingMotion() {
  if (initialized) return;
  initialized = true;

  const html = document.documentElement;
  const button = document.querySelector('#motion-toggle');
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reveals = [...document.querySelectorAll('.section-intro,.reading-feature,.center-intro,.steps article,.integrity-copy,.faq-section>div,.final-cta,.principles>span')];
  const loops = [...document.querySelectorAll('.hero-visual,.feature-card,.reading-feature,.final-cta,.integrity-art')];
  let manuallyPaused = false;
  let revealObserver = null;
  let loopObserver = null;

  function disconnect() {
    revealObserver?.disconnect();
    loopObserver?.disconnect();
    revealObserver = null;
    loopObserver = null;
  }

  function revealAll() {
    reveals.forEach(target => target.classList.add('is-visible'));
  }

  function startObservers() {
    disconnect();
    if (!('IntersectionObserver' in window)) {
      revealAll();
      loops.forEach(target => target.classList.add('motion-active'));
      return;
    }

    ['.steps>article','.principles>span'].forEach(selector => {
      document.querySelectorAll(selector).forEach((target,index) => {
        target.style.setProperty('--reveal-delay',index*100+'ms');
      });
    });
    revealObserver = new IntersectionObserver((entries,observer) => {
      if (manuallyPaused || preference.matches) return;
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },{threshold:0.08,rootMargin:'0px 0px -24px 0px'});

    loopObserver = new IntersectionObserver(entries => {
      if (manuallyPaused || preference.matches) return;
      entries.forEach(entry => {
        entry.target.classList.toggle('motion-active',entry.isIntersecting);
      });
    },{threshold:0});

    reveals.forEach(target => {
      target.classList.add('motion-reveal');
      if (!target.classList.contains('is-visible')) revealObserver.observe(target);
    });
    loops.forEach(target => loopObserver.observe(target));
    html.classList.add('motion-ready');
  }

  function update() {
    const reduced = preference.matches;
    const paused = manuallyPaused || reduced;
    html.classList.toggle('motion-reduced',reduced);
    html.classList.toggle('motion-paused',paused);
    if (button) {
      button.disabled = reduced;
      button.setAttribute('aria-pressed',String(paused));
      button.textContent = reduced ? 'Theo cài đặt giảm chuyển động' : manuallyPaused ? 'Bật chuyển động' : 'Tạm dừng chuyển động';
    }

    if (paused) {
      disconnect();
      revealAll();
      html.classList.remove('motion-ready');
      loops.forEach(target => target.classList.remove('motion-active'));
    } else {
      try {
        startObservers();
      } catch {
        // A failed enhancement must leave the complete page readable.
        disconnect();
        revealAll();
        html.classList.remove('motion-ready');
        loops.forEach(target => target.classList.add('motion-active'));
      }
    }
  }

  if (button) {
    button.hidden = false;
    button.addEventListener('click',() => {
      if (preference.matches) return;
      manuallyPaused = !manuallyPaused;
      update();
    });
  }
  preference.addEventListener('change',update);
  document.addEventListener('visibilitychange',() => {
    html.classList.toggle('motion-tab-hidden',document.hidden);
  });
  if (document.hidden) html.classList.add('motion-tab-hidden');
  update();
}
