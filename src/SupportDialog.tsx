import {useState} from 'react'
import { Check, CornerUpLeft, Unlink2, X } from 'lucide-react'
import type {Photo,Point,Support} from './model'
import {registerSupport} from './support'
function Landmarks({photo,points,onPoints,label}:{photo:Photo;points:Point[];onPoints:(p:Point[])=>void;label:string}){
  return <div className="landmark-panel"><h3>{label}<span>{points.length} / 4</span></h3>
    <svg role="img" aria-label={label+' 대응점 지정'} viewBox={`0 0 ${photo.width} ${photo.height}`} onPointerDown={e=>{
      if(points.length>=4)return
      const m=e.currentTarget.getScreenCTM();if(!m)return
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse())
      onPoints([...points,[p.x,p.y]])
    }}>
      <image href={photo.source.src} width={photo.width} height={photo.height}/>
      <polygon points={points.map(p=>p.join(',')).join(' ')} fill="#347df62b" stroke="#2976eb" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      {points.map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r={photo.width*.014} fill="#216bdd"/><text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill="white" fontSize={photo.width*.018} fontWeight="700">{i+1}</text></g>)}
    </svg>
    <button className="btn" disabled={!points.length} onClick={()=>onPoints(points.slice(0,-1))}><CornerUpLeft/>점 취소</button>
  </div>
}
export function SupportDialog({photo,others,onSave,onClose}:{photo:Photo;others:Photo[];onSave:(s?:Support,aux?:Photo)=>Promise<void>;onClose:()=>void}){
  const [other,setOther]=useState(others.find(p=>p.id===photo.support?.photoId)||others[0]),[a,setA]=useState<Point[]>([]),[b,setB]=useState<Point[]>([])
  const [direction,setDirection]=useState<Support['direction']>(photo.support?.direction||'left'),[error,setError]=useState(''),[saving,setSaving]=useState(false)
  async function save(){try{const registration=registerSupport(photo,other,a,b,direction);setSaving(true);await onSave(registration,other)}
    catch(e){setError((e as Error).message);setSaving(false)}}
  return <div className="overlay"><section className="dialog support-dialog" role="dialog" aria-modal="true" aria-label="보조 사진 연결">
    <header><div><small>멀티뷰 텍스처</small><h2>보조 사진 연결</h2></div><button className="icon-button" aria-label="닫기" onClick={onClose}><X/></button></header>
    <p>두 사진에서 같은 하우징 평면의 모서리 네 곳을 같은 순서로 찍으세요. 지정한 방향으로 회전할 때 이 면에 보조 사진이 투영됩니다.</p>
    <div className="pair-select"><label>보조 사진<select value={other.id} onChange={e=>{setOther(others.find(p=>p.id===e.target.value)!);setB([])}}>{others.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
    <label>적용 방향<select value={direction} onChange={e=>setDirection(e.target.value as Support['direction'])}>{(['left','right','up','down'] as const).map((d,i)=><option value={d} key={d}>{['좌측','우측','상단','하단'][i]}</option>)}</select></label></div>
    <div className="landmarks"><Landmarks label="기준 사진" photo={photo} points={a} onPoints={setA}/><Landmarks label="보조 사진" photo={other} points={b} onPoints={setB}/></div>
    {error&&<p role="alert" className="error-note">{error}</p>}
    <div className="dialog-foot">{photo.support?<button className="btn" disabled={saving} onClick={()=>onSave()}><Unlink2/>연결 해제</button>:<span/>}
    <button className="btn primary" disabled={saving||a.length!==4||b.length!==4} onClick={save}><Check/>텍스처 연결</button></div>
  </section></div>
}
