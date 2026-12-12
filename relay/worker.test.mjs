import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import worker from './worker.mjs';

test('relay accepts only the configured stream and never forwards client credentials',async t=>{
  const env={SOURCE_URL:'http://live.example.org:14285/test.ts',RELAY_TOKEN:randomBytes(24).toString('hex')};
  const path='/'+createHash('sha256').update(env.SOURCE_URL).digest('hex')+'.ts';
  const headers={Origin:'https://shunkzm0622.github.io',Authorization:'Bearer '+env.RELAY_TOKEN};
  const call=(opts={},slug=path,config=env)=>worker.fetch(new Request('https://worker.example.org'+slug,{headers,...opts}),config);
  const upstream=t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(url,env.SOURCE_URL);
    assert.equal(opts.redirect,'manual');
    assert.equal(new Headers(opts.headers).has('Authorization'),false);
    return new Response(new Uint8Array([71,0,1]),{headers:{'Content-Type':'application/octet-stream'}});
  });
  assert.equal((await call({headers:{}})).status,403);
  assert.equal((await call({method:'OPTIONS',headers:{Origin:headers.Origin}})).status,204);
  assert.equal((await call({method:'POST'})).status,405);
  assert.equal((await call({headers:{...headers,Authorization:'Bearer wrong'}})).status,401);
  assert.equal((await call({},path,{})).status,503);
  assert.equal((await call({},path+'?url=x')).status,404);
  assert.equal((await call({},'/'+ 'b'.repeat(64)+'.ts')).status,404);
  assert.equal(upstream.mock.callCount(),0);
  const result=await call();
  assert.equal(result.status,200);
  assert.equal(result.headers.get('Content-Type'),'video/mp2t');
  assert.deepEqual([...new Uint8Array(await result.arrayBuffer())],[71,0,1]);
  upstream.mock.mockImplementation(async()=>Response.redirect('https://example.org/'));
  assert.equal((await call()).status,502);
  upstream.mock.mockImplementation(async()=>new Response('not media'));
  assert.equal((await call()).status,502);
});

test('health endpoint and same-origin Worker site',async()=>{
  const host='https://streamhub.ngoquytai.workers.dev';
  const health=await worker.fetch(new Request(host+'/relay/health'),{});
  assert.deepEqual(await health.json(),{service:'streamhub-ts',version:1});
  const stream=host+'/'+('a'.repeat(64))+'.ts';
  const response=await worker.fetch(new Request(stream,{headers:{'Sec-Fetch-Site':'same-origin'}}),{});
  assert.equal(response.status,503);
  const denied=await worker.fetch(new Request(stream,{headers:{Origin:'https://example.org'}}),{});
  assert.equal(denied.status,403);
});
