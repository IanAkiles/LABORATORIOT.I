import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import service from './dist/server/index.js';
const base='https://jam.example',id='a'.repeat(32),originalFetch=globalThis.fetch;

test('Admin form keeps its origin and permits only the Spotify authorization redirect',async()=>{
 const s=setup(),page=await s.admin('/admin');
 assert.equal(page.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
 const csp=page.headers.get('content-security-policy');
 const formAction=csp.split(';').map(s=>s.trim()).find(s=>s.startsWith('form-action '));
 assert.equal(formAction,"form-action 'self' https://accounts.spotify.com");
 assert.match(await page.text(),/action="\/spotify\/connect" method="post"/);
 const submit=await s.admin('/spotify/connect','POST',null,{'Content-Type':'application/x-www-form-urlencoded'});
 assert.equal(submit.status,303);
 assert.equal(new URL(submit.headers.get('location')).origin,'https://accounts.spotify.com');
 assert.equal(submit.headers.get('referrer-policy'),'no-referrer');
});
test('Spotify form still rejects null, missing and foreign origins',async()=>{
 const s=setup();
 for(const Origin of ['null','','https://evil.test','https://jam.example.evil.test']){
  const res=await s.admin('/spotify/connect','POST',null,{Origin});
  assert.equal(res.status,403);
  assert.equal(await s.read('spotify/oauth.json'),undefined);
 }
 const headers={'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'teacher@example.test'};
 assert.equal((await s.req('/spotify/connect',{method:'POST',headers})).status,403);
 assert.equal(await s.read('spotify/oauth.json'),undefined);
});

const track=(name='Primeira',playing=true)=>({is_playing:playing,currently_playing_type:'track',item:{id:name,name,artists:[{name:'Artista'}],album:{name:'Álbum',images:[{width:640,url:'https://i.scdn.co/image/cover'}]},external_urls:{spotify:'https://open.spotify.com/track/abc'}}});
function setup(){
 const records=new Map();let version=0;
 const bucket={
  async get(key){const row=records.get(key);return row?{etag:row.etag,json:async()=>JSON.parse(row.value)}:null;},
  async put(key,value,options={}){
   const old=records.get(key),c=options.onlyIf||{};
   if(c.etagMatches&&old?.etag!==c.etagMatches||c.etagDoesNotMatch==='*'&&old)return null;
   const row={value,etag:'v'+(++version)};records.set(key,row);return {etag:row.etag};
  },
  async delete(key){records.delete(key);}
 };
 const env={BUCKET:bucket,JAM_ADMIN_EMAIL:'teacher@example.test',SPOTIFY_CLIENT_ID:id};
 const headers={'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'teacher@example.test'};
 const req=(path,options={})=>service.fetch(new Request(base+path,options),env);
 const admin=(path,method='GET',body,extra={})=>req(path,{method,headers:{...headers,Origin:base,...body?{'Content-Type':'application/json'}:{},...extra},...body?{body:JSON.stringify(body)}:{}});
 const put=(key,data)=>bucket.put(key,JSON.stringify(data));
 const read=async key=>(await bucket.get(key))?.json();
 const connect=async()=>{const r=await admin('/spotify/connect','POST');assert.equal(r.status,303);const url=new URL(r.headers.get('location'));return {state:url.searchParams.get('state'),cookie:r.headers.get('set-cookie').split(';')[0],url};};
 return {req,admin,put,read,connect,records,env};
}
test('Only teacher can configure and authorize; inactive invites share nothing',async()=>{
 const s=setup();assert.equal((await s.req('/api/admin/spotify')).status,403);assert.equal((await s.req('/spotify/connect',{method:'POST'})).status,403);
 const config=await(await s.admin('/api/admin/spotify')).json();assert.equal(config.clientId,id);assert.equal(config.connected,false);
 assert.equal((await s.admin('/api/admin/spotify','PUT',{clientId:'bad'})).status,400);
 assert.equal((await s.admin('/api/admin/spotify','PUT',{clientId:id},{Origin:'https://evil.test'})).status,403);
 assert.deepEqual(await(await s.req('/api/now-playing')).json(),{status:'not_shared'});
 await s.put('jam/current.json',{active:true});assert.deepEqual(await(await s.req('/api/now-playing')).json(),{status:'not_connected'});
});
test('PKCE, owner-bound state, one-time callback, no token leakage',async()=>{
 const s=setup();const auth=await s.connect(),pending=await s.read('spotify/oauth.json');
 assert.equal(auth.url.searchParams.get('scope'),'user-read-currently-playing');
 assert.equal(auth.url.searchParams.get('code_challenge'),createHash('sha256').update(pending.verifier).digest('base64url'));
 assert.equal(auth.url.searchParams.get('redirect_uri'),base+'/spotify/callback');
 let calls=0;
 globalThis.fetch=async(url,init)=>{calls++;assert.equal(url,'https://accounts.spotify.com/api/token');assert.equal(init.body.get('code_verifier'),pending.verifier);return Response.json({access_token:'access-private',refresh_token:'refresh-private',token_type:'Bearer',expires_in:3600,scope:'user-read-currently-playing'});};
 try{
  const wrong=await s.admin('/spotify/callback?code=code&state=wrong','GET',null,{Cookie:auth.cookie});assert.match(wrong.headers.get('location'),/expired/);assert.equal(calls,0);
  const done=await s.admin('/spotify/callback?code=code&state='+auth.state,'GET',null,{Cookie:auth.cookie});assert.match(done.headers.get('location'),/connected/);assert.equal(calls,1);
  const replay=await s.admin('/spotify/callback?code=code&state='+auth.state,'GET',null,{Cookie:auth.cookie});assert.match(replay.headers.get('location'),/expired/);assert.equal(calls,1);
  const saved=await s.read('spotify/account.json');assert.equal(saved.refreshToken,'refresh-private');
  const publicConfig=await(await s.admin('/api/admin/spotify')).text();assert.ok(!publicConfig.includes('private'));assert.ok(!publicConfig.includes('Token'));
  await s.admin('/api/admin/spotify','DELETE');assert.equal((await s.read('spotify/account.json')).refreshToken,undefined);
 }finally{globalThis.fetch=originalFetch;}
});
test('Current track, shared cache, pause, rate limit, and hidden-invite race',async()=>{
 const s=setup();await s.put('jam/current.json',{active:true});await s.put('spotify/account.json',{clientId:id,session:'session',accessToken:'secret',refreshToken:'refresh',expiresAt:Date.now()+3600000});
 let calls=0,result=Response.json(track());
 globalThis.fetch=async()=>{calls++;return result;};
 try{
  const response=await s.req('/api/now-playing'),data=await response.json();assert.equal(data.track.name,'Primeira');assert.equal(data.status,'playing');assert.equal(response.headers.get('access-control-allow-origin'),'https://ianakiles.github.io');assert.ok(!JSON.stringify(data).includes('secret'));
  await s.req('/api/now-playing');assert.equal(calls,1);
  await s.env.BUCKET.delete('spotify/playing.json');result=Response.json(track('Segunda',false));assert.equal((await(await s.req('/api/now-playing')).json()).status,'paused');
  await s.env.BUCKET.delete('spotify/playing.json');result=new Response(null,{status:429,headers:{'Retry-After':'60'}});assert.equal((await(await s.req('/api/now-playing')).json()).status,'unavailable');assert.ok((await s.read('spotify/playing.json')).until>Date.now()+55000);
  const before=calls;await s.req('/api/now-playing');assert.equal(calls,before);
  await s.env.BUCKET.delete('spotify/playing.json');globalThis.fetch=async()=>{await s.put('jam/current.json',{active:false});return Response.json(track('Privada'));};
  assert.equal((await(await s.req('/api/now-playing')).json()).status,'not_shared');
 }finally{globalThis.fetch=originalFetch;}
});
test('Token refresh stays private and disconnect during refresh cannot resurrect tokens',async()=>{
 const s=setup();await s.put('jam/current.json',{active:true});await s.put('spotify/account.json',{clientId:id,session:'old',accessToken:'expired',refreshToken:'refresh',expiresAt:0});
 globalThis.fetch=async(url,init)=>{
  if(url.includes('/api/token')){assert.equal(init.body.get('client_id'),id);return Response.json({access_token:'renewed',token_type:'Bearer',expires_in:3600});}
  assert.equal(init.headers.Authorization,'Bearer renewed');return new Response(null,{status:204});
 };
 try{
  assert.equal((await(await s.req('/api/now-playing')).json()).status,'idle');assert.equal((await s.read('spotify/account.json')).refreshToken,'refresh');
  await s.env.BUCKET.delete('spotify/playing.json');const old=await s.read('spotify/account.json');await s.put('spotify/account.json',{...old,expiresAt:0});
  globalThis.fetch=async()=>{await s.admin('/api/admin/spotify','DELETE');return Response.json({access_token:'must-not-return',token_type:'Bearer',expires_in:3600});};
  assert.equal((await(await s.req('/api/now-playing')).json()).status,'not_shared');assert.equal((await s.read('spotify/account.json')).accessToken,undefined);
 }finally{globalThis.fetch=originalFetch;}
});
test('OAuth cancellation and changed configuration do not attach a stale account',async()=>{
 const s=setup();const auth=await s.connect();
 const cancelled=await s.admin('/spotify/callback?error=access_denied&state='+auth.state,'GET',null,{Cookie:auth.cookie});assert.match(cancelled.headers.get('location'),/cancelled/);
 const auth2=await s.connect();await s.admin('/api/admin/spotify','PUT',{clientId:'b'.repeat(32)});
 globalThis.fetch=async()=>Response.json({access_token:'a',refresh_token:'r',token_type:'Bearer',expires_in:3600,scope:'user-read-currently-playing'});
 try{const stale=await s.admin('/spotify/callback?code=code&state='+auth2.state,'GET',null,{Cookie:auth2.cookie});assert.match(stale.headers.get('location'),/expired/);assert.equal((await s.read('spotify/account.json')).clientId,'b'.repeat(32));assert.equal((await s.read('spotify/account.json')).refreshToken,undefined);}
 finally{globalThis.fetch=originalFetch;}
});

