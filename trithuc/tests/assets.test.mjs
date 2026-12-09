import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assetPath,assetResponse} from '../server/assets.mjs';

test('Landing and application entrypoints remain distinct while static assets keep their paths', () => {
  assert.equal(assetPath('/'),'landing.html');
  assert.equal(assetPath('/app'),'index.html');
  assert.equal(assetPath('/app/'),'index.html');
  assert.equal(assetPath('/index.html'),'index.html');
  assert.equal(assetPath('/app.js'),'app.js');
  assert.equal(assetPath('/assets/crest.svg'),'assets/crest.svg');
  assert.equal(assetPath('/assets/t%C3%A0i%20li%E1%BB%87u.svg'),'assets/tài liệu.svg');
});

test('Asset paths reject traversal, hidden files, malformed encodings and ambiguous separators', () => {
  for (const path of [
    '', '//app', '/app//', '/assets/', '/.env', '/assets/.secret',
    '/../index.html', '/assets/../index.html', '/%2e%2e/index.html',
    '/assets/%2e%2e/index.html', '/assets\\crest.svg', '/assets%5ccrest.svg',
    '/assets/%00file.svg', '/assets/%1ffile.svg', '/assets/%E0%A4%A',
  ]) assert.equal(assetPath(path),null,path);
});

test('HTML entrypoints use UTF-8 and revalidate instead of serving a stale landing page', async () => {
  for (const file of ['landing.html','index.html']) {
    const response = assetResponse('<h1>TrueScholar</h1>',file,'GET');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Content-Type'),'text/html; charset=utf-8');
    assert.equal(response.headers.get('Cache-Control'),'no-cache');
    assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
    assert.equal(response.headers.get('Referrer-Policy'),'strict-origin-when-cross-origin');
    assert.equal(await response.text(),'<h1>TrueScholar</h1>');
  }
});

test('HEAD omits the body while retaining GET metadata for HTML and static assets', async () => {
  for (const [file,type] of [
    ['landing.html','text/html; charset=utf-8'],
    ['landing.css','text/css; charset=utf-8'],
    ['landing.js','text/javascript; charset=utf-8'],
    ['assets/crest.svg','image/svg+xml'],
  ]) {
    const get = assetResponse('asset content',file,'GET');
    const head = assetResponse('asset content',file,'HEAD');
    assert.equal(head.body,null);
    assert.equal(await head.text(),'');
    assert.deepEqual([...head.headers],[...get.headers]);
    assert.equal(head.headers.get('Content-Type'),type);
    if (!file.endsWith('.html')) assert.equal(head.headers.get('Cache-Control'),'public, max-age=0, must-revalidate');
  }
});
