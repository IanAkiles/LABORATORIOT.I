import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../assets/now-playing.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const track=(id='one')=>({status:'playing',track:{id,name:id,artists:'Artista',album:'Disco',image:'https://i.scdn.co/image/'+id,url:'https://open.spotify.com/track/'+id}});
function setup({native=true,reduced=false,autoImage=true,deferTransition=false,nativeFailure=null}={}){
 const elements=new Map(),style=new Map(),probes=[],transitions=[];
 let tick,data=track(),pixels=[255,0,0,255],fail=false,canvasFailure=false,now=100000;
 const el=id=>{
  if(!elements.has(id))elements.set(id,{hidden:false,textContent:'',listeners:{},removeAttribute(k){delete this[k];},addEventListener(k,fn){this.listeners[k]=fn;},getBoundingClientRect(){return {left:40,top:300,width:this.hidden?0:144,height:this.hidden?0:144};}});
  return elements.get(id);
 };
 class Image{set src(value){this.url=value;probes.push(this);if(autoImage)queueMicrotask(()=>this.onload());}}
 el('now-playing').hidden=true;el('album-art').hidden=true;
 const document={hidden:false,getElementById:el,documentElement:{style:{setProperty(k,v){style.set(k,v);},removeProperty(k){style.delete(k);}}},createElement:()=>({getContext:()=>({drawImage(){if(canvasFailure)throw Error('CORS');},getImageData:()=>({data:pixels})})}),addEventListener(){}};
 if(native)document.startViewTransition=update=>{
  if(nativeFailure==='throw')throw Error('transition unavailable');
  if(nativeFailure==='reject')return {ready:Promise.reject(Error('capture failed')),finished:Promise.resolve(),skipTransition(){}};
  let finish;
  const entry={skipped:false,applied:false,ready:Promise.resolve(),finished:new Promise(resolve=>{finish=resolve;}),apply(){if(this.applied)return;this.applied=true;update();finish();},skipTransition(){this.skipped=true;queueMicrotask(()=>this.apply());}};
  transitions.push(entry);if(!deferTransition)entry.apply();return entry;
 };
 const context={URL,Image,AbortSignal,Date:class extends Date{static now(){return now;}},document,window:{JAM_API_ORIGIN:'https://jam.example',innerWidth:1200,innerHeight:800,matchMedia:()=>({matches:reduced}),addEventListener(){}},setInterval:fn=>{tick=fn;},fetch:async()=>{if(fail)throw Error('offline');return {ok:true,json:async()=>data};}};
 vm.runInNewContext(source,context);
 return {el,style,probes,transitions,advance:ms=>{now+=ms;},setPixels:value=>{pixels=value;},setCanvasFailure:()=>{canvasFailure=true;},offline:()=>{fail=true;},async next(value){data=value;await tick();await flush();}};
}

test('first Spotify preview does not wait for the artwork or color probe',async()=>{
 const h=setup({autoImage:false});await flush();
 assert.equal(h.el('now-playing').hidden,false);
 assert.equal(h.el('track-name').textContent,'one');
 assert.equal(h.el('album-art').src,track().track.image);
 assert.equal(h.el('track-link').href,track().track.url);
});

test('temporary Spotify errors preserve the last preview briefly, but never after sharing is revoked',async()=>{
 const h=setup();await flush();
 await h.next({status:'unavailable'});
 assert.equal(h.el('now-playing').hidden,false);assert.match(h.el('track-state').textContent,/ATUALIZANDO/);
 h.advance(31000);await h.next({status:'unavailable'});
 assert.equal(h.el('now-playing').hidden,true);assert.match(h.el('caption-detail').textContent,/Spotify/);
 await h.next(track());await h.next({status:'not_shared'});assert.equal(h.el('now-playing').hidden,true);
 await h.next(track());await h.next({status:'not_connected'});assert.equal(h.el('now-playing').hidden,true);
 await h.next(track());h.offline();await h.next(track());assert.equal(h.el('now-playing').hidden,false);
 h.advance(31000);await h.next(track());assert.equal(h.el('now-playing').hidden,true);
});

test('a failed native transition cannot block the Spotify preview and theme',async()=>{
 for(const nativeFailure of ['throw','reject']){
  const h=setup({nativeFailure});await flush();
  assert.equal(h.el('now-playing').hidden,false);assert.equal(h.style.get('--ambient'),'rgb(255,0,0)');
 }
});

