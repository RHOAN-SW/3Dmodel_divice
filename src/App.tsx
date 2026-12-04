import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, CloudUpload, Copy, Download, FileImage, FolderOpen, Link2, Layers2, LibraryBig, LoaderCircle, Monitor, RotateCcw, Scan, ScanEye, X } from 'lucide-react'
import { decode, defaults, degrees, demoId, hydrate } from './model'
import type { Photo, Point, Settings, StoredPhoto, Support } from './model'
import { catalogPhotos, products, referencePhotos, smtPhotoId } from './products'
import { terminalLimits } from './smtTerminal'
import type { TerminalGeometry } from './smtTerminal'
import type { DetailRegion, ProductId } from './products'
import { calibrationRevision, fingerprint, hasTransparency, prepare, readPhotos, savePhoto } from './photos'
import { exportImage } from './render'
import { Controls } from './Controls'
import { Viewer } from './Viewer'
import { ImportDialog } from './ImportDialog'
import { SupportDialog } from './SupportDialog'
import './styles.css'

const storageKey='perspective-studio-edit-v1'
type Session={id?:string;edits:Record<string,Settings>}
function restore():Session{
  try {const v=JSON.parse(localStorage.getItem(storageKey)||'{}');return {id:referencePhotos.some(ref=>ref.photoId===v.id)?smtPhotoId:v.id,edits:v.edits||{}}}
  catch{return {edits:{}}}
}
function DetailCrop({photo,region}:{photo:Photo;region:DetailRegion}){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{const ctx=ref.current!.getContext('2d')!;ctx.drawImage((region.sourceIndex!==undefined?photo.terminal?.sources[region.sourceIndex]:undefined)??photo.source,region.x,region.y,region.w,region.h,0,0,region.w,region.h)},[photo,region])
  return <canvas ref={ref} width={region.w} height={region.h} aria-label={region.title}/>
}
let initialLoad:Promise<{photos:Photo[];saved:boolean}>|undefined
async function bootstrap(){
  let saved=true
  const records:StoredPhoto[]=await readPhotos().catch(()=>{saved=false;return []})
  const builtIns=await Promise.all(Object.values(products).map(async product=>{
    const previous=records.find(p=>p.id===product.photoId)
    if(previous && previous.revision===calibrationRevision(product.photoId)) return previous
    let original=previous?.original
    if(!original){
      const res=await fetch(product.imageUrl)
      if(!res.ok)throw Error(`${products[product.id].label} ${product.photoName} 사진을 불러오지 못했습니다.`)
      original=await res.blob()
    }
    const ready=await prepare(product.photoId,previous?.name??product.photoName,original,undefined,undefined,product.id)
    ready.support=previous?.support
    await savePhoto(ready).catch(()=>{saved=false})
    return ready
  }))
  const builtInIds=new Set(catalogPhotos.map(entry=>entry.photoId))
  const ordered=[...builtIns,...records.filter(photo=>!builtInIds.has(photo.id))]
  const photos=await Promise.all(ordered.map(hydrate))
  for(const p of photos)if(p.support)p.supportImage=photos.find(other=>other.id===p.support!.photoId)?.image
  const base=photos.find(p=>p.id===smtPhotoId)!
  const references=await Promise.all(referencePhotos.map(async ref=>{
    const previous=records.find(p=>p.id===ref.photoId)
    if(previous)return previous.original
    const res=await fetch(ref.imageUrl)
    if(!res.ok)throw Error(ref.photoName+' 원본을 불러오지 못했습니다.')
    return res.blob()
  }))
  const detailSources=await Promise.all(['/photos/smt-detail-front.png','/photos/smt-detail-top.png','/photos/smt-detail-keypad.png','/photos/smt-detail-bezel.png'].map(async path=>{
    const res=await fetch(path)
    if(!res.ok)throw Error('SMT-T266 보정 사진을 열지 못했습니다.')
    return res.blob()
  }))
  references.push(...detailSources)
  const images=await Promise.all(references.map(blob=>decode(blob,true)))
  base.terminal={geometry:base.geometry as TerminalGeometry,sources:[base.source,...images],references}
  base.limits=terminalLimits
  base.name='통합 모델'
  return {photos,saved}
}
type QueuedPhoto={file:File;productId:ProductId}
type Pending=QueuedPhoto & {transparent:boolean;id:string}
export default function App(){
  const [session,setSession]=useState(restore),[photos,setPhotos]=useState<Photo[]>([]),[id,setId]=useState(session.id||demoId)
  const [status,setStatus]=useState('사진 준비 중'),[error,setError]=useState(''),[tab,setTab]=useState('시점')
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[help,setHelp]=useState(false),[detail,setDetail]=useState<number|null>(null)
  const [pending,setPending]=useState<Pending|null>(null),[dragOver,setDragOver]=useState(false),[motionId,setMotionId]=useState(0)
  const [productMenu,setProductMenu]=useState(false)
  const fileInput=useRef<HTMLInputElement>(null),files=useRef<QueuedPhoto[]>([]),activeQueue=useRef(false),catalog=useRef<Photo[]>([])
  const noStorage=useRef(false), demoHashes=useRef(new Map<string,string>())
  const lastPhoto=useRef<Partial<Record<ProductId,string>>>({})
  const [supportOpen,setSupportOpen]=useState(false)
  const photo=photos.find(p=>p.id===id)||photos[0]
  const product=products[photo?.productId??'nc7000']
  const productPhotos=photos.filter(p=>(p.productId??'nc7000')===product.id)
  const areas=catalogPhotos.find(p=>p.photoId===photo?.id)?.details??product.details
  const s={...defaults,...session.edits[photo?.id]}
  useEffect(()=>{let running=true;(initialLoad??=bootstrap()).then(result=>{
    if(!running)return
    catalog.current=result.photos;setPhotos(result.photos)
    const first=result.photos.find(p=>p.id===id)||result.photos[0]
    lastPhoto.current[first.productId??'nc7000']=first.id
    setId(first.id);noStorage.current=!result.saved;setStatus(result.saved?'로컬에 저장됨':'현재 탭에서 편집 중')
  }).catch(e=>{if(running)setError(String(e.message))});return ()=>{running=false}},[])
  useEffect(()=>{
    if(!photo)return
    const handle=setTimeout(()=>{try{localStorage.setItem(storageKey,JSON.stringify({...session,id}));setStatus(noStorage.current?'현재 탭에서 편집 중':'로컬에 저장됨')}
    catch{setStatus('설정 저장 공간 부족')}},230)
    return ()=>clearTimeout(handle)
  },[id,session,photo])
  useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),4200);return ()=>clearTimeout(t)}},[notice])
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){setHelp(false);setDetail(null);setProductMenu(false);setSupportOpen(false)}}
    window.addEventListener('keydown',esc);return ()=>window.removeEventListener('keydown',esc)},[])
  const update=useCallback((v:Partial<Settings>)=>{
    setSession(old=>({...old,edits:{...old.edits,[id]:{...defaults,...old.edits[id],...v}}}))
  },[id])
  function change(v:Partial<Settings>){setMotionId(m=>m+1);update(v)}
  function select(p:Photo){lastPhoto.current[p.productId??'nc7000']=p.id;setId(p.id);setMotionId(m=>m+1);setDetail(null);setSupportOpen(false)}
  async function nextFile(){
    const queued=files.current.shift()
    if(!queued){activeQueue.current=false;setBusy(false);return}
    const {file,productId}=queued
    setBusy(true)
    try{
      if(!['image/png','image/webp','image/jpeg'].includes(file.type))throw Error('PNG, JPG, WebP 사진을 선택해 주세요.')
      if(file.size>25*1024*1024)throw Error('사진 한 장은 최대 25MB까지 추가할 수 있습니다.')
      const hash=await fingerprint(file)
      const id=productId==='nc7000'?hash:`${productId}:${hash}`
      const shared=catalog.current.find(p=>p.productId===productId && p.terminal)
      if(shared?.terminal){
        for(const blob of shared.terminal.references)if(blob.size===file.size && await fingerprint(blob)===hash){
          select(shared);setNotice('이 사진이 연결된 통합 모델을 열었습니다.');await nextFile();return
        }
      }
      const candidates=catalog.current.filter(p=>p.calibrated && p.original.size===file.size)
      await Promise.all(candidates.map(async p=>{
        if(!demoHashes.current.has(p.id))demoHashes.current.set(p.id,await fingerprint(p.original))
      }))
      const existing=catalog.current.find(p=>p.id===id||hash===demoHashes.current.get(p.id))
      if(existing){select(existing);setNotice('이미 준비한 기준 사진을 열었습니다.');await nextFile();return}
      const image=await decode(file)
      if(image.width*image.height>24000000||Math.max(image.width,image.height)>8192)throw Error('24MP 이하, 한 변 8192px 이하의 사진을 선택해 주세요.')
      setPending({file,id,productId,transparent:await hasTransparency(image)})
    }catch(e){setNotice((e as Error).message);await nextFile()}
  }
  function enqueue(list:FileList|null){if(!list?.length)return;files.current.push(...Array.from(list,file=>({file,productId:product.id})))
    if(!activeQueue.current){activeQueue.current=true;void nextFile()}}
  async function finishImport(outline?:Point[],seam?:Point[]){
    if(!pending)return
    const p=pending;setPending(null)
    try{
      const record=await prepare(p.id,p.file.name.replace(/\.[^.]+$/,''),p.file,outline,seam,p.productId)
      const ready=await hydrate(record)
      await savePhoto(record).catch(()=>{noStorage.current=true;setNotice('저장 공간이 부족하여 현재 탭에서만 편집합니다.')})
      catalog.current=[...catalog.current,ready];setPhotos(catalog.current);select(ready)
    }catch(e){setNotice((e as Error).message)}finally{await nextFile()}
  }
  async function setSupport(support?:Support,aux?:Photo){
    if(!photo||photo.terminal)return
    const {image,source,supportImage:oldSupport,reference,terminal,...record}=photo
    const next={...record,support}
    await savePhoto(next).catch(()=>{noStorage.current=true})
    const updated={...next,image,source,supportImage:aux?.image,reference}
    catalog.current=catalog.current.map(p=>p.id===photo.id?updated:p)
    setPhotos(catalog.current);setSupportOpen(false)
    setStatus(noStorage.current?'현재 탭에서 편집 중':'로컬에 저장됨')
    setNotice(support?'선택한 면에 보조 사진을 연결했습니다.':'보조 사진 연결을 해제했습니다.')
  }
  async function output(copy:boolean){
    if(!photo||busy)return
    setBusy(true);setMotionId(m=>m+1)
    try{
      if(copy&&(!navigator.clipboard?.write||typeof ClipboardItem==='undefined'))throw Error('이미지 복사에는 localhost 또는 HTTPS와 클립보드를 지원하는 브라우저가 필요합니다.')
      const result=exportImage(photo,s)
      if(copy){
        await navigator.clipboard.write([new ClipboardItem({'image/png':result.then(v=>v.blob)})])
        await result;setNotice('제품 이미지를 클립보드에 복사했습니다.')
      } else {
        const {blob,width,height}=await result, a=document.createElement('a'),url=URL.createObjectURL(blob)
        a.download=`${product.label}_${photo.name}_X${s.yaw.toFixed(1)}_Y${s.pitch.toFixed(1)}.png`
        a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
        setNotice(`${width} × ${height}px PNG를 내보냈습니다.`)
      }
    }catch(e){setNotice((e as Error).name==='NotAllowedError'?'클립보드 접근이 차단되었습니다. 브라우저 권한을 확인해 주세요.':(e as Error).message)}
    finally{setBusy(false)}
  }
  const index=Math.max(0,productPhotos.findIndex(p=>p.id===photo?.id))
  return <div className="app-shell">
    <header className="topbar"><div className="brand"><img src="/studio.svg" alt=""/><span>Perspective Studio</span></div><span className="top-rule"/><span className="app-type">제품 이미지 편집기</span>
      <div className="top-right"><span className="save-state"><span className="live-dot"/>{status}</span><span className="top-rule"/><button className="help-button" onClick={()=>setHelp(true)}><CircleHelp/><span>도움말</span></button></div>
    </header>
    <div className="workspace">
    <aside className="library"><div className="side-title"><LibraryBig/><h2>제품 라이브러리</h2></div>
      <div className="product-wrap"><button className="product-select" onClick={()=>setProductMenu(!productMenu)} aria-expanded={productMenu}>
        <span className="product-icon"><Box/></span><span><strong>{product.label}</strong><small>카드 단말기</small></span><ChevronDown/></button>
        {productMenu&&<div className="product-menu">{Object.values(products).map(option=><button key={option.id} aria-pressed={option.id===product.id} onClick={()=>{
          setProductMenu(false)
          const next=photos.find(p=>p.id===(lastPhoto.current[option.id]??option.photoId))
          if(next)select(next)
        }}><span>{option.label}</span>{option.id===product.id&&<Check/>}</button>)}</div>}</div>
      <div className="library-sect"><div className="section-label"><h3>{product.id==='smt-t266'?'편집 항목':'기준 사진'}</h3><span className="count">{productPhotos.length}</span></div>
        <input type="file" hidden multiple accept="image/png,image/jpeg,image/webp" ref={fileInput} onChange={e=>{enqueue(e.target.files);e.target.value=''}}/>
        <button className={'upload-zone '+(dragOver?'over':'')} disabled={busy||!photo} onClick={()=>fileInput.current?.click()}
          onDragOver={e=>{e.preventDefault();setDragOver(true)}} onDragLeave={()=>setDragOver(false)} onDrop={e=>{e.preventDefault();setDragOver(false);if(!busy)enqueue(e.dataTransfer.files)}}>
          <CloudUpload/><strong>사진 업로드</strong><small>JPG, PNG, WebP</small></button>
        <div className="photo-list">{productPhotos.map((p,i)=><button key={p.id} onClick={()=>select(p)} className={'photo-card '+(p.id===photo?.id?'selected':'')} aria-pressed={p.id===photo?.id}>
          <div className="thumb"><img src={p.source.src} alt={p.name+' 원본'}/><span className="photo-no">{String(i+1).padStart(2,'0')}</span>{p.id===photo?.id&&<span className="selected-check"><Check/></span>}</div>
          <div className="photo-caption"><FileImage/><div><strong>{p.name}</strong><small>{p.terminal?'원본 4장 · 디테일 보정':p.width+' × '+p.height+' px'}</small></div></div>
        </button>)}</div>
      </div>
      {!photo?.terminal&&productPhotos.length>1&&<button className="full-btn support-button" onClick={()=>setSupportOpen(true)}><Link2/>{photo?.support?'보조 텍스처 편집':'보조 사진 연결'}</button>}
      {photo?.calibrated&&<div className="detail-section"><div className="section-label"><h3>원본 디테일</h3><ScanEye/></div><div className="detail-list">{areas.map((a,i)=><button key={a.title} onClick={()=>setDetail(i)}><DetailCrop photo={photo} region={a}/><span>{a.title}</span></button>)}</div></div>}
      <div className="local-note"><Monitor/>이 기기의 작업 공간</div>
    </aside>
    <main className="editor"><div className="bread"><FolderOpen/>워크스페이스<ChevronRight/>{product.label}</div>
      <div className="editor-heading"><div><h1>시점 편집기</h1><p>원본 사진을 기반으로 제품의 촬영 각도를 조정하세요.</p></div></div>
      {photo?<><div className="view-info"><div><span className="blue-dot"/>제품 뷰어</div><span>{photo.terminal?'사진 '+photo.terminal.sources.length+'장 연결':('기준 사진 '+String(index+1).padStart(2,'0'))}<i/> {photo.name}</span></div>
        <Viewer key={photo.id} photo={photo} s={s} update={update} motionId={motionId}/>
        <div className="readouts"><div><span className="axis-letter x">X</span><span>좌우 회전</span><strong>{degrees(s.yaw)}</strong></div><div><span className="axis-letter y">Y</span><span>상하 회전</span><strong>{degrees(s.pitch)}</strong></div><div><Scan/><span>확대율</span><strong>{s.zoom}%</strong></div></div>
      </>:<div className="empty">{error?<><p>{error}</p><button className="btn" onClick={()=>location.reload()}>다시 시도</button></>:<><LoaderCircle className="spin"/>사진과 메시를 준비하고 있습니다.</>}</div>}
    </main>
    {photo&&<Controls key={photo.id} photo={photo} s={s} change={change} tab={tab} setTab={setTab}/>}
    </div>
    <footer className="action-bar"><div className="footer-file"><span className="file-glyph"><Layers2/></span><div><strong>{product.label}</strong><small>{photo?.name||'사진 준비 중'}</small></div></div>
      <button className="reset" disabled={!photo} onClick={()=>{change({yaw:0,pitch:0});setNotice('회전 각도를 초기화했습니다.')}}><RotateCcw/>각도 초기화</button>
      <div className="output-actions"><button className="output-chip" onClick={()=>setTab('출력')}><span className={'tiny-swatch bg-'+s.background}/>{s.background==='transparent'?'투명 배경':s.background==='white'?'흰색 배경':'회색 배경'}<i/> {s.resolution==='original'?'원본':s.resolution+'px'}</button>
      <button className="btn" disabled={!photo||busy} onClick={()=>output(true)}><Copy/>이미지 복사</button>
      <button className="btn primary" disabled={!photo||busy} onClick={()=>output(false)}>{busy?<LoaderCircle className="spin"/>:<Download/>}PNG 내보내기</button></div>
    </footer>
    {supportOpen&&photo&&<SupportDialog photo={photo} others={productPhotos.filter(p=>p.id!==photo.id)} onSave={setSupport} onClose={()=>setSupportOpen(false)}/>}
    {pending&&<ImportDialog key={pending.id} file={pending.file} transparent={pending.transparent} onCancel={()=>{setPending(null);void nextFile()}} onDone={finishImport}/>}
    {(help||detail!==null)&&<div className="overlay" onClick={()=>{setHelp(false);setDetail(null)}}><section role="dialog" aria-modal="true" aria-label={help?'도움말':'원본 디테일'} className="dialog" onClick={e=>e.stopPropagation()}>
      <header><div><small>{help?'Perspective Studio':`원본 디테일 · ${product.label}`}</small><h2>{help?'편집기 사용법':areas[detail!].title}</h2></div><button autoFocus className="icon-button" aria-label="닫기" onClick={()=>{setHelp(false);setDetail(null)}}><X/></button></header>
      {help?<div className="help-content"><h3>시점과 위치</h3><p>드래그로 회전하고 휠로 확대합니다. 이동 도구 또는 Shift + 드래그로 제품 위치를 조정하세요. 각도 입력은 Enter로 적용합니다.</p>
      <h3>원본 글자 확인</h3><p>원본 비교의 구분선을 움직여 LCD와 키패드를 확인하세요. 기준 각도, 확대율 100%, 기본 보정, 그림자 끄기, 원본 해상도에서 글자 픽셀을 그대로 출력합니다.</p>
      <h3>기준 사진 추가</h3><p>SMT-T266 기본 사진 네 장과 앞면·상단·키패드 보정 사진은 한 모델의 표면에 연결되어 있습니다. 직접 추가한 사진은 개별 편집 항목으로 저장합니다. 불투명 사진은 제품 외곽을 직접 표시하고, 투명 PNG는 기존 알파 채널을 사용합니다.</p>
      <h3>내보내기</h3><p>출력 탭에서 배경, 여백과 해상도를 선택하세요. 사진과 편집 값은 이 브라우저에 저장됩니다.</p></div>:
      photo&&<><div className="detail-zoom"><DetailCrop photo={photo} region={areas[detail!]}/></div><p>{areas[detail!].w} × {areas[detail!].h}px 원본 영역 확대</p></>}
    </section></div>}
    {notice&&<div role="status" className="toast"><CheckCircle2/>{notice}<button aria-label="알림 닫기" onClick={()=>setNotice('')}><X/></button></div>}
  </div>
}
