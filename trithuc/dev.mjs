import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openLocalDatabase} from './server/local-db.mjs';
import {handleApi} from './server/api.mjs';
import {assetPath,assetResponse} from './server/assets.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
try {
  process.loadEnvFile(resolve(root, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const database = openLocalDatabase(process.env.TRITHUC_DB || resolve(root,'.data/workspace.sqlite'));
const args = process.argv.slice(2);
const option = (flag,fallback) => args.includes(flag) ? args[args.indexOf(flag)+1] : fallback;
const port = Number(option('--port',process.env.PORT || 3000));
const host = option('--host',process.env.HOST || '127.0.0.1');
const server = createServer(async (incoming,outgoing) => {
  try {
    const url = new URL(incoming.url, `http://${incoming.headers.host || 'localhost'}`);
    const method = incoming.method;
    let result;
    if (url.pathname.startsWith('/api/')) {
      const request = new Request(url, {
        method, headers:incoming.headers,
        ...(['GET','HEAD'].includes(method) ? {} : {body:Readable.toWeb(incoming), duplex:'half'})
      });
      result = await handleApi(request,database,{
        teacherPassword:process.env.TEACHER_PASSWORD, remoteAddress:incoming.socket.remoteAddress,
        modelEnv:{MODEL_API_KEY:process.env.MODEL_API_KEY, MODEL_NAME:process.env.MODEL_NAME, GEMINI_API_KEY:process.env.GEMINI_API_KEY, GEMINI_MODEL:process.env.GEMINI_MODEL}
      });
    } else if (['GET','HEAD'].includes(method)) {
      const file = assetPath(url.pathname);
      if (file) {
        try { result = assetResponse(await readFile(resolve(root,'public',file)),file,method); }
        catch (error) { if (!['ENOENT','EISDIR','ENOTDIR'].includes(error.code)) throw error; }
      }
    }
    result ??= new Response('Không tìm thấy trang.',{status:404});
    outgoing.writeHead(result.status,Object.fromEntries(result.headers));
    outgoing.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) {
    if (!outgoing.headersSent) outgoing.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});
    outgoing.end('Không thể xử lý yêu cầu.');
    console.error('Local server error:', error.message);
  }
});
server.listen(port,host,() => console.log(`Tri Thức: http://${host}:${server.address().port}`));
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,() => server.close(() => { database.close(); process.exit(0); }));