test('dominant color fills the page; circle starts at the album and reaches every corner',async()=>{
 const h=setup();await flush();
 assert.equal(h.el('track-name').textContent,'one');
 assert.equal(h.style.get('--ambient'),'rgb(255,0,0)');
 assert.equal(h.style.get('--page-ink'),'#000');
 assert.equal(h.style.get('--reveal-x'),'112px');assert.equal(h.style.get('--reveal-y'),'372px');
 const radius=parseFloat(h.style.get('--reveal-radius'));
 assert.ok(radius>=Math.hypot(1200-112,800-372));
 assert.equal(h.transitions.length,1);
 h.setPixels([0,0,255,255]);await h.next(track('two'));
 assert.equal(h.style.get('--ambient'),'rgb(0,0,255)');
 assert.equal(h.style.get('--page-ink'),'#fff');
 assert.match(h.el('spotify-logo').src,/white/);
 assert.equal(h.transitions.length,2);
 await h.next({...track('two'),status:'paused'});
 assert.equal(h.el('track-state').textContent,'MÚSICA PAUSADA');
 assert.equal(h.transitions.length,2,'polling the same track does not restart the animation');
});

test('largest color area wins over a tiny saturated accent, including black and white covers',async()=>{
 const h=setup();await flush();
 h.setPixels([80,80,80,255,80,80,80,255,255,0,0,255,0,255,0,0]);await h.next(track('gray'));
 assert.equal(h.style.get('--ambient'),'rgb(80,80,80)');
 for(const [id,rgb,ink] of [['black',[0,0,0],'#fff'],['white',[255,255,255],'#000']]){
  h.setPixels([...rgb,255]);await h.next(track(id));
  assert.equal(h.style.get('--ambient'),'rgb('+rgb.join(',')+')');assert.equal(h.style.get('--page-ink'),ink);
 }
 h.setPixels([255,0,0,0]);await h.next(track('transparent'));assert.equal(h.style.get('--ambient'),'rgb(230,239,255)');
});

test('old artwork and color stay until the next cover is ready; late images cannot overwrite newer tracks',async()=>{
 const h=setup({autoImage:false});await flush();h.probes[0].onload();await flush();
 await h.next(track('two'));
 assert.equal(h.style.get('--ambient'),'rgb(255,0,0)');assert.equal(h.el('track-name').textContent,'one');
 await h.next(track('three'));h.setPixels([0,0,255,255]);h.probes[2].onload();await flush();
 h.setPixels([0,255,0,255]);h.probes[1].onload();await flush();
 assert.equal(h.el('track-name').textContent,'three');assert.equal(h.style.get('--ambient'),'rgb(0,0,255)');
 await h.next(track('four'));await h.next({status:'not_shared'});h.probes[3].onload();await flush();
 assert.equal(h.el('now-playing').hidden,true);assert.equal(h.style.has('--ambient'),false);
});

test('reduced motion and browsers without View Transitions update without animation',async()=>{
 for(const options of [{reduced:true},{native:false}]){
  const h=setup(options);await flush();assert.equal(h.transitions.length,0);
  h.setPixels([0,0,255,255]);await h.next(track('two'));
  assert.equal(h.el('track-name').textContent,'two');assert.equal(h.style.get('--ambient'),'rgb(0,0,255)');
 }
});

test('reset cancels a pending transition and prevents its callback from restoring stale music',async()=>{
 const h=setup({deferTransition:true});await flush();assert.equal(h.transitions.length,1);
 await h.next({status:'not_shared'});
 assert.equal(h.transitions[0].skipped,true);assert.equal(h.el('now-playing').hidden,true);
 assert.equal(h.style.has('--ambient'),false);assert.equal(h.style.has('--page-ink'),false);
});

test('image, network and untrusted URL failures keep an honest safe display',async()=>{
 const h=setup({autoImage:false});await flush();h.probes[0].onerror();await flush();
 assert.equal(h.style.get('--ambient'),'rgb(230,239,255)');assert.equal(h.el('track-name').textContent,'one');
 h.el('album-art').listeners.error();assert.equal(h.el('album-art').hidden,true);
 h.setCanvasFailure();await h.next(track('cors'));h.probes[1].onload();await flush();
 assert.equal(h.style.get('--ambient'),'rgb(230,239,255)');assert.equal(h.el('album-art').hidden,false);
 await h.next({status:'playing',track:{...track().track,image:'https://evil.test/image/one'}});
 assert.equal(h.el('album-art').hidden,true);assert.equal(h.probes.length,2);
 await h.next({status:'playing',track:{...track().track,url:'https://evil.test/track/one'}});
 assert.equal(h.el('now-playing').hidden,true);
 h.offline();await h.next(track());assert.equal(h.el('now-playing').hidden,true);
});
