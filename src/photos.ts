import { clamp, decode, demoId, png, surface } from './model'
import type { Bounds, GeometryData, Point, StoredPhoto } from './model'

import { buildTerminal, terminalLimits } from './smtTerminal'
import { smtPhotoId } from './products'
import type { ProductId } from './products'
import { smtFocal, smtNormal, smtSilhouette } from './smtCalibration'
import { housingDepth, ncFocal, ncLimits, ncNormal, ncRevision } from './calibration'

// Landmarks are measured in a 2× inspection crop of this particular original.
const ncSilhouette = `M46 185 Q47 174 63 163 L315 30 Q345 11 369 31 L386 46
 Q393 48 402 40 Q427 25 444 43 L612 214 Q625 227 617 244
 L611 254 L609 281 L733 417 Q750 438 740 457 L722 539
 Q719 565 700 580 L431 749 Q399 772 370 750 Q363 745 356 733
 L48 400 Q29 384 29 359 L28 282 Q27 268 37 254
 L31 254 L22 236 Q19 229 27 225 L42 217 Z`
const keys: Point[] = [[319,431],[377,397],[434,365],[491,334],[546,305],
 [356,478],[415,442],[472,410],[530,375],[584,344],
 [395,522],[452,487],[510,451],[567,420],[642,411],
 [434,567],[493,531],[551,497],[608,462]]
