// Public live MPEG-TS feeds. No URL from the client is fetched.
// SOURCE_URLS is operator-configured. The URL digest selects a feed, not an access credential.
const allowedOrigins = new Set(['https://shunkzm0622.github.io','https://streamhub.ngoquytai.workers.dev']);
const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));

// A server-side allowlist. Requests select a configured feed by digest only.
let cached;
async function sourceConfig(env) {
  const raw = env.SOURCE_URLS ?? env.SOURCE_URL ?? '';
  if (cached && cached.raw === raw) return cached;
  const targets = new Map(), issues = [];
  let entries = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (text.startsWith('[')) {
      try {entries = JSON.parse(text);}
      catch {entries = []; issues.push({reason:'invalid-json'});}
    } else entries = text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  }
  if (!Array.isArray(entries)) {
    issues.push({reason:'expected-list'});
    entries = [];
  }
  const valid = new Set();
  for (const [index, entry] of entries.entries()) {
    const reject = reason => issues.push({entry:index+1,reason});
    if (typeof entry !== 'string' || !entry.trim() || /\s/.test(entry.trim())) {
      reject('invalid-url'); continue;
    }
    let target;
    try {target = new URL(entry.trim());} catch {reject('invalid-url'); continue;}
    if (target.protocol !== 'http:') {reject('expected-http'); continue;}
    if (!/^http:\/\//i.test(entry.trim()) || target.username || target.password || target.hash ||
        /\.(?:m3u8?|mpd)$/i.test(target.pathname)) {
      reject('unsupported-url'); continue;
    }
    valid.add(target.href);
  }
  await Promise.all(Array.from(valid, async href => {
    const id = Array.from(await digest(href), n=>n.toString(16).padStart(2,'0')).join('');
    targets.set('/'+id+'.ts',href);
  }));
  const source = targets.size ? 'configured' : issues[0]?.reason || 'missing';
  cached = {raw,targets,health:{service:'streamhub-ts',version:3,source,
    count:targets.size,rejected:issues.length,issues:issues.slice(0,10)}};
  return cached;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/relay/health' && request.method === 'GET') {
      return Response.json((await sourceConfig(env)).health,{headers:{'Cache-Control':'no-store'}});
    }
    const origin = request.headers.get('Origin') ||
      (request.headers.get('Sec-Fetch-Site') === 'same-origin' ? url.origin : null);
    if (!allowedOrigins.has(origin)) return new Response(null, {status:403});
    const headers = new Headers({
      'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Methods':'GET, OPTIONS',
      'Access-Control-Allow-Headers':'Range',
      'Access-Control-Max-Age':'600',
      'Cache-Control':'private, no-store',
      'Vary':'Origin',
      'X-Content-Type-Options':'nosniff'
    });
    function reply(status) {return new Response(null,{status,headers});}
    if (!/^\/[a-f0-9]{64}\.ts$/.test(url.pathname) || url.search) return reply(404);
    if (request.method === 'OPTIONS') return reply(204);
    if (request.method !== 'GET') return reply(405);
    const {targets} = await sourceConfig(env);
    if (!targets.size) return reply(503);
    const href = targets.get(url.pathname);
    if (!href) return reply(404);
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),4500);
    try {
      const source = await fetch(href,{
        redirect:'manual',cache:'no-store',signal:controller.signal,
        headers:{Accept:'video/mp2t, application/octet-stream'}
      });
      if (source.status !== 200 || !source.body ||
          !/^(video\/(mp2t|mpeg)|application\/octet-stream)(;|$)/i.test(source.headers.get('Content-Type')||'')) {
        await source.body?.cancel();
        return reply(502);
      }
      headers.set('Content-Type','video/mp2t');
      return new Response(source.body,{headers});
    } catch { return reply(controller.signal.aborted ? 504 : 502); }
    finally {clearTimeout(timer);}
  }
};
