const SP_ACCOUNT='spotify/account.json',SP_OAUTH='spotify/oauth.json',SP_CACHE='spotify/playing.json';
const SP_SCOPE='user-read-currently-playing';
let playbackPending=null;
async function spRead(env,key){const obj=await env.BUCKET.get(key);return {obj,data:obj?await obj.json():null};}
async function spAccount(env){const found=await spRead(env,SP_ACCOUNT);return found.obj?found:{obj:null,data:{clientId:env.SPOTIFY_CLIENT_ID||'',session:'unconnected'}};}
function spCondition(obj){return obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'};}
function spRetryMs(response){const seconds=Number(response.headers.get('retry-after')||30);return Math.max(10000,Math.min(3600000,(Number.isFinite(seconds)?seconds:30)*1000));}
function spRandom(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function spCookie(value,age){return '__Host-lab_spotify='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;}
function spRedirect(origin,result){return new Response(null,{status:303,headers:{...common,Location:origin+'/admin?spotify='+result,'Set-Cookie':spCookie('',0)}});}
function spSafeUrl(value,host,pathPrefix='/'){
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname===host&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith(pathPrefix)?u.href:null;}catch{return null;}
}
function spPublic(state){
 const item=state?.item;
 if(state?.currently_playing_type!=='track'||!item||item.is_local)return {status:'idle'};
 const url=spSafeUrl(item.external_urls?.spotify,'open.spotify.com','/track/');
 if(!url||typeof item.name!=='string'||typeof item.id!=='string')return {status:'idle'};
 const images=Array.isArray(item.album?.images)?item.album.images:[];
 const art=images.find(i=>i.width>=300&&i.width<=640)||images[0];
 return {status:state.is_playing?'playing':'paused',track:{id:item.id.slice(0,100),name:item.name.slice(0,300),artists:(item.artists||[]).slice(0,10).map(a=>String(a.name||'').slice(0,100)).join(', '),album:String(item.album?.name||'').slice(0,300),image:spSafeUrl(art?.url,'i.scdn.co','/image/'),url}};
}
async function spToken(body){
 const res=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body),signal:AbortSignal.timeout(10000)});
 const data=await res.json();
 return {res,data};
}
function spValidToken(data,refreshRequired=false){
 return typeof data.access_token==='string'&&data.access_token.length>0&&data.token_type?.toLowerCase()==='bearer'&&Number.isFinite(data.expires_in)&&data.expires_in>0&&(!refreshRequired||typeof data.refresh_token==='string'&&data.refresh_token.length>0);
}
async function spPlayback(env,account,jamRevision){
 let {data:a,obj}=account;
 const now=Date.now(),cached=await spRead(env,SP_CACHE);
 if(cached.data?.session===a.session&&cached.data?.jamRevision===jamRevision&&cached.data.until>now)return cached.data.payload;
 const pendingKey=a.session+':'+jamRevision;
 if(playbackPending?.key===pendingKey)return playbackPending.promise;
 const work=(async()=>{
  let payload={status:'unavailable'},ttl=10000;
  try{
   if(a.expiresAt< Date.now()+30000){
    const token=await spToken({grant_type:'refresh_token',refresh_token:a.refreshToken,client_id:a.clientId});
    if(!token.res.ok||!spValidToken(token.data)){
     if(token.data.error==='invalid_grant'){
      await env.BUCKET.put(SP_ACCOUNT,JSON.stringify({clientId:a.clientId,session:crypto.randomUUID(),reconnect:true}),{onlyIf:spCondition(obj)});
      return {status:'not_connected'};
     }
     if(token.res.status===429)await env.BUCKET.put(SP_CACHE,JSON.stringify({session:a.session,jamRevision,until:Date.now()+spRetryMs(token.res),payload:{status:'unavailable'}}));
     return {status:'unavailable'};
    }
    const refreshed={...a,accessToken:token.data.access_token,refreshToken:token.data.refresh_token||a.refreshToken,expiresAt:Date.now()+token.data.expires_in*1000};
    const saved=await env.BUCKET.put(SP_ACCOUNT,JSON.stringify(refreshed),{onlyIf:spCondition(obj)});
    if(!saved){const latest=await spRead(env,SP_ACCOUNT);if(latest.data?.session!==a.session||!latest.data.accessToken)return {status:'not_connected'};a=latest.data;obj=latest.obj;}
    else{a=refreshed;obj=saved;}
   }
   const response=await fetch('https://api.spotify.com/v1/me/player/currently-playing',{headers:{Authorization:'Bearer '+a.accessToken},signal:AbortSignal.timeout(10000)});
   if(response.status===204)payload={status:'idle'};
   else if(response.ok)payload=spPublic(await response.json());
   else if(response.status===429){ttl=spRetryMs(response);payload={status:'unavailable'};}
   else if(response.status===401){await env.BUCKET.put(SP_ACCOUNT,JSON.stringify({...a,expiresAt:0}),{onlyIf:spCondition(obj)});payload={status:'unavailable'};}
  }catch{payload={status:'unavailable'};ttl=30000;}
  await env.BUCKET.put(SP_CACHE,JSON.stringify({session:a.session,jamRevision,until:Date.now()+ttl,payload}));
  return payload;
 })();
 playbackPending={key:pendingKey,promise:work};
 try{return await work;}finally{if(playbackPending?.promise===work)playbackPending=null;}
}
async function spotifyRoute(request,env){
 const url=new URL(request.url),path=url.pathname,admin=isAdmin(request,env);
 const cors={'Access-Control-Allow-Origin':'https://ianakiles.github.io',Vary:'Origin'};
 try{
  if(path==='/api/now-playing'&&request.method==='GET'){
   const jam=await spRead(env,KEY);
   if(!jam.data?.active)return json({status:'not_shared'},200,cors);
   const account=await spRead(env,SP_ACCOUNT);
   if(!account.data?.refreshToken)return json({status:'not_connected'},200,cors);
   const payload=await spPlayback(env,account,jam.obj.etag);
   // Recheck after network I/O so hiding the invite or disconnecting cannot leak a late response.
   const [latestJam,latestAccount]=await Promise.all([spRead(env,KEY),spRead(env,SP_ACCOUNT)]);
   if(!latestJam.data?.active||latestJam.obj.etag!==jam.obj.etag||latestAccount.data?.session!==account.data.session)return json({status:'not_shared'},200,cors);
   return json(payload,200,cors);
  }
  if(!admin)return json({error:'Entre com a conta do professor.'},403);
  if(path==='/api/admin/spotify'){
   const current=await spAccount(env);
   if(request.method==='GET')return json({clientId:current.data?.clientId||'',connected:!!current.data?.refreshToken,reconnect:!!current.data?.reconnect,redirectUri:url.origin+'/spotify/callback'});
   if(request.headers.get('origin')!==url.origin)return json({error:'Origem inválida.'},403);
   if(request.method==='DELETE'){
    const saved=await env.BUCKET.put(SP_ACCOUNT,JSON.stringify({clientId:current.data?.clientId||'',session:crypto.randomUUID()}),{onlyIf:spCondition(current.obj)});
    if(!saved)return json({error:'A conexão mudou. Recarregue e tente novamente.'},409);
    await env.BUCKET.delete(SP_OAUTH);await env.BUCKET.delete(SP_CACHE);
    return json({connected:false});
   }
   if(request.method!=='PUT')return json({error:'Método não permitido.'},405);
   if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'Formato inválido.'},400);
   const body=await readLimited(request);
   if(!/^[a-f0-9]{32}$/i.test(body?.clientId||''))return json({error:'Informe o Client ID de 32 caracteres do Spotify Developers.'},400);
   const next=current.data?.clientId===body.clientId?current.data:{clientId:body.clientId,session:crypto.randomUUID()};
   const saved=await env.BUCKET.put(SP_ACCOUNT,JSON.stringify(next),{onlyIf:spCondition(current.obj)});
   if(!saved)return json({error:'A configuração mudou. Recarregue e tente novamente.'},409);
   return json({clientId:next.clientId,connected:!!next.refreshToken});
  }
  if(path==='/spotify/connect'&&request.method==='POST'){
   if(request.headers.get('origin')!==url.origin)return json({error:'Origem inválida.'},403);
   const account=await spAccount(env);
   if(!/^[a-f0-9]{32}$/i.test(account.data?.clientId||''))return spRedirect(url.origin,'configure');
   const state=spRandom(),verifier=spRandom();
   const challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   await env.BUCKET.put(SP_OAUTH,JSON.stringify({state,verifier,expires:Date.now()+600000,user:request.headers.get('oai-authenticated-user-id'),clientId:account.data.clientId,accountEtag:account.obj?.etag||null}));
   const params=new URLSearchParams({response_type:'code',client_id:account.data.clientId,scope:SP_SCOPE,redirect_uri:url.origin+'/spotify/callback',state,code_challenge_method:'S256',code_challenge:challenge,show_dialog:'true'});
   return new Response(null,{status:303,headers:{...common,Location:'https://accounts.spotify.com/authorize?'+params,'Set-Cookie':spCookie(state,600)}});
  }
  if(path==='/spotify/callback'&&request.method==='GET'){
   const state=url.searchParams.get('state'),cookie=request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-lab_spotify='))?.split('=')[1];
   const pending=await spRead(env,SP_OAUTH);
   if(!state||state!==cookie||pending.data?.state!==state||pending.data.used||pending.data.expires<Date.now()||pending.data.user!==request.headers.get('oai-authenticated-user-id'))return spRedirect(url.origin,'expired');
   const claim=await env.BUCKET.put(SP_OAUTH,JSON.stringify({...pending.data,used:true}),{onlyIf:spCondition(pending.obj)});
   if(!claim)return spRedirect(url.origin,'expired');
   if(url.searchParams.has('error'))return spRedirect(url.origin,'cancelled');
   const code=url.searchParams.get('code');
   if(!code||code.length>4096)return spRedirect(url.origin,'failed');
   const token=await spToken({grant_type:'authorization_code',code,redirect_uri:url.origin+'/spotify/callback',client_id:pending.data.clientId,code_verifier:pending.data.verifier});
   if(!token.res.ok||!spValidToken(token.data,true)||!String(token.data.scope||'').split(' ').includes(SP_SCOPE))return spRedirect(url.origin,'failed');
   const saved=await env.BUCKET.put(SP_ACCOUNT,JSON.stringify({clientId:pending.data.clientId,session:crypto.randomUUID(),accessToken:token.data.access_token,refreshToken:token.data.refresh_token,expiresAt:Date.now()+token.data.expires_in*1000}),{onlyIf:pending.data.accountEtag?{etagMatches:pending.data.accountEtag}:{etagDoesNotMatch:'*'}});
   if(!saved)return spRedirect(url.origin,'expired');
   return spRedirect(url.origin,'connected');
  }
  return json({error:'Caminho ou método inválido.'},405);
 }catch{
  if(path==='/api/now-playing')return json({status:'unavailable'},503,cors);
  if(path==='/spotify/callback')return spRedirect(url.origin,'failed');
  return json({error:'Não foi possível acessar o Spotify agora. Tente novamente.'},503);
 }
}

