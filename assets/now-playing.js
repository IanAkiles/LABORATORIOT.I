(() => {
 const el=id=>document.getElementById(id),panel=el('now-playing'),art=el('album-art');
 const root=document.documentElement,fallback=[230,239,255];
 let busy=false,trackKey='',shownKey='',generation=0,latest=null,transition=null,lastSeen=0;
 function reset(status){
  generation++;trackKey=shownKey='';latest=null;transition?.skipTransition();
  panel.hidden=true;art.hidden=true;art.removeAttribute('src');
  el('room-caption').hidden=false;
  ['--ambient','--page-ink','--page-muted'].forEach(name=>root.style.removeProperty(name));
  el('caption-detail').textContent={
   idle:'Quando a música começar, a capa aparece aqui.',
   not_shared:'A prévia aparece quando o professor publicar a Jam.',
   not_connected:'O professor precisa reconectar o Spotify no painel.',
   unavailable:'Spotify indisponível no momento. Tentando novamente…'
  }[status]||'Tecnologia também tem seu lado B.';
 }
 function unavailable(){
  if(shownKey&&Date.now()-lastSeen<30000){el('track-state').textContent='ATUALIZANDO SPOTIFY…';return;}
  reset('unavailable');
 }
 function dominant(pixels){
  const bins=new Map();
  for(let i=0;i<pixels.length;i+=4){
   if(pixels[i+3]<220)continue;
   const r=pixels[i],g=pixels[i+1],b=pixels[i+2],max=Math.max(r,g,b),min=Math.min(r,g,b);
   const key=[r>>5,g>>5,b>>5].join(',');
   const bucket=bins.get(key)||{n:0,r:0,g:0,b:0,score:0};
   bucket.n++;bucket.r+=r;bucket.g+=g;bucket.b+=b;bucket.score+=1+(max-min)/1020;bins.set(key,bucket);
  }
  const chosen=[...bins.values()].sort((a,b)=>b.score-a.score)[0];
  return chosen?[chosen.r,chosen.g,chosen.b].map(v=>Math.round(v/chosen.n)):fallback;
 }
 function theme(color){
  const linear=color.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
  const luminance=linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
  const lightInk=luminance<.179,ink=lightInk?'#fff':'#000';
  root.style.setProperty('--ambient','rgb('+color.join(',')+')');
  root.style.setProperty('--page-ink',ink);root.style.setProperty('--page-muted',ink);
  el('spotify-logo').src=lightInk?'./assets/spotify-logo-white.svg':'./assets/spotify-logo.svg';
 }
 function reveal(update,version){
  let applied=false;
  const apply=()=>{
   if(applied||version!==generation)return;
   update();applied=true;
   const box=art.getBoundingClientRect(),w=window.innerWidth,h=window.innerHeight;
   const x=Math.max(0,Math.min(w,box.width?box.left+box.width/2:w/2));
   const y=Math.max(0,Math.min(h,box.height?box.top+box.height/2:h/2));
   root.style.setProperty('--reveal-x',x+'px');root.style.setProperty('--reveal-y',y+'px');
   root.style.setProperty('--reveal-radius',Math.ceil(Math.hypot(Math.max(x,w-x),Math.max(y,h-y)))+'px');
  };
  // shortcut: older browsers change instantly; the circular reveal uses native View Transitions.
  if(!document.startViewTransition||window.matchMedia('(prefers-reduced-motion: reduce)').matches){apply();return;}
  transition?.skipTransition();
  try{
   const active=document.startViewTransition(apply);transition=active;
   active.ready.catch(apply);
   active.finished.then(()=>{if(transition===active)transition=null;},()=>{if(transition===active)transition=null;apply();});
  }catch{apply();}
 }
 function link(value,host,prefix){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname===host&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith(prefix)?u.href:null;}catch{return null;}}
 function metadata(data){
  const t=data.track;
  panel.hidden=false;el('room-caption').hidden=true;
  el('track-state').textContent=data.status==='playing'?'TOCANDO AGORA':'MÚSICA PAUSADA';
  el('track-name').textContent=t.name;el('track-artists').textContent=t.artists;el('album-name').textContent=t.album;
  el('track-link').href=t.url;el('album-link').href=t.url;
 }
 function render(data){
  if(data.status==='unavailable'){unavailable();return;}
  if(!['playing','paused'].includes(data.status)||!data.track){reset(data.status);return;}
  const t=data.track,url=link(t.url,'open.spotify.com','/track/');
  if(!url){reset();return;}
  latest=data;lastSeen=Date.now();
  const nextKey=t.id+':'+t.image;
  if(nextKey===trackKey){if(shownKey===trackKey)metadata(data);return;}
  trackKey=nextKey;const version=++generation;
  transition?.skipTransition();
  const imageUrl=link(t.image,'i.scdn.co','/image/');
  // The first preview must not depend on the artwork probe or animation.
  if(!shownKey){
   metadata(data);shownKey=nextKey;art.hidden=!imageUrl;
   if(imageUrl){art.src=imageUrl;art.alt='Capa do álbum '+t.album;}
  }
  const show=(color,src)=>{
   if(version!==generation)return;
   reveal(()=>{
    metadata(latest);shownKey=nextKey;theme(color);
    art.hidden=!src;
    if(src){art.src=src;art.alt='Capa do álbum '+latest.track.album;}else art.removeAttribute('src');
   },version);
  };
  if(!imageUrl){show(fallback,null);return;}
  const probe=new Image();probe.crossOrigin='anonymous';probe.referrerPolicy='no-referrer';
  probe.onload=()=>{
   if(version!==generation)return;
   let color=fallback;
   try{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=24;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(probe,0,0,24,24);
    color=dominant(ctx.getImageData(0,0,24,24).data);
   }catch{}
   show(color,imageUrl);
  };
  probe.onerror=()=>{
   if(version!==generation)return;
   // Without CORS, display the original artwork with the default blue theme.
   show(fallback,imageUrl);
  };
  probe.src=imageUrl;
 }
 art.addEventListener('error',()=>{art.hidden=true;theme(fallback);});
 async function refresh(){
  if(busy||document.hidden||!window.JAM_API_ORIGIN)return;
  busy=true;
  try{
   const res=await fetch(window.JAM_API_ORIGIN+'/api/now-playing',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)});
   if(!res.ok)throw Error('unavailable');
   render(await res.json());
  }catch{unavailable();}
  finally{busy=false;}
 }
 document.addEventListener('visibilitychange',refresh);window.addEventListener('pageshow',refresh);
 setInterval(refresh,10000);refresh();
})();
