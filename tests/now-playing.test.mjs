import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('Album and theme follow track; pause, missing data and errors reset honestly',async()=>{
 const elements=new Map(),style=new Map();let tick,pixels=[255,0,0,255],fail=false;
 const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,textContent:'',removeAttribute(k){delete this[k];},addEventListener(){}});return elements.get(id);};
 let data={status:'playing',track:{id:'one',name:'Primeira',artists:'Artista',album:'Disco',image:'https://i.scdn.co/image/red',url:'https://open.spotify.com/track/one'}};
 class Image{set src(value){this.url=value;queueMicrotask(()=>this.onload());}}
 const context={URL,Image,AbortSignal,document:{hidden:false,getElementById:el,documentElement:{style:{setProperty(k,v){style.set(k,v);},removeProperty(k){style.delete(k);}}},createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:pixels})})}),addEventListener(){}},window:{JAM_API_ORIGIN:'https://jam.example',addEventListener(){}},setInterval:fn=>{tick=fn;},fetch:async()=>{if(fail)throw Error('offline');return {ok:true,json:async()=>data};}};
 vm.runInNewContext(readFileSync(new URL('../assets/now-playing.js',import.meta.url),'utf8'),context);
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 await flush();assert.equal(el('now-playing').hidden,false);assert.equal(el('track-name').textContent,'Primeira');assert.equal(style.get('--ambient'),'rgb(255,190,190)');
 pixels=[0,0,255,255];data={...data,track:{...data.track,id:'two',name:'Segunda',image:'https://i.scdn.co/image/blue'}};tick();await flush();assert.equal(el('track-name').textContent,'Segunda');assert.equal(style.get('--ambient'),'rgb(190,190,255)');
 data={...data,status:'paused'};tick();await flush();assert.equal(el('track-state').textContent,'MÚSICA PAUSADA');
 data={status:'not_shared'};tick();await flush();assert.equal(el('now-playing').hidden,true);assert.equal(style.has('--ambient'),false);
 fail=true;tick();await flush();assert.equal(el('now-playing').hidden,true);
 fail=false;data={status:'playing',track:{id:'x',url:'https://evil.test',name:'Invalid'}};tick();await flush();assert.equal(el('now-playing').hidden,true);
});
