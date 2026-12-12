// One public live MPEG-TS feed per Worker. No URL from the client is fetched.
// SOURCE_URL is operator-configured. The URL digest selects a feed, not an access credential.
const allowedOrigins = new Set(['https://shunkzm0622.github.io','https://streamhub.ngoquytai.workers.dev']);
const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));

function sourceConfig(env) {
  if (!env.SOURCE_URL) return {issue:'missing'};
  let target;
  try { target = new URL(env.SOURCE_URL); } catch { return {issue:'invalid-url'}; }
  if (target.protocol !== 'http:') return {issue:'expected-http'};
  if (target.username || target.password || target.hash) return {issue:'unsupported-url'};
  return {target};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/relay/health' && request.method === 'GET') {
      return Response.json({service:'streamhub-ts',version:2,source:sourceConfig(env).issue || 'configured'},{headers:{'Cache-Control':'no-store'}});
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
    const {target,issue} = sourceConfig(env);
    if (issue) return reply(503);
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
