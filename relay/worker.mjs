// One private live MPEG-TS feed per Worker. No URL from the client is fetched.
// Secrets: SOURCE_URL (authorized HTTP feed), RELAY_TOKEN (random, >=32 chars).
const allowedOrigins = new Set(['https://shunkzm0622.github.io','https://streamhub.ngoquytai.workers.dev']);
const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/relay/health' && request.method === 'GET') {
      return Response.json({service:'streamhub-ts',version:1},{headers:{'Cache-Control':'no-store'}});
    }
    const origin = request.headers.get('Origin') ||
      (request.headers.get('Sec-Fetch-Site') === 'same-origin' ? url.origin : null);
    if (!allowedOrigins.has(origin)) return new Response(null, {status:403});
    const headers = new Headers({
      'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Methods':'GET, OPTIONS',
      'Access-Control-Allow-Headers':'Authorization, Range',
      'Access-Control-Max-Age':'600',
      'Cache-Control':'private, no-store',
      'Vary':'Origin',
      'X-Content-Type-Options':'nosniff'
    });
    function reply(status) {return new Response(null,{status,headers});}
    if (!/^\/[a-f0-9]{64}\.ts$/.test(url.pathname) || url.search) return reply(404);
    if (request.method === 'OPTIONS') return reply(204);
    if (request.method !== 'GET') return reply(405);
    if (!env.SOURCE_URL || !env.RELAY_TOKEN || env.RELAY_TOKEN.length < 32) return reply(503);
    const supplied = request.headers.get('Authorization') || '';
    const [a,b] = await Promise.all([digest(supplied),digest('Bearer '+env.RELAY_TOKEN)]);
    let diff = 0;
    for(let i=0;i<a.length;i++) diff |= a[i]^b[i];
    if(diff) return reply(401);
    let target;
    try {target = new URL(env.SOURCE_URL);} catch {return reply(503);}
    if (target.protocol !== 'http:' || target.username || target.password || target.hash) return reply(503);
    const id = Array.from(await digest(target.href), n=>n.toString(16).padStart(2,'0')).join('');
    if (url.pathname !== '/' + id + '.ts') return reply(404);
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),4500);
    try {
      const source = await fetch(target.href,{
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
