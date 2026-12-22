import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const license='/*! Microsoft MSAL Browser and MSAL Common\n'+read('node_modules/@azure/msal-browser/LICENSE')+'\n*/\n';
async function script(file){
 const result=await build({entryPoints:[file],format:'iife',platform:'browser',bundle:true,minify:true,target:'es2020',write:false,legalComments:'inline',supported:{'inline-script':true}});
 const code=license+result.outputFiles[0].text;
 if(/<\/script/i.test(code))throw Error('Unsafe script terminator');
 return '<script>'+code+'</script>';
}
mkdirSync('dist',{recursive:true});
const main=await script('src/graph-integration.js'),callback=await script('src/redirect.js');
const index=read('index.html')
 .replace('<link rel="stylesheet" href="./ward.css">',()=>'<style>'+read('ward.css')+'</style>')
 .replace('<script src="./date-time.js"></script>',()=>'<script>'+read('public/date-time.js')+'</script>')
 .replace('<script type="module" src="/src/graph-integration.js"></script>',()=>main);
const bridge=read('redirect.html').replace('<script type="module" src="/src/redirect.js"></script>',()=>callback);
for(const [name,html] of Object.entries({'index.html':index,'redirect.html':bridge})){
 if(/<script[^>]* src=/.test(html.replace('<script src="./config.js?v=202"></script>',''))||html.includes('/PCOC/assets/'))throw Error('Unexpected dependency');
 writeFileSync('dist/'+name,html);
 console.log(name,Buffer.byteLength(html));
}
copyFileSync('public/config.js','dist/config.js');
