import {initFeatureAutoplay} from './landing-autoplay.js';
import {initLandingMotion} from './landing-motion.js';

const legacyRoutes = new Set(['overview','academic','library','learning','review','saved','document','management','account','history']);
function redirectLegacyRoute() {
  const route = location.hash.slice(1).split('?')[0];
  if (legacyRoutes.has(route)) location.replace('/app' + location.search + location.hash);
}
redirectLegacyRoute();
window.addEventListener('hashchange',redirectLegacyRoute);

const paths = {
  book:'<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/>',
  sparkles:'<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z"/><path d="m20 2 .6 1.4L22 4l-1.4.6L20 6l-.6-1.4L18 4l1.4-.6L20 2Z"/>',
  play:'<path d="m9 5 10 7-10 7V5Z"/>',
  shield:'<path d="M12 3c3 2 6 3 9 3v6c0 5-5 8-9 10-4-2-9-5-9-10V6c3 0 6-1 9-3Z"/><path d="m8 12 3 3 5-6"/>',
  'check-circle':'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  file:'<path d="M14 3H5v18h14V8l-5-5Z"/><path d="M14 3v5h5M8 12h8M8 16h6"/>',
  external:'<path d="M14 3h7v7M21 3 11 13M10 3H4v17h17v-6"/>',
  send:'<path d="m21 3-7 18-3-8-8-3L21 3ZM11 13 21 3"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M7 14h2m3 0h2m3 0h1M7 18h2m3 0h2"/>',
  library:'<path d="M4 5v15M9 3v17M14 6v14M17 5l4 14M3 21h19"/>',
  quote:'<path d="M10 5H4v8h6v-3H7c0 4-1 6-3 8m16-13h-6v8h6v-3h-3c0 4-1 6-3 8"/>',
  chart:'<path d="M4 3v18h18M8 16v-4m5 4V8m5 8V5"/>',
  layers:'<path d="m12 3 10 6-10 6L2 9l10-6ZM2 13l10 6 10-6M2 17l10 6 10-6"/>',
  bulb:'<path d="M8 15a7 7 0 1 1 8 0c-1 1-1 2-1 3H9c0-1 0-2-1-3ZM9 21h6M12 6c-2 0-3 1-3 3"/>',
  cursor:'<path d="m4 3 7 18 2-8 8-2L4 3ZM14 15l5 5"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-3 6-5 2 2-6 6-2Z"/>',
  growth:'<path d="M12 21v-9M12 16C5 16 3 12 3 7c6 0 9 3 9 9ZM12 12c0-6 3-9 9-9 0 6-3 9-9 9Z"/>',
  plus:'<path d="M12 5v14M5 12h14"/>'
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true">'+(paths[name] || paths.book)+'</svg>';
}
function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
}
fillIcons();

initLandingMotion();
initFeatureAutoplay();
