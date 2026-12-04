import {readFile, readdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'

const dist='dist'
const asset=async path=>readFile(join(dist,path))
const uri=async (path,mime)=>'data:'+mime+';base64,'+(await asset(path)).toString('base64')
let html=await readFile(join(dist,'index.html'),'utf8')
const jsTag=html.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/)
const cssTag=html.match(/<link\b[^>]*\bhref="([^"]+\.css)"[^>]*>/)
if(!jsTag||!cssTag)throw Error('Vite entry files missing')
const icon=await uri('studio.svg','image/svg+xml')
let js=(await asset(jsTag[1])).toString('utf8')
for(const filename of await readdir(join(dist,'photos'))){
  if(!filename.endsWith('.png')) continue;
  const path='photos/'+filename
  js=js.replaceAll('/'+path,await uri(path,'image/png'))
}
js=js.replaceAll('/studio.svg',icon)
let css=(await asset(cssTag[1])).toString('utf8')
const fontData=new Map()
for(const m of css.matchAll(/url\(([^)]+\.woff2)\)/g))fontData.set(m[1],await uri(m[1],'font/woff2'))
for(const match of css.matchAll(/url\(([^)]+\.woff2)\)/g)){
  css=css.replace(match[0],()=>`url(${fontData.get(match[1])})`)
}
function inline(){
  html=html.replace('/studio.svg',()=>icon)
  html=html.replace(jsTag[0],()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
  return html.replace(cssTag[0],()=>'<style>'+css+'</style>')
}
await writeFile('Product Perspective Studio.html',inline())
console.log('Standalone editor saved to Product Perspective Studio.html')
