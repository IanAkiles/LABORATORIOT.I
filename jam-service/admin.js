(() => {
  const el=id=>document.getElementById(id);
  let revision='', qrImage='', uploaded=false, ready=false, busy=false, dirty=false;
  const controls=['link','upload','generate','use-generated','publish','hide'];
  const enabled=()=>controls.forEach(id=>el(id).disabled=!ready||busy);
  function feedback(text,kind=''){el('feedback').textContent=text;el('feedback').className='feedback '+kind;}
  function linkValue(){
    try {const u=new URL(el('link').value.trim());if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['open.spotify.com','spotify.link'].includes(u.hostname)&&u.pathname!=='/'&&u.href.length<=2048)return u.href;}catch{}
    throw new Error('Cole o link de convite da Jam, copiado do Spotify.');
  }
  function preview(image){
    qrImage=image;el('preview').hidden=!image;el('placeholder').hidden=!!image;
    if(image)el('preview').src=image;else el('preview').removeAttribute('src');
    try{el('test-link').href=linkValue();el('test-link').hidden=false;}catch{el('test-link').removeAttribute('href');el('test-link').hidden=true;}
  }
  function generate(){
    const link=linkValue(), qr=qrcode(0,'M');qr.addData(link,'Byte');qr.make();
    const count=qr.getModuleCount(),scale=6,border=4,canvas=document.createElement('canvas');
    canvas.width=canvas.height=(count+border*2)*scale;const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#10243e';
    for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(qr.isDark(y,x))ctx.fillRect((x+border)*scale,(y+border)*scale,scale,scale);
    uploaded=false;preview(canvas.toDataURL('image/png'));return qrImage;
  }
  function showSaved(data){
    revision=data.revision;dirty=false;uploaded=!!data.qrImage;el('link').value=data.link||'';preview(data.qrImage||'');
    el('state').textContent=data.active?'Convite publicado':'Convite oculto';
    el('hide').hidden=!data.active;
    el('updated').textContent=data.updatedAt?'Atualizado em '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Manaus'}).format(new Date(data.updatedAt)):'Nenhum convite publicado ainda.';
    el('reload').hidden=true;
  }
  async function read(){
    ready=false;enabled();
    try{
      const res=await fetch('/api/admin/jam',{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!res.ok)throw new Error(res.status===403?'Entre com a conta do professor para editar.':'Não foi possível carregar o convite. Tente novamente.');
      showSaved(await res.json());ready=true;feedback('Tudo pronto para atualizar o convite.');
    }catch(e){feedback(e.message,'error');el('reload').hidden=false;el('state').textContent='Não carregado';}
    finally{enabled();}
  }
  async function save(active){
    if(!ready||busy)return;
    let link='',image='';
    try{if(active){link=linkValue();image=uploaded?qrImage:generate();if(!image)throw new Error('Gere ou envie um QR Code antes de publicar.');}}
    catch(e){feedback(e.message,'error');return;}
    busy=true;enabled();feedback(active?'Publicando o novo convite…':'Ocultando o convite…');
    try{
      const res=await fetch('/api/admin/jam',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({active,link,qrImage:image,revision}),signal:AbortSignal.timeout(20000)});
      const data=await res.json();
      if(!res.ok){if(res.status===409){ready=false;el('reload').hidden=false;}throw new Error(data.error||'Não foi possível salvar.');}
      showSaved(data);feedback(active?'Publicado! O novo convite já pode ser lido pela turma.':'Convite ocultado para a turma.','success');
    }catch(e){feedback(e.name==='TimeoutError'?'A confirmação demorou. Recarregue para conferir se o convite foi salvo.':e.message,'error');el('reload').hidden=false;}
    finally{busy=false;enabled();}
  }
  el('form').addEventListener('submit',e=>{e.preventDefault();save(true);});
  el('hide').onclick=()=>save(false);
  el('reload').onclick=()=>{if(!dirty||confirm('Recarregar vai descartar sua edição ainda não publicada. Continuar?'))read();};
  el('generate').onclick=el('use-generated').onclick=()=>{try{generate();dirty=true;el('state').textContent='Prévia · ainda não publicada';feedback('Confira a prévia e clique em Publicar.');}catch(e){feedback(e.message,'error');}};
  el('link').addEventListener('input',()=>{dirty=true;uploaded=false;el('upload').value='';preview('');el('state').textContent='Edição · ainda não publicada';});
  el('link').addEventListener('change',()=>{try{generate();}catch{}});
  el('upload').addEventListener('change',async()=>{
    const file=el('upload').files[0];if(!file)return;
    busy=true;enabled();
    try{
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw new Error('Use PNG, JPG ou WebP de até 5 MB.');
      const bitmap=await createImageBitmap(file);
      if(bitmap.width<64||bitmap.height<64||bitmap.width*bitmap.height>25000000){bitmap.close();throw new Error('Use uma imagem legível, com pelo menos 64 px e até 25 megapixels.');}
      const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
      canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      let image=canvas.toDataURL('image/png');if(image.length>650000)image=canvas.toDataURL('image/jpeg',.9);
      if(image.length>700000)throw new Error('Recorte a imagem para mostrar apenas o QR Code e tente novamente.');
      preview(image);uploaded=true;dirty=true;el('state').textContent='Prévia · ainda não publicada';feedback('Confira se a imagem e o link são da mesma Jam. Depois, publique.');
    }catch(e){feedback(e.message||'Não foi possível abrir essa imagem.','error');}
    finally{busy=false;enabled();}
  });
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  read();
})();

