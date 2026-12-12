import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from './worker.mjs';

test('relay accepts only the configured stream and never forwards client credentials',async t=>{
  const env={SOURCE_URL:'http://live.example.org:14285/test.ts'};
  const path='/'+createHash('sha256').update(env.SOURCE_URL).digest('hex')+'.ts';
  const headers={Origin:'https://shunkzm0622.github.io'};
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
  assert.equal((await call({},path,{})).status,503);
  assert.equal((await call({},path+'?url=x')).status,404);
  assert.equal((await call({},'/'+ 'b'.repeat(64)+'.ts')).status,404);
  assert.equal(upstream.mock.callCount(),0);
  assert.equal((await call({},path,{SOURCE_URL:'file:///example'})).status,503);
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
  assert.deepEqual(await health.json(),{service:'streamhub-ts',version:3,source:'missing',count:0,rejected:0,issues:[]});
  const stream=host+'/'+('a'.repeat(64))+'.ts';
  const response=await worker.fetch(new Request(stream,{headers:{'Sec-Fetch-Site':'same-origin'}}),{});
  assert.equal(response.status,503);
  const denied=await worker.fetch(new Request(stream,{headers:{Origin:'https://example.org'}}),{});
  assert.equal(denied.status,403);
});

test('routes each allowed feed independently and refreshes when the list changes',async t=>{
  const a='http://one.example.org/a.ts?x=1', b='http://two.example.org:14285/rtp/239.2.1.1:4444';
  const host='https://streamhub.ngoquytai.workers.dev';
  const env={SOURCE_URL:'https://old.example.org/a.ts',SOURCE_URLS:JSON.stringify([a,b,a,'https://bad.example.org/private.ts','http://example.org/a.m3u8'])};
  const health=async()=> (await worker.fetch(new Request(host+'/relay/health'),env)).json();
  const call=url=>worker.fetch(new Request(host+'/'+createHash('sha256').update(url).digest('hex')+'.ts',{headers:{Origin:'https://shunkzm0622.github.io'}}),env);
  const fetchMock=t.mock.method(globalThis,'fetch',async url=>new Response(url,{headers:{'Content-Type':'video/mp2t'}}));
  const info=await health();
  assert.equal(info.count,2);
  assert.equal(info.rejected,2);
  assert.ok(!JSON.stringify(info).includes('example.org'));
  assert.deepEqual(await Promise.all([a,b,a].map(async u=>(await call(u)).text())),[a,b,a]);
  assert.equal((await call(a+'2')).status,404);
  env.SOURCE_URLS=b+'\n'+b;
  assert.equal((await call(a)).status,404);
  assert.equal((await health()).count,1);
  env.SOURCE_URLS='[broken';
  assert.equal((await health()).source,'invalid-json');
  assert.equal((await call(b)).status,503);
  env.SOURCE_URLS=[a,b];
  assert.equal((await health()).count,2);
  delete env.SOURCE_URLS;
  env.SOURCE_URL=a+'\r\n'+b;
  assert.equal((await health()).count,2);
  assert.equal(fetchMock.mock.callCount(),3);
});
