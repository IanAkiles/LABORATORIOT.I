(() => {
 const el=id=>document.getElementById(id),panel=el('now-playing'),art=el('album-art');
 let busy=false,trackKey='',generation=0;
 function reset(status){
  generation++;trackKey='';panel.hidden=true;art.removeAttribute('src');
  el('room-caption').hidden=false;document.documentElement.style.removeProperty('--ambient');
  el('caption-detail').textContent=status==='idle'?'Quando a música começar, a capa aparece aqui.':'Tecnologia também tem seu lado B.';
 }
 function pastel(pixels){
  const bins=new Map();
  for(let i=0;i<pixels.length;i+=4){
   if(pixels[i+3]<220)continue;
   const r=pixels[i],g=pixels[i+1],b=pixels[i+2],max=Math.max(r,g,b),min=Math.min(r,g,b);
   if(max<35||min>235)continue;
   const key=[r>>5,g>>5,b>>5].join(',');
   const bucket=bins.get(key)||{n:0,r:0,g:0,b:0,score:0};
   bucket.n++;bucket.r+=r;bucket.g+=g;bucket.b+=b;bucket.score+=1+(max-min)/128;bins.set(key,bucket);
  }
  const chosen=[...bins.values()].sort((a,b)=>b.score-a.score)[0];
  return chosen?[chosen.r,chosen.g,chosen.b].map(v=>Math.round(190+v/chosen.n*65/255)):[230,239,255];
 }
 function link(value,host,prefix){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname===host&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith(prefix)?u.href:null;}catch{return null;}}
 function render(data){
  if(!['playing','paused'].includes(data.status)||!data.track){reset(data.status);return;}
  const t=data.track,url=link(t.url,'open.spotify.com','/track/');
  if(!url){reset();return;}
  panel.hidden=false;el('room-caption').hidden=true;
  el('track-state').textContent=data.status==='playing'?'TOCANDO AGORA':'MÚSICA PAUSADA';
  el('track-name').textContent=t.name;el('track-artists').textContent=t.artists;el('album-name').textContent=t.album;
  el('track-link').href=url;el('album-link').href=url;
  const nextKey=t.id+':'+t.image;
  if(nextKey===trackKey)return;
  trackKey=nextKey;const version=++generation;
  document.documentElement.style.removeProperty('--ambient');art.hidden=true;art.removeAttribute('src');
  const imageUrl=link(t.image,'i.scdn.co','/image/');
  if(!imageUrl)return;
  const probe=new Image();probe.crossOrigin='anonymous';probe.referrerPolicy='no-referrer';
  probe.onload=()=>{
   if(version!==generation)return;
   art.src=imageUrl;art.alt='Capa do álbum '+t.album;art.hidden=false;
   try{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=24;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(probe,0,0,24,24);
    const color=pastel(ctx.getImageData(0,0,24,24).data);
    document.documentElement.style.setProperty('--ambient','rgb('+color.join(',')+')');
   }catch{}
  };
  probe.onerror=()=>{
   if(version!==generation)return;
   // shortcut: if artwork CORS is unavailable, keep its original display and the blue theme.
   art.src=imageUrl;art.alt='Capa do álbum '+t.album;art.hidden=false;
  };
  probe.src=imageUrl;
 }
 art.addEventListener('error',()=>{art.hidden=true;document.documentElement.style.removeProperty('--ambient');});
 async function refresh(){
  if(busy||document.hidden||!window.JAM_API_ORIGIN)return;
  busy=true;
  try{
   const res=await fetch(window.JAM_API_ORIGIN+'/api/now-playing',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw Error('unavailable');
   render(await res.json());
  }catch{reset();}
  finally{busy=false;}
 }
 document.addEventListener('visibilitychange',refresh);window.addEventListener('pageshow',refresh);
 setInterval(refresh,10000);refresh();
})();
