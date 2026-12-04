import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {createServer,preview} from 'vite'
import {PerspectiveCamera,Matrix4} from 'three'

const out=resolve('.test-results')
await mkdir(out,{recursive:true})
const exe=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
if(!exe)throw Error('Set CHROME_PATH to Chrome or Edge.')
const server=await preview({preview:{port:0,host:'127.0.0.1'}})
const address='http://127.0.0.1:'+server.httpServer.address().port
let browser
const results={}
try{
 browser=await chromium.launch({executablePath:exe,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
 const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,permissions:['clipboard-read','clipboard-write']})
 const page=await context.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')console.error('Browser:',m.text())})
 await page.goto(address)
 page.setDefaultTimeout(15000)
 const button=(name)=>page.getByRole('button',{name,exact:true})
 const field=name=>page.getByRole('spinbutton',{name:name+' 직접 입력',exact:true})
 const tab=async name=>page.getByRole('tab',{name,exact:true}).click()
 const input=async(name,v)=>{await field(name).fill(String(v));await field(name).press('Enter')}
 async function download(name){
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:90000}),button('PNG 내보내기').click({timeout:90000})])
   const path=resolve(out,name);await download.saveAs(path)
   return (await readFile(path)).toString('base64')
 }
 async function countHoles(encoded){return await page.evaluate(async encoded=>{
     const image=await createImageBitmap(await (await fetch('data:image/png;base64,'+encoded)).blob())
     const c=document.createElement('canvas');c.width=image.width;c.height=image.height
     const ctx=c.getContext('2d');ctx.drawImage(image,0,0)
     const w=c.width,h=c.height,data=ctx.getImageData(0,0,w,h).data
     const visited=new Uint8Array(w*h),queue=new Uint32Array(w*h)
     let head=0,tail=0
     function add(n){if(!visited[n]&&data[4*n+3]<8){visited[n]=1;queue[tail++]=n}}
     for(let x=0;x<w;x++){add(x);add((h-1)*w+x)}
     for(let y=0;y<h;y++){add(y*w);add(y*w+w-1)}
     while(head<tail){
       const n=queue[head++],x=n%w,y=Math.floor(n/w)
       if(x)add(n-1);if(x+1<w)add(n+1);if(y)add(n-w);if(y+1<h)add(n+w)
     }
     let holes=0,solid=0
     for(let n=0;n<w*h;n++){if(data[4*n+3]<8&&!visited[n])holes++;if(data[4*n+3]===255)solid++}
     return {holes,solid}
   },encoded)}
 async function stats(data){
   return page.evaluate(async encoded=>{
     const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode()
     const c=document.createElement('canvas');c.width=img.width;c.height=img.height
     const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const raw=ctx.getImageData(0,0,c.width,c.height).data
     let transparent=0,opaque=0,white=0
     for(let i=0;i<raw.length;i+=4){if(raw[i+3]===0)transparent++;if(raw[i+3]===255){opaque++;if(Math.min(raw[i],raw[i+1],raw[i+2])>225)white++}}
     return {width:c.width,height:c.height,transparent,opaque,white}
   },data)
 }
 await page.locator('.webgl canvas').waitFor()
 await page.waitForFunction(()=>document.querySelector('.thumb img')?.naturalWidth===660)
 await page.evaluate(()=>document.fonts.ready)
 await page.waitForTimeout(450)
 await page.screenshot({path:resolve(out,'studio-desktop.png')})
 const native=await download('NC-7000-original.png')
 results.native=await stats(native);assert(results.native.transparent>10000 && results.native.white>28000)
 const compareOriginal=(encoded,photoId)=>page.evaluate(async ({encoded,photoId})=>{
  const request=indexedDB.open('nc7000-perspective-studio',1)
  const db=await new Promise(r=>request.onsuccess=()=>r(request.result))
  const get=db.transaction('photos').objectStore('photos').get(photoId)
  const record=await new Promise(r=>get.onsuccess=()=>r(get.result));db.close()
  async function pixels(src){
    const im=await createImageBitmap(src),can=document.createElement('canvas');can.width=im.width;can.height=im.height
    const ctx=can.getContext('2d');ctx.drawImage(im,0,0);return {w:im.width,h:im.height,data:ctx.getImageData(0,0,im.width,im.height).data}
  }
  const source=await pixels(record.original),mask=await pixels(record.cutout),output=await pixels(await(await fetch('data:image/png;base64,'+encoded)).blob())
  let xmin=mask.w,ymin=mask.h
  for(let i=3;i<mask.data.length;i+=4)if(mask.data[i]){const pos=(i-3)/4;xmin=Math.min(xmin,pos%mask.w);ymin=Math.min(ymin,Math.floor(pos/mask.w))}
  let checked=0,mismatched=0,missingInside=0
  for(let y=0;y<source.h;y++)for(let x=0;x<source.w;x++){
   const i=(y*source.w+x)*4;if(mask.data[i+3]!==255)continue
   checked++;const j=((y-ymin)*output.w+x-xmin)*4
   if(output.data[j+3]!==255)missingInside++
   if([0,1,2].some(k=>source.data[i+k]!==output.data[j+k]))mismatched++
  }
  return {checked,mismatched,missingInside}
 },{encoded,photoId})
 results.zeroPixelTest=await compareOriginal(native,'nc7000-calibration-1')
 assert(results.zeroPixelTest.checked>65000);assert.equal(results.zeroPixelTest.mismatched,0);assert.equal(results.zeroPixelTest.missingInside,0)
 const meta=await page.evaluate(async()=>{
   const req=indexedDB.open('nc7000-perspective-studio',1),db=await new Promise(r=>req.onsuccess=()=>r(req.result))
   const q=db.transaction('photos').objectStore('photos').get('nc7000-calibration-1')
   const rec=await new Promise(r=>q.onsuccess=()=>r(q.result));db.close()
   return {focal:rec.focal,calibrated:rec.calibrated,limits:rec.limits}
 })
 assert.deepEqual(meta.limits,{left:-30,right:30,down:-30,up:30})
 const verifier=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'})
 let frames=[]
 try{
   const {cameraPose}=await verifier.ssrLoadModule('/src/render.ts')
   for(const yaw of [-30,0,30])for(const pitch of [-30,0,30]){
     const camera=new PerspectiveCamera()
     cameraPose(camera,meta,{yaw,pitch},2,2,1,0,0)
     frames.push(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray())
   }
 }finally{await verifier.close()}
 results.textGeometry=await page.evaluate(async frames=>{
   const req=indexedDB.open('nc7000-perspective-studio',1), db=await new Promise(r=>req.onsuccess=()=>r(req.result))
   const query=db.transaction('photos').objectStore('photos').get('nc7000-calibration-1')
   const p=await new Promise(r=>query.onsuccess=()=>r(query.result));db.close()
   const {positions,indices}=p.geometry,cx=p.bounds.x+p.bounds.w/2,cy=p.bounds.y+p.bounds.h/2,f=p.focal
   const project=(i,m)=>{
     const x=positions[i*3],y=positions[i*3+1],z=positions[i*3+2]
     const d=m[3]*x+m[7]*y+m[11]*z+m[15]
     return [cx+(m[0]*x+m[4]*y+m[8]*z+m[12])/d,cy-(m[1]*x+m[5]*y+m[9]*z+m[13])/d]
   }
   function inside([x,y],q){
     const signs=q.map(([a,b],i)=>{const [c,d]=q[(i+1)%q.length];return Math.sign((c-a)*(y-b)-(d-b)*(x-a))})
     return signs.every(v=>v>=0)||signs.every(v=>v<=0)
   }
   const regions=[[[240,216],[333,166],[387,220],[290,275]],[[301,319],[430,247],[503,326],[375,405]]]
   const area=([u,v,w])=>(v[0]-u[0])*(w[1]-u[1])-(v[1]-u[1])*(w[0]-u[0])
   let count=0,flipped=0,minimumRatio=Infinity,maximumRatio=0
   for(let i=0;i<indices.length;i+=3){
     const ids=[indices[i],indices[i+1],indices[i+2]],q=ids.map(k=>project(k,frames[4]))
     if(!regions.some(r=>q.every(pt=>inside(pt,r))))continue
     const original=area(q)
     for(const m of frames){
       const ratio=area(ids.map(k=>project(k,m)))/original
       count++;if(ratio<=0)flipped++
       minimumRatio=Math.min(minimumRatio,ratio);maximumRatio=Math.max(maximumRatio,ratio)
     }
   }
   return {evaluations:count,flipped,minimumRatio,maximumRatio}
 },frames)
 assert(results.textGeometry.evaluations>10000 && results.textGeometry.flipped===0 && results.textGeometry.minimumRatio>.10)
 const poses=[[10,-10],[0,0],[-30,0],[30,0],[0,-30],[0,30],[-30,-30],[30,-30],[-30,30],[30,30]]
 results.renderedPoses=[]
 await input('확대율',110)
 for(const [yaw,pitch] of poses){
   await input('좌우 회전',yaw);await input('상하 회전',pitch)
   const bytes=await download(`new_${yaw}_${pitch}.png`)
   const holes=await countHoles(bytes)
   assert(holes.solid>35000);assert.equal(holes.holes,0,`transparent hole at ${yaw},${pitch}`)
   results.renderedPoses.push({yaw,pitch,holes:holes.holes})
 }
 await button('기준 시점 복귀').click();await button('화면에 맞추기').click()
 const stage=page.locator('.stage'),rect=await stage.boundingBox(),mid=[rect.x+rect.width/2,rect.y+rect.height/2]
 await page.mouse.move(...mid);await page.mouse.down();await page.mouse.move(mid[0]+100,mid[1]-45,{steps:12});await page.mouse.up()
 await page.waitForTimeout(400)
 assert(+await field('좌우 회전').inputValue()>5);assert(+await field('상하 회전').inputValue()>2)
 assert.equal(await page.locator('.photo-card[aria-pressed=true]').count(),1)
 for(const n of ['좌우 회전','상하 회전']){
   const range=page.getByRole('slider',{name:n,exact:true})
   assert.equal(await range.getAttribute('min'),'-30');assert.equal(await range.getAttribute('max'),'30')
   await range.fill('30')
   await page.waitForFunction(name=>document.querySelector('input[aria-label="'+name+' 직접 입력"]').value==='30',n)
   assert.equal(await field(n).inputValue(),'30')
   await input(n,-40);assert.equal(await field(n).inputValue(),'-30')
 }
 await input('상하 회전',16)
 const rotated=await download('NC-7000-rotated.png');results.rotated=await stats(rotated)
 assert.notEqual(rotated,native);assert(results.rotated.opaque>48000)
 await button('원본 비교').click();await page.getByRole('slider',{name:'원본 비교 경계'}).fill('64')
 await page.screenshot({path:resolve(out,'studio-compare.png')});await button('원본 비교').click()
 await page.mouse.move(...mid);await page.mouse.wheel(0,-180);await page.waitForTimeout(100);assert(+await field('확대율').inputValue()>100)
 await button('이동').click();await page.mouse.move(...mid);await page.mouse.down();await page.mouse.move(mid[0]+25,mid[1]+25,{steps:4});await page.mouse.up()
 await button('화면에 맞추기').click();await page.waitForFunction(()=>document.querySelector('input[aria-label="확대율 직접 입력"]').value==='100');assert.equal(await field('확대율').inputValue(),'100')
 await tab('보정');await input('밝기',10);await input('색온도',18);await input('대비',8)
 await page.getByRole('switch',{name:'그림자 표시'}).click();await input('그림자 강도',48)
 const graded=await download('NC-7000-graded.png');assert.notEqual(graded,rotated)
 await tab('출력');await button('2048px').click()
 const two=await download('NC-7000-2048.png');results.two=await stats(two);assert.equal(Math.max(results.two.width,results.two.height),2048)
 await button('4096px').click()
 const four=await download('NC-7000-4096.png');results.four=await stats(four);assert.equal(Math.max(results.four.width,results.four.height),4096)
 await button('원본 해상도').click();await page.getByRole('switch',{name:'불필요한 여백 제거'}).click();await button('흰색').click()
 const framed=await download('NC-7000-framed.png');const white=await stats(framed);assert.equal(white.width,660);assert.equal(white.height,525);assert.equal(white.transparent,0)
 await button('이미지 복사').click()
 await page.getByRole('status').filter({hasText:'클립보드에 복사'}).waitFor()
 results.clipboard=await page.evaluate(async()=> (await navigator.clipboard.read()).some(v=>v.types.includes('image/png')))
 assert(results.clipboard)
 await page.reload();await field('좌우 회전').waitFor();assert.equal(await field('좌우 회전').inputValue(),'-30')
 await button('기준 시점 복귀').click();await page.waitForFunction(()=>document.querySelector('input[aria-label="좌우 회전 직접 입력"]').value==='0');assert.equal(await field('좌우 회전').inputValue(),'0')
 // Feed the exported transparent cutout back through the public import flow.
 await page.locator('input[type=file]').setInputFiles(resolve(out,'NC-7000-original.png'))
 await button('경계 생략하고 추가').click()
 await page.waitForFunction(()=>document.querySelectorAll('.photo-card').length===2)
 assert.equal(await field('좌우 회전').getAttribute('max'),'4')
 await page.locator('input[type=file]').setInputFiles(resolve(out,'NC-7000-original.png'))
 await page.waitForTimeout(220);assert.equal(await page.locator('.photo-card').count(),2)
 await page.locator('.photo-card').first().click()
 await page.locator('.detail-list button').nth(1).click();await page.getByRole('dialog',{name:'원본 디테일'}).waitFor();await button('닫기').click()
 // Match a visible left-housing patch on the original and on its reimported cutout.
 await button('보조 사진 연결').click()
 const bounds=await page.evaluate(async()=>{
   const im=document.querySelector('.photo-card.selected img')
   const req=indexedDB.open('nc7000-perspective-studio',1)
   const db=await new Promise(r=>req.onsuccess=()=>r(req.result))
   const get=db.transaction('photos').objectStore('photos').get('nc7000-calibration-1')
   const record=await new Promise(r=>get.onsuccess=()=>r(get.result));db.close()
   const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight
   const ctx=c.getContext('2d');ctx.drawImage(await createImageBitmap(record.cutout),0,0)
   const data=ctx.getImageData(0,0,c.width,c.height).data
   let x=c.width,y=c.height
   for(let i=3;i<data.length;i+=4)if(data[i]){const j=(i-3)/4;x=Math.min(x,j%c.width);y=Math.min(y,Math.floor(j/c.width))}
   return {x,y}
 })
 const points=[[190,277],[202,282],[229,321],[213,312]]
 async function mark(name,coords){
   const svg=page.getByRole('img',{name:name+' 대응점 지정',exact:true})
   for(const [x,y] of coords){
     const screen=await svg.evaluate((el,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(el.getScreenCTM());return [p.x,p.y]},[x,y])
     await page.mouse.click(...screen)
   }
 }
 await mark('기준 사진',points);await mark('보조 사진',points.map(([x,y])=>[x-bounds.x,y-bounds.y]))
 await button('텍스처 연결').click()
 await button('보조 텍스처 편집').waitFor()
 await input('좌우 회전',-12)
 const supported=await download('NC-7000-support.png');assert((await stats(supported)).opaque>50000)
 // Reopen an older cached calibration with an existing support registration and edit.
 await page.evaluate(async()=>{
   const req=indexedDB.open('nc7000-perspective-studio',1)
   const db=await new Promise(r=>req.onsuccess=()=>r(req.result))
   await new Promise((resolve,reject)=>{
     const tx=db.transaction('photos','readwrite'),store=tx.objectStore('photos'),q=store.get('nc7000-calibration-1')
     q.onsuccess=()=>{const old=q.result;delete old.revision;delete old.contour
       old.limits={left:-16,right:10,down:-10,up:16};old.focal=1200;store.put(old)}
     tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)
   });db.close()
 })
 await page.reload();await field('좌우 회전').waitFor();assert.equal(await page.locator('.photo-card').count(),2)
 assert.equal(await field('좌우 회전').getAttribute('max'),'30')
 assert.equal(await field('좌우 회전').inputValue(),'-12');results.cacheUpgrade=true
 await button('보조 텍스처 편집').click();await button('연결 해제').click()
 await button('보조 사진 연결').waitFor();results.multiViewRegistration=true
 // An opaque upload requires an explicit silhouette. White pixels inside it must survive.
 const opaque=await page.evaluate(async()=>{
  const c=document.createElement('canvas');c.width=120;c.height=90;const ctx=c.getContext('2d')
  ctx.fillStyle='#eeeeee';ctx.fillRect(0,0,120,90);ctx.fillStyle='#ffffff';ctx.fillRect(15,15,90,60)
  ctx.fillStyle='#263748';ctx.fillRect(25,28,68,10);ctx.fillRect(37,50,24,8)
  return c.toDataURL('image/png').split(',')[1]
 })
 await page.locator('input[type=file]').setInputFiles({name:'opaque-test.png',mimeType:'image/png',buffer:Buffer.from(opaque,'base64')})
 await page.getByRole('heading',{name:'제품 윤곽 선택'}).waitFor()
 const trace=page.locator('.trace-wrap svg')
 async function clickTrace(coords){for(const [x,y] of coords){const pt=await trace.evaluate((el,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(el.getScreenCTM());return [p.x,p.y]},[x,y]);await page.mouse.click(...pt)}}
 await clickTrace([[15,15],[105,15],[105,75],[15,75]]);await button('윤곽 적용').click()
 await clickTrace([[16,61],[104,61]]);await button('사진 추가').click()
 await page.waitForFunction(()=>document.querySelectorAll('.photo-card').length===3)
 assert.equal(await field('상하 회전').getAttribute('max'),'8')
 const masked=await download('opaque-test-cutout.png')
 const matte=await stats(masked);assert(matte.white>4100 && matte.width<=91 && matte.height<=61);results.manualMask=true
 await page.locator('.photo-card').first().click()
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:resolve(out,'studio-mobile.png'),fullPage:true})
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth))
 await page.setViewportSize({width:1440,height:900})
 async function chooseProduct(target,name){
   await target.locator('.product-select').click()
   await target.getByRole('button',{name,exact:true}).click()
 }
 const ncAngle=await field('좌우 회전').inputValue()
 await chooseProduct(page,'SMT-T266')
 await page.waitForFunction(()=>document.querySelector('.thumb img')?.naturalWidth===640)
 assert.equal(await page.locator('.photo-card').count(),1)
 assert.equal(await button('보조 사진 연결').count(),0)
 assert.equal(await field('좌우 회전').inputValue(),'0')
 await page.locator('.detail-list button').first().click()
 await page.getByText('원본 디테일 · SMT-T266',{exact:true}).waitFor()
 await button('닫기').click()
 const t266=await download('SMT-T266-original.png')
 results.smtPixels=await compareOriginal(t266,'smt-t266-calibration-1')
 assert(results.smtPixels.checked>140000)
 assert.equal(results.smtPixels.mismatched,0);assert.equal(results.smtPixels.missingInside,0)
 const t266Stats=await stats(t266)
 assert(t266Stats.transparent>55000 && t266Stats.white>70000)
 assert.equal(await field('좌우 회전').getAttribute('min'),'-132')
 assert.equal(await field('상하 회전').getAttribute('min'),'-32')
 await input('좌우 회전',20);await input('상하 회전',-18)
 const [smtExport]=await Promise.all([page.waitForEvent('download',{timeout:90000}),button('PNG 내보내기').click({timeout:90000})])
 assert.equal(smtExport.suggestedFilename(),'SMT-T266_통합 모델_X20.0_Y-18.0.png')
 const rotatedSmtPath=resolve(out,'SMT-T266-rotated.png')
 await smtExport.saveAs(rotatedSmtPath)
 const rotatedSmt=(await readFile(rotatedSmtPath)).toString('base64')
 assert.notEqual(rotatedSmt,t266);assert((await stats(rotatedSmt)).opaque>100000)
 const modelCard=page.locator('.photo-card.selected')
 const terminalViews={}
 for(const name of ['좌측면','좌측 사선','우측면','상단']){
   await button(name).click()
   assert.equal(await modelCard.count(),1)
   assert.equal(await page.locator('.photo-card').count(),1)
   const data=await download('SMT-T266-'+name+'.png')
   const measure=await stats(data)
   assert(measure.opaque>70000 && measure.transparent>1000)
   const {holes}=await countHoles(data)
   assert.equal(holes,0,name+' 내부 투명 픽셀')
   terminalViews[name]={...measure,holes}
 }
 for(const [yaw,pitch] of [[-30,-30],[-42,30],[30,-30]]){
   await input('좌우 회전',yaw);await input('상하 회전',pitch)
   const bytes=await download('SMT-T266-X'+yaw+'-Y'+pitch+'.png')
   const {holes}=await countHoles(bytes)
   assert.equal(holes,0,'SMT-T266 몸체 내부 투명 픽셀')
   terminalViews[yaw+','+pitch]={holes}
 }
 results.smtUnifiedViews=terminalViews
 await input('좌우 회전',20);await input('상하 회전',-18)
 results.smtSideViews=true
 await page.locator('.photo-card').first().click()
 await page.locator('input[type=file]').setInputFiles({name:'smt-cutout.png',mimeType:'image/png',buffer:Buffer.from(t266,'base64')})
 await button('경계 생략하고 추가').click()
 await page.waitForFunction(()=>document.querySelectorAll('.photo-card').length===2)
 await page.locator('.photo-card').first().click()
 await chooseProduct(page,'NC-7000')
 assert.equal(await page.locator('.photo-card').count(),3)
 assert.equal(await field('좌우 회전').inputValue(),ncAngle)
 await chooseProduct(page,'SMT-T266')
 assert.equal(await field('좌우 회전').inputValue(),'20')
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('perspective-studio-edit-v1')||'{}').id==='smt-t266-calibration-1')
 await page.reload()
 await page.waitForFunction(()=>document.querySelector('.product-select strong')?.textContent==='SMT-T266',undefined,{timeout:45000})
 assert.equal(await field('좌우 회전').inputValue(),'20')
 assert.equal(await page.locator('.photo-card').count(),2)
 results.productSwitching=true
 // Double-click distribution must start from disk without an HTTP origin or remote assets.
 const standalone=await context.newPage()
 const external=[];standalone.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
 await standalone.goto(pathToFileURL(resolve('Product Perspective Studio.html')).href)
 await standalone.locator('.webgl canvas').waitFor({timeout:60000})
 await standalone.waitForFunction(()=>document.querySelector('.thumb img')?.naturalWidth===660)
 await chooseProduct(standalone,'SMT-T266')
 await standalone.waitForFunction(()=>document.querySelector('.thumb img')?.naturalWidth===640)
 const [offlineDownload]=await Promise.all([standalone.waitForEvent('download',{timeout:90000}),standalone.getByRole('button',{name:'PNG 내보내기',exact:true}).click({timeout:90000})])
 assert(offlineDownload.suggestedFilename().startsWith('SMT-T266_'))
 assert.deepEqual(external,[]);results.standalone=true
 assert.deepEqual(errors,[]);results.pageErrors=errors
 console.log(JSON.stringify(results,null,2));await writeFile(resolve(out,'results.json'),JSON.stringify(results,null,2))
} finally{await browser?.close();await new Promise(r=>server.httpServer.close(r))}