(() => {
 const el=id=>document.getElementById(id);let savedId='',connected=false,ready=false;
 function feedback(text,error=false){el('spotify-feedback').textContent=text;el('spotify-feedback').className='feedback '+(error?'error':'');}
 function sync(){
  el('spotify-client-id').disabled=!ready;el('spotify-save').disabled=!ready;
  el('spotify-connect-button').disabled=!ready||!savedId||el('spotify-client-id').value.trim()!==savedId;
  el('spotify-connect-button').textContent=connected?'Reconectar Spotify':'Conectar Spotify e mostrar capa';
  el('spotify-disconnect').hidden=!connected;el('spotify-disconnect').disabled=!ready;
  el('spotify-state').textContent=connected?'Spotify conectado':savedId?'Pronto para conectar':'Configure o aplicativo abaixo';
  el('spotify-setup').open=!savedId;
 }
 async function read(){
  try{
   const res=await fetch('/api/admin/spotify',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error('Não foi possível carregar a conexão. Recarregue o painel.');
   const data=await res.json();savedId=data.clientId;connected=data.connected;
   el('spotify-client-id').value=savedId;el('spotify-redirect').textContent=data.redirectUri;ready=true;sync();
   const result=new URL(location.href).searchParams.get('spotify');
   const messages={connected:'Conectado! Publique o convite da Jam e coloque uma música para tocar.',configure:'Salve o Client ID antes de conectar.',expired:'Esta autorização expirou ou a configuração mudou. Conecte novamente.',cancelled:'Autorização cancelada. Você pode tentar novamente.',failed:'O Spotify não autorizou a conexão. Confira a Redirect URI e tente novamente.'};
   if(result&&messages[result])feedback(messages[result],!['connected','cancelled'].includes(result));
   else if(data.reconnect)feedback('O Spotify pediu uma nova autorização. Clique em Conectar Spotify.',true);
  }catch(e){feedback(e.message,true);}
 }
 el('spotify-client-id').addEventListener('input',sync);
 el('spotify-config').addEventListener('submit',async e=>{
  e.preventDefault();if(!ready)return;
  const clientId=el('spotify-client-id').value.trim();ready=false;sync();
  try{
   const res=await fetch('/api/admin/spotify',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId}),signal:AbortSignal.timeout(10000)});
   const data=await res.json();if(!res.ok)throw Error(data.error||'Não foi possível salvar.');
   savedId=data.clientId;connected=data.connected;feedback('Configuração salva. Agora conecte seu Spotify.');
  }catch(e){feedback(e.message,true);}
  finally{ready=true;sync();}
 });
 el('spotify-connect').addEventListener('submit',e=>{
  if(!ready||el('spotify-client-id').value.trim()!==savedId){e.preventDefault();return;}
  ready=false;sync();feedback('Abrindo a autorização do Spotify…');
 });
 el('spotify-disconnect').onclick=async()=>{
  if(!ready)return;ready=false;sync();
  try{
   const res=await fetch('/api/admin/spotify',{method:'DELETE',signal:AbortSignal.timeout(10000)});
   const data=await res.json();if(!res.ok)throw Error(data.error||'Não foi possível desconectar.');
   connected=false;feedback('Desconectado. A sala deixará de mostrar sua música.');
  }catch(e){feedback(e.message,true);}
  finally{ready=true;sync();}
 };
 read();
})();