const bezel: Point[] = [[95,208],[358,64],[375,66],[529,236],[527,250],[272,400],[249,399]]
const reader: Point[] = [[421,79],[432,74],[569,218],[562,225]]
function edgeHeight(x: number, points: Point[]) {
  if (x <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [a,b] = points[i-1], [c,d] = points[i]
    if (x <= c) return b + (d-b) * (x-a) / Math.max(.001,c-a)
  }
  return points[points.length-1][1]
}
function insideDistance(x: number, y: number, polygon: Point[]) {
  let inside = false, distance = Infinity
  for (let i=0, j=polygon.length-1; i<polygon.length; j=i++) {
    const [ax,ay]=polygon[j], [bx,by]=polygon[i], dx=bx-ax, dy=by-ay
    if ((ay>y)!==(by>y) && x < ax + dx*(y-ay)/dy) inside=!inside
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy),0,1)
    distance=Math.min(distance, Math.hypot(x-ax-t*dx,y-ay-t*dy))
  }
  return inside ? distance : -distance
}
function surfaceRelief(px: number, py: number) {
  const x=(px-158)*2, y=(py-106)*2
  let z=2.4 * clamp((insideDistance(x,y,bezel)+1)/7,0,1)
  z -= 1.6 * clamp(insideDistance(x,y,reader)/5,0,1)
  for (const [kx,ky] of keys) {
    const dx=x-kx, dy=y-ky
    if (Math.abs(dx)>54 || Math.abs(dy)>54) continue
    const u=dx*.863-dy*.505, v=dx*.505+dy*.863
    const qx=Math.max(0,Math.abs(u)-17), qy=Math.max(0,Math.abs(v)-(kx===642?27:8))
    z+=2.2*clamp((11-Math.hypot(qx,qy))/8,0,1)
  }
  return z*.5
}
function contourDistances(alpha:Uint8ClampedArray,w:number,h:number,d:string,scale:number,ox:number,oy:number){
  // Keep subpixel distance to the authored contour for clean rotated edges.
  // Only a narrow band around the silhouette needs exact distance samples.
  const path=document.createElementNS('http://www.w3.org/2000/svg','path')
  path.setAttribute('d',d)
  const sampleSpacing=Math.max(w,h)>1000?2:.75
  const length=path.getTotalLength(), steps=Math.ceil(length*scale/sampleSpacing), band=6
  const squared=new Float32Array(w*h).fill(band*band)
  let prev=path.getPointAtLength(0)
  for(let i=1;i<=steps;i++){
    const next=path.getPointAtLength(length*i/steps)
    const ax=ox+prev.x*scale,ay=oy+prev.y*scale,bx=ox+next.x*scale,by=oy+next.y*scale
    const dx=bx-ax,dy=by-ay,len2=dx*dx+dy*dy
    for(let y=Math.max(0,Math.floor(Math.min(ay,by)-band));y<Math.min(h,Math.ceil(Math.max(ay,by)+band));y++)
      for(let x=Math.max(0,Math.floor(Math.min(ax,bx)-band));x<Math.min(w,Math.ceil(Math.max(ax,bx)+band));x++){
        const px=x+.5-ax, py=y+.5-ay
        const t=len2?clamp((px*dx+py*dy)/len2,0,1):0
        const d=(px-t*dx)**2+(py-t*dy)**2
        if(d<squared[y*w+x])squared[y*w+x]=d
      }
    prev=next
  }
  return Uint8Array.from(squared,(sq,i)=>Math.round(127.5+(alpha[i*4+3]>=128?1:-1)*Math.sqrt(sq)*127.5/band))
}
function alphaBounds(bytes: Uint8ClampedArray, w: number, h: number): Bounds {
  let x0=w, y0=h, x1=-1, y1=-1
  for (let y=0;y<h;y++) for(let x=0;x<w;x++) if(bytes[(y*w+x)*4+3]>8) {
    x0=Math.min(x0,x); y0=Math.min(y0,y); x1=Math.max(x1,x); y1=Math.max(y1,y)
  }
  if (x1-x0<5 || y1-y0<5) throw Error('제품 윤곽을 더 크게 지정해 주세요.')
  return {x:x0,y:y0,w:x1-x0+1,h:y1-y0+1}
}
function reconstruct(w: number, h: number, bounds: Bounds, alpha: Uint8ClampedArray,
                     focal: number, depth: (x:number,y:number)=>number): GeometryData {
  const step=Math.max(1,Math.max(bounds.w,bounds.h)/210)
  const x0=Math.max(0,bounds.x-step), y0=Math.max(0,bounds.y-step)
  const dx=Math.min(w,bounds.x+bounds.w+step)-x0, dy=Math.min(h,bounds.y+bounds.h+step)-y0
  const cols=Math.ceil(dx/step), rows=Math.ceil(dy/step), stride=cols+1
  const positions=new Float32Array((rows+1)*stride*3)
  const indices:number[]=[]
  const cx=bounds.x+bounds.w/2, cy=bounds.y+bounds.h/2
  for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++) {
    const x=x0+dx*i/cols, y=y0+dy*j/rows, z=depth(x,y), k=j*stride+i
    // Unproject each original pixel along its reference-camera ray.
    positions.set([(x-cx)*(1-z/focal),(cy-y)*(1-z/focal),z],k*3)
    if (i===cols || j===rows) continue
    let visible=false
    // Test all source pixels inside the cell, including narrow silhouette edges.
    for(let yy=Math.max(0,Math.floor(y)-1);yy<Math.min(h,Math.ceil(y+dy/rows)+1)&&!visible;yy++)
      for(let xx=Math.max(0,Math.floor(x)-1);xx<Math.min(w,Math.ceil(x+dx/cols)+1);xx++)
        if(alpha[(yy*w+xx)*4+3]>0){visible=true;break}
    if(visible) indices.push(k,k+stride,k+1,k+1,k+stride,k+stride+1)
  }
  return {positions,indices:new Uint32Array(indices)}
}
const builtInCalibration = {
  [demoId]: {
    focal:ncFocal,normal:ncNormal,limits:ncLimits,revision:ncRevision,silhouette:ncSilhouette,scale:.5,x:158,y:106,
    depth:(bounds:Bounds)=>{
      const shell=housingDepth(bounds)
      return (x:number,y:number)=>shell(x,y)+surfaceRelief(x,y)
    }
  },
  [smtPhotoId]: {
    focal:smtFocal,normal:smtNormal,limits:terminalLimits,revision:9,silhouette:smtSilhouette,scale:1,x:0,y:0,depth:undefined
  }
}
export function calibrationRevision(id:string){
  return builtInCalibration[id as keyof typeof builtInCalibration]?.revision
}
export async function prepare(id:string, name:string, original:Blob, outline?:Point[], seam?:Point[],
                              productId:ProductId='nc7000'):Promise<StoredPhoto> {
  const image=await decode(original), w=image.width,h=image.height
  if(w*h>24000000 || w>8192 || h>8192) throw Error('사진은 24MP 이하, 한 변 8192px 이하로 업로드해 주세요.')
  const canvas=surface(w,h), ctx=canvas.getContext('2d',{willReadFrequently:true})!
  ctx.drawImage(image,0,0)
  const calibration=builtInCalibration[id as keyof typeof builtInCalibration]
  if(calibration || outline?.length) {
    const mask=surface(w,h), pen=mask.getContext('2d')!
    if(calibration) {
      const supersampling=Math.max(w,h)>1280?2:4
      const large=surface(w*supersampling,h*supersampling), path=large.getContext('2d')!
      path.scale(supersampling,supersampling);path.translate(calibration.x,calibration.y);path.scale(calibration.scale,calibration.scale)
      path.fill(new Path2D(calibration.silhouette))
      pen.imageSmoothingQuality='high';pen.drawImage(large,0,0,w,h)
    } else {
      pen.beginPath(); outline!.forEach(([x,y],i)=>i?pen.lineTo(x,y):pen.moveTo(x,y))
      pen.closePath(); pen.fill()
    }
    ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0)
  }
  const alpha=ctx.getImageData(0,0,w,h).data, bounds=alphaBounds(alpha,w,h)
  const focal=calibration?.focal??Math.max(bounds.w,bounds.h)*3.3
  const sorted=seam?.slice().sort((a,b)=>a[0]-b[0])
  const depth=calibration?.depth?.(bounds) ?? ((x:number,y:number)=>{
    const dy=y-bounds.y-bounds.h/2
    if(sorted && sorted.length>=2) return dy*.33-Math.max(0,y-edgeHeight(x,sorted))*.88
    // Shallow relief prior for an uncalibrated silhouette. Fine text stays on one surface.
    const nx=(x-bounds.x)/bounds.w, ny=(y-bounds.y)/bounds.h
    const edge=clamp(Math.min(nx,1-nx,ny,1-ny)*12,0,1)
    return bounds.h*.025*Math.sin(edge*Math.PI/2)+dy*.12
  })
  const limits=calibration?.limits ??
    (sorted?.length?{left:-8,right:8,down:-8,up:8}:{left:-4,right:4,down:-4,up:4})
  const contour=calibration && id!==smtPhotoId ? contourDistances(alpha,w,h,calibration.silhouette,calibration.scale,calibration.x,calibration.y) : undefined
  return {id,name,productId,original,cutout:await png(canvas),width:w,height:h,bounds,contour,
    focal,geometry:id===smtPhotoId?buildTerminal():reconstruct(w,h,bounds,alpha,focal,depth),limits,calibrated:!!calibration,orbitNormal:calibration?.normal,revision:calibration?.revision}
}
export async function hasTransparency(image:HTMLImageElement) {
  const c=surface(Math.min(256,image.width),Math.min(256,image.height)),ctx=c.getContext('2d')!
  ctx.drawImage(image,0,0,c.width,c.height)
  const bytes=ctx.getImageData(0,0,c.width,c.height).data
  let clear=0,opaque=0
  for(let i=3;i<bytes.length;i+=4){if(bytes[i]<16)clear++;if(bytes[i]>220)opaque++}
  return clear>bytes.length*.0025 && opaque>0
}
let connection:Promise<IDBDatabase>|undefined
function database(){
  return connection??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('nc7000-perspective-studio',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('photos',{keyPath:'id'})
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
  })
}
export async function savePhoto(photo:StoredPhoto) {
  const db=await database()
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('photos','readwrite')
    tx.objectStore('photos').put(photo)
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
  })
}
export async function readPhotos():Promise<StoredPhoto[]> {
  const db=await database()
  return new Promise((resolve,reject)=>{
    const q=db.transaction('photos').objectStore('photos').getAll()
    q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)
  })
}
export async function fingerprint(file:Blob) {
  const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
  return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('')
}
