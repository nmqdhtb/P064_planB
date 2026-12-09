export const assetTypes = {
  html:'text/html; charset=utf-8', css:'text/css; charset=utf-8', js:'text/javascript; charset=utf-8', mjs:'text/javascript; charset=utf-8',
  svg:'image/svg+xml', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', ico:'image/x-icon', woff:'font/woff', woff2:'font/woff2', json:'application/json; charset=utf-8', txt:'text/plain; charset=utf-8'
};
export function assetPath(pathname) {
  if (pathname === '/') return 'landing.html';
  if (pathname === '/app' || pathname === '/app/') return 'index.html';
  let path;
  try { path = decodeURIComponent(pathname).slice(1); } catch { return null; }
  if (!path || path.includes('\\') || path.split('/').some(segment => !segment || segment.startsWith('.')) || /[\u0000-\u001f]/.test(path)) return null;
  return path;
}
export function assetResponse(data, file, method) {
  const ext = file.split('.').at(-1);
  return new Response(method === 'HEAD' ? null : data, {headers:{
    'Content-Type':assetTypes[ext] || 'application/octet-stream',
    'Cache-Control':ext === 'html' ? 'no-cache' : 'public, max-age=0, must-revalidate',
    'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin'
  }});
}
