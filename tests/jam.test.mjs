import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('Student sees new invite, cleared stale invite on error, and hidden invite after teacher closes',async()=>{
  const ids=['motion','qr','join','empty-art','updated','invite-title','invite-detail','status','retry'];
  const els=Object.fromEntries(ids.map(id=>[id,{hidden:false,textContent:'',setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},addEventListener(){}}]));
  let data={active:true,revision:'1',link:'https://spotify.link/first',qrImage:'data:image/png;base64,AAAA',updatedAt:'2026-12-03T15:00:00Z'},fail=false,tick;
  const ctx={URL,Intl,Date,AbortSignal,document:{hidden:false,getElementById:id=>els[id],body:{classList:{toggle(){}}},addEventListener(){}},matchMedia:()=>({matches:true,addEventListener(){}}),setInterval:fn=>{tick=fn;},fetch:async()=>{if(fail)throw Error('offline');return {ok:true,json:async()=>data};}};
  ctx.window={JAM_API_ORIGIN:'https://jam.example',addEventListener(){}};
  vm.runInNewContext(readFileSync(new URL('../assets/jam.js',import.meta.url),'utf8'),ctx);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  await flush();assert.equal(els.join.href,data.link);assert.equal(els.qr.hidden,false);assert.equal(els.join.hidden,false);
  fail=true;tick();await flush();assert.equal(els.join.hidden,true);assert.equal(els.join.href,undefined);assert.equal(els.qr.src,undefined);assert.equal(els.retry.hidden,false);
  fail=false;data={...data,revision:'2',link:'https://spotify.link/second'};els.retry.onclick();await flush();assert.equal(els.join.href,data.link);
  data={active:false,revision:'3'};tick();await flush();assert.equal(els.join.hidden,true);assert.equal(els.qr.hidden,true);assert.match(els['invite-detail'].textContent,/Aguarde/);
  data={active:true,revision:'4',link:'https://evil.test',qrImage:'data:image/png;base64,AAAA'};tick();await flush();assert.equal(els.join.hidden,true);
});
test('Main activity destinations remain and the secret room is reachable',()=>{
 const lab=readFileSync(new URL('../laboratorio-ti.html',import.meta.url),'utf8');
 for(const url of ['https://digsistema.netlify.app/','https://quiziti.netlify.app/','https://explorertreino.netlify.app/','https://introducaoti.lovable.app/'])assert.ok(lab.includes(url));
 assert.match(lab,/class="secret-jam" href=".\/jam.html" aria-label=/);
 const jam=readFileSync(new URL('../jam.html',import.meta.url),'utf8');assert.match(jam,/href=".\/laboratorio-ti.html"/);assert.match(jam,/id="qr"[^>]*hidden/);
});
