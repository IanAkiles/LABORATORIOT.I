const ADMIN_HTML = __ADMIN_HTML__;
const ADMIN_JS = __ADMIN_JS__;
const QR_JS = __QR_JS__;
const KEY = 'jam/current.json';
const MAX_BODY = 750000;
const empty = () => ({active:false,link:'',qrImage:'',updatedAt:null});
const common = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
function json(data, status=200, extra={}) { return new Response(JSON.stringify(data), {status,headers:{...common,'Content-Type':'application/json; charset=utf-8',...extra}}); }
function isAdmin(request, env) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  return !!(id && email && env.JAM_ADMIN_EMAIL && email.toLowerCase() === env.JAM_ADMIN_EMAIL.toLowerCase());
}
function validLink(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.port && ['open.spotify.com','spotify.link'].includes(u.hostname) && u.pathname !== '/' ? u.href : null; } catch { return null; }
}
function validImage(value) {
  if (typeof value !== 'string' || value.length > 700000) return false;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  try {
    const bytes = atob(match[2]);
    if (bytes.length < 20) return false;
    return match[1] === 'png' ? bytes.startsWith('\x89PNG\r\n\x1a\n') :
      match[1] === 'jpeg' ? bytes.startsWith('\xff\xd8\xff') : bytes.startsWith('RIFF') && bytes.slice(8,12) === 'WEBP';
  } catch { return false; }
}
async function readLimited(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new Error('size');
  if (!request.body) throw new Error('json');
  const reader = request.body.getReader(), chunks = [];
  let size = 0;
  try { while (true) { const {done,value} = await reader.read(); if(done) break; size += value.length; if(size > MAX_BODY) {await reader.cancel();throw new Error('size');} chunks.push(value); } }
  finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0; for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    const cors = {'Access-Control-Allow-Origin':'https://ianakiles.github.io','Vary':'Origin'};
    const admin = isAdmin(request,env);
    if(path.startsWith('/spotify/')||path==='/api/admin/spotify'||path==='/api/now-playing')return spotifyRoute(request,env);
    if (path === '/api/health' && request.method === 'GET') return json({ok:!!env.BUCKET,adminConfigured:!!env.JAM_ADMIN_EMAIL});
    if (path === '/api/jam' && request.method === 'GET') {
      try { const obj = await env.BUCKET.get(KEY);const data = obj ? await obj.json() : empty(); return json({...data,revision:obj?.etag || ''},200,cors); }
      catch { return json({error:'Não foi possível carregar o convite.'},503,cors); }
    }
    if (path === '/admin' || path === '/admin/') {
      if (!request.headers.get('oai-authenticated-user-id')) return Response.redirect(url.origin+'/signin-with-chatgpt?return_to=%2Fadmin',302);
      if (!admin) return new Response('Este painel é exclusivo do professor.',{status:403,headers:common});
      if (request.method !== 'GET') return json({error:'Método não permitido.'},405);
      // Native POST forms need their Origin; allow the resulting Spotify OAuth redirect.
      return new Response(ADMIN_HTML,{headers:{...common,'Referrer-Policy':'strict-origin-when-cross-origin','Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self' https://accounts.spotify.com; base-uri 'none'; frame-ancestors 'none'"}});
    }
    if (path === '/assets/qrcode.js' || path === '/assets/admin.js') {
      if (request.method !== 'GET') return json({error:'Método não permitido.'},405);
      return new Response(path.endsWith('qrcode.js')?QR_JS:ADMIN_JS,{headers:{...common,'Content-Type':'text/javascript; charset=utf-8'}});
    }
    if (path === '/api/admin/jam') {
      if (!admin) return json({error:'Entre com a conta do professor.'},403);
      if (request.method === 'GET') {
        try { const obj=await env.BUCKET.get(KEY);return json({...obj?await obj.json():empty(),revision:obj?.etag||''}); }
        catch{return json({error:'Não foi possível carregar o convite.'},503);}
      }
      if (request.method !== 'PUT') return json({error:'Método não permitido.'},405);
      if (request.headers.get('origin') !== url.origin || request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json({error:'Origem ou formato inválido.'},403);
      let data;
      try { data=await readLimited(request); } catch(e){ return json({error:e.message==='size'?'A imagem ficou muito grande. Use outra imagem.':'Dados inválidos.'},e.message==='size'?413:400); }
      if (!data || typeof data.active !== 'boolean' || typeof data.revision !== 'string' || data.revision.length>128) return json({error:'Dados inválidos.'},400);
      const link=data.active?validLink(data.link):'';
      if (data.active && (!link || !validImage(data.qrImage))) return json({error:'Informe um link válido do Spotify e um QR Code em PNG, JPG ou WebP.'},400);
      const next={active:data.active,link,qrImage:data.active?data.qrImage:'',updatedAt:new Date().toISOString()};
      try {
        const saved=await env.BUCKET.put(KEY,JSON.stringify(next),{httpMetadata:{contentType:'application/json'},onlyIf:data.revision?{etagMatches:data.revision}:{etagDoesNotMatch:'*'}});
        if(!saved) return json({error:'O convite mudou em outra aba. Recarregue o painel antes de publicar.'},409);
        return json({...next,revision:saved.etag});
      } catch {return json({error:'Não foi possível salvar. O convite anterior foi mantido.'},503);}
    }
    if (path === '/') return Response.redirect('https://ianakiles.github.io/LABORATORIOT.I/jam.html',302);
    return new Response('Página não encontrada.',{status:404,headers:common});
  }
};
