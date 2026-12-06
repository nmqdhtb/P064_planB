(() => {
  const stage = document.getElementById('deck-stage');
  const slides = [...document.querySelectorAll('.slide')];
  const counter = document.getElementById('deck-counter');
  const prevBtn = document.getElementById('btn-prev');
  const nextBtn = document.getElementById('btn-next');
  const gridBtn = document.getElementById('btn-grid');
  const fullBtn = document.getElementById('btn-fullscreen');
  const printBtn = document.getElementById('btn-print');
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');

  const TOTAL = slides.length;
  let current = 0;

  function fitStage() {
    if (document.body.classList.contains('overview-mode')) {
      stage.style.transform = 'none';
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.min(vw / 1280, vh / 720);
    stage.style.transform = `scale(${scale.toFixed(4)})`;
  }

  function showSlide(index, updateHash = true) {
    const next = Math.max(0, Math.min(TOTAL - 1, index));
    slides.forEach((slide, i) => slide.classList.toggle('is-active', i === next));
    current = next;
    counter.textContent = `${String(current + 1).padStart(2, '0')} / ${TOTAL}`;
    prevBtn.disabled = current === 0;
    nextBtn.disabled = current === TOTAL - 1;
    if (updateHash) {
      history.replaceState(null, '', `#slide-${current + 1}`);
    }
  }

  function toggleOverview(force) {
    const active = typeof force === 'boolean' ? force : !document.body.classList.contains('overview-mode');
    document.body.classList.toggle('overview-mode', active);
    gridBtn.setAttribute('aria-pressed', String(active));
    fitStage();
  }

  function fromHash() {
    const match = location.hash.match(/^#slide-(\d+)$/);
    if (match) {
      const idx = Number(match[1]) - 1;
      if (idx >= 0 && idx < TOTAL) return idx;
    }
    return 0;
  }

  prevBtn.addEventListener('click', () => showSlide(current - 1));
  nextBtn.addEventListener('click', () => showSlide(current + 1));
  gridBtn.addEventListener('click', () => toggleOverview());
  printBtn.addEventListener('click', () => {
    toggleOverview(false);
    window.print();
  });

  fullBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });

  slides.forEach((slide, idx) => {
    slide.addEventListener('click', () => {
      if (document.body.classList.contains('overview-mode')) {
        showSlide(idx);
        toggleOverview(false);
      }
    });
  });

  document.querySelectorAll('.browser-frame').forEach((frame) => {
    frame.addEventListener('click', (e) => {
      if (document.body.classList.contains('overview-mode')) return;
      e.stopPropagation();
      const img = frame.querySelector('img');
      if (!img) return;
      lightboxImg.src = img.src;
      lightboxImg.alt = img.alt || '';
      lightbox.classList.add('open');
    });
  });

  lightbox.addEventListener('click', () => {
    lightbox.classList.remove('open');
  });

  document.addEventListener('keydown', (e) => {
    if (lightbox.classList.contains('open')) {
      if (e.key === 'Escape') lightbox.classList.remove('open');
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
      e.preventDefault();
      if (document.body.classList.contains('overview-mode')) toggleOverview(false);
      showSlide(current + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
      e.preventDefault();
      if (document.body.classList.contains('overview-mode')) toggleOverview(false);
      showSlide(current - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      showSlide(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      showSlide(TOTAL - 1);
    } else if (e.key === 'g' || e.key === 'G') {
      e.preventDefault();
      toggleOverview();
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      fullBtn.click();
    } else if (e.key === 'Escape' && document.body.classList.contains('overview-mode')) {
      toggleOverview(false);
    }
  });

  window.addEventListener('resize', fitStage);
  window.addEventListener('hashchange', () => showSlide(fromHash(), false));

  showSlide(fromHash(), false);
  fitStage();
})();
