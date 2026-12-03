import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import service from './dist/server/index.js';
const origin='https://jam.example';
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1kAAAAASUVORK5CYII=';
function setup(){
 let data=null,etag='',counter=0;
 const bucket={async get(){return data===null?null:{etag,json:async()=>JSON.parse(data)};},async put(key,value,options){assert.equal(key,'jam/current.json');const c=options.onlyIf;if(c.etagMatches&&c.etagMatches!==etag||c.etagDoesNotMatch==='*'&&data!==null)return null;data=value;etag='revision-'+(++counter);return {etag};}};
 const env={BUCKET:bucket,JAM_ADMIN_EMAIL:'teacher@example.test'};
 const req=(path,options={})=>service.fetch(new Request(origin+path,options),env);
 const admin={'oai-authenticated-user-id':'owner-id','oai-authenticated-user-email':'teacher@example.test'};
 const put=(payload,headers={})=>req('/api/admin/jam',{method:'PUT',headers:{...admin,'Origin':origin,'Content-Type':'application/json',...headers},body:JSON.stringify(payload)});
 return {req,put,admin,env};
}
test('Public read, publish, stale edit rejected, hide persists',async()=>{
 const {req,put}=setup();const start=await req('/api/jam');assert.equal(start.status,200);assert.equal(start.headers.get('access-control-allow-origin'),'https://ianakiles.github.io');assert.equal((await start.json()).active,false);
 const payload={active:true,link:'https://spotify.link/test-jam',qrImage:image,revision:''};
 const saved=await put(payload);assert.equal(saved.status,200);const data=await saved.json();assert.ok(data.revision);
 const student=await(await req('/api/jam')).json();assert.equal(student.link,payload.link);assert.equal(student.qrImage,image);
 assert.equal((await put({...payload,link:'https://spotify.link/new-jam'})).status,409);
 assert.equal((await put({...payload,revision:data.revision,link:'https://open.spotify.com/jam/test'})).status,200);
 const current=await(await req('/api/jam')).json();assert.equal((await put({active:false,revision:current.revision})).status,200);
 const hidden=await(await req('/api/jam')).json();assert.equal(hidden.active,false);assert.equal(hidden.link,'');assert.equal(hidden.qrImage,'');
});
test('Authorization, CSRF, link and upload validation',async()=>{
 const {req,put,admin}=setup();assert.equal((await req('/api/admin/jam')).status,403);
 assert.equal((await req('/api/admin/jam',{headers:{...admin,'oai-authenticated-user-email':'student@example.test'}})).status,403);
 assert.equal((await req('/api/admin/jam',{headers:{'oai-authenticated-user-email':'teacher@example.test'}})).status,403);
 assert.equal((await req('/admin')).status,302);const page=await req('/admin',{headers:admin});assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 const valid={active:true,revision:'',link:'https://spotify.link/valid',qrImage:image};
 assert.equal((await put(valid,{Origin:'https://attacker.example'})).status,403);
 for(const link of ['javascript:alert(1)','https://spotify.link.evil.test/jam','https://evil.test','http://spotify.link/jam','https://user:password@spotify.link/jam','https://spotify.link:8080/jam','https://open.spotify.com/'])assert.equal((await put({...valid,link})).status,400,link);
 for(const qrImage of ['data:image/svg+xml;base64,AAAA','data:image/png;base64,abcd',image+'<script>'])assert.equal((await put({...valid,qrImage})).status,400);
 assert.equal((await put({...valid,qrImage:'x'.repeat(760000)})).status,413);
 assert.equal((await req('/api/admin/jam',{method:'POST',headers:admin})).status,405);
 assert.equal((await req('/unknown')).status,404);assert.equal((await req('/api/jam')).headers.get('cache-control'),'no-store');
});
test('Storage failures are reported',async()=>{
 const {req,env,put}=setup();env.BUCKET.get=async()=>{throw Error('offline');};assert.equal((await req('/api/jam')).status,503);
 env.BUCKET.put=async()=>{throw Error('offline');};assert.equal((await put({active:true,revision:'',link:'https://spotify.link/test',qrImage:image})).status,503);
});
test('QR library creates expected finder pattern and client reserves quiet zone',()=>{
 const context=vm.createContext({});vm.runInContext(readFileSync('qrcode.js','utf8'),context);
 const qr=context.qrcode(0,'M');qr.addData('https://spotify.link/test-jam','Byte');qr.make();
 assert.ok(qr.getModuleCount()>=21);assert.equal(qr.isDark(0,0),true);assert.equal(qr.isDark(1,1),false);assert.match(readFileSync('admin.js','utf8'),/border=4/);
});
