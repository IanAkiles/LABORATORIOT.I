import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
const replacements={
  __ADMIN_HTML__:readFileSync('admin.html','utf8'),
  __ADMIN_JS__:readFileSync('admin.js','utf8'),
  __QR_JS__:readFileSync('qrcode.js','utf8')
};
let worker=readFileSync('worker/index.js','utf8')+'\n'+readFileSync('worker/spotify.js','utf8');
for(const [key,value] of Object.entries(replacements)) worker=worker.replace(key,()=>JSON.stringify(value));
mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/server/index.js',worker);copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Serviço da Jam preparado.');

