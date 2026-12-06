import {readFile, writeFile, mkdir, readdir, copyFile} from 'node:fs/promises';
import {resolve, dirname, relative, extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const modules = new Map();
const code = [];

// The Worker has one deployable ESM entrypoint. Package our small, local, named-export modules
// without a runtime loader, eval, or network dependency. Fail on syntax outside this project’s import subset.
async function includeModule(file) {
  if (modules.has(file)) return modules.get(file);
  const source = await readFile(file,'utf8');
  const id = `module${modules.size}`;
  modules.set(file,id);
  let body = source;
  const exports = new Set();
  const dependencies = source.matchAll(/^(import|export)\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?\s*$/gm);
  for (const [line, kind, names, specifier] of dependencies) {
    if (!specifier.startsWith('.')) throw Error(`Only project-relative dependencies may be packaged: ${specifier}`);
    const dependency = await includeModule(resolve(dirname(file),specifier));
    const namesList = names.split(',').map(name => name.trim()).filter(Boolean);
    if (namesList.some(name => !/^[$\w]+$/.test(name))) throw Error(`Unsupported named import in ${file}: ${names}`);
    body = body.replace(line,`const {${namesList.join(', ')}} = ${dependency};\n`);
    if (kind === 'export') for (const name of namesList) exports.add(name);
  }
  body = body.replace(/^export (?=(?:async )?(?:class|function|const|let|var)\s+(\w+))/gm, (_,name) => { exports.add(name); return ''; });
  if (/^(?:export |import[ {*(])/m.test(body)) throw Error(`Unsupported import/export syntax in ${relative(root,file)}`);
  code.push(`// ${relative(root,file)}\nconst ${id} = (() => {\n${body}\nreturn {${[...exports].join(', ')}};\n})();\n`);
  return id;
}
const api = await includeModule(resolve(root,'server/api.mjs'));
const assetHelpers = await includeModule(resolve(root,'server/assets.mjs'));
const assets = {};
async function readAssets(directory, prefix = '') {
  for (const entry of await readdir(directory, {withFileTypes:true})) {
    if (entry.name.startsWith('.')) continue;
    const path = resolve(directory,entry.name);
    const key = prefix + entry.name;
    if (entry.isDirectory()) await readAssets(path,key + '/');
    else if (entry.isFile()) {
      const binary = !['.js','.mjs','.css','.html','.txt','.svg','.json'].includes(extname(key));
      assets[key] = {binary, body:(await readFile(path)).toString(binary ? 'base64' : 'utf8')};
    }
  }
}
await readAssets(resolve(root,'public'));
if (!assets['index.html']) throw Error('Thiếu public/index.html');
const worker = `${code.join('\n')}\nconst assets = ${JSON.stringify(assets)};\n
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return ${api}.handleApi(request,env.DB,{
        hosted:true,teacherPassword:env.TEACHER_PASSWORD,
        modelEnv:{MODEL_API_KEY:env.MODEL_API_KEY,MODEL_NAME:env.MODEL_NAME,GEMINI_API_KEY:env.GEMINI_API_KEY,GEMINI_MODEL:env.GEMINI_MODEL}
      });
    }
    const file = ${assetHelpers}.assetPath(url.pathname);
    if (!file || !Object.hasOwn(assets,file) || !['GET','HEAD'].includes(request.method)) return new Response('Không tìm thấy trang.',{status:404});
    const {binary, body} = assets[file];
    const data = binary && request.method !== 'HEAD' ? Uint8Array.from(atob(body), char => char.charCodeAt(0)) : body;
    return ${assetHelpers}.assetResponse(data,file,request.method);
  }
};\n`;
await mkdir(resolve(root,'dist/server'),{recursive:true});
await writeFile(resolve(root,'dist/server/index.js'),worker);
// The same project also runs standalone when no Sites registration exists.
try {
  await mkdir(resolve(root,'dist/.openai'),{recursive:true});
  await copyFile(resolve(root,'.openai/hosting.json'),resolve(root,'dist/.openai/hosting.json'));
} catch (error) { if (error.code !== 'ENOENT') throw error; }
console.log(`Built Worker with ${modules.size} modules and ${Object.keys(assets).length} assets.`);
