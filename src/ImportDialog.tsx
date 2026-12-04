import { useEffect, useRef, useState } from 'react'
import { Check, CornerUpLeft, X } from 'lucide-react'
import type { Point } from './model'
type Props={file:File;transparent:boolean;onCancel:()=>void;onDone:(outline?:Point[],seam?:Point[])=>void}
export function ImportDialog({file,transparent,onCancel,onDone}:Props){
  const [url,setUrl]=useState(''),[size,setSize]=useState([1,1]),[points,setPoints]=useState<Point[]>([])
  const [outline,setOutline]=useState<Point[]>(), [step,setStep]=useState<'outline'|'seam'>(transparent?'seam':'outline')
  const svg=useRef<SVGSVGElement>(null)
  useEffect(()=>{const src=URL.createObjectURL(file);setUrl(src);return ()=>URL.revokeObjectURL(src)},[file])
  function click(e:React.PointerEvent<SVGSVGElement>){
    const transform=svg.current?.getScreenCTM()
    if(!transform)return
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse())
    setPoints(v=>[...v,[Math.max(0,Math.min(size[0],p.x)),Math.max(0,Math.min(size[1],p.y))]])
  }
  function next(){
    if(step==='outline'){setOutline(points);setPoints([]);setStep('seam')}
    else onDone(outline,points.length>=2?points:undefined)
  }
  return <div className="overlay"><section role="dialog" aria-modal="true" aria-label="사진 준비" className="dialog import-dialog">
    <header><div><small>사진 가져오기</small><h2>{step==='outline'?'제품 윤곽 선택':'상판 경계 지정'}</h2></div><button className="icon-button" aria-label="취소" onClick={onCancel}><X/></button></header>
    <p>{step==='outline'?'제품 가장자리를 따라 점을 찍어 주세요. 선택한 윤곽 안의 흰색 본체와 글자가 그대로 보존됩니다.':'상판과 하우징이 만나는 선을 왼쪽에서 오른쪽으로 찍어 주세요. 경계가 보이지 않으면 생략할 수 있습니다.'}</p>
    <div className="trace-wrap">{url&&<img src={url} alt="윤곽 지정용 업로드 사진" onLoad={e=>setSize([e.currentTarget.naturalWidth,e.currentTarget.naturalHeight])}/>}
    <svg ref={svg} viewBox={`0 0 ${size[0]} ${size[1]}`} onPointerDown={click}>
      {outline&&<polygon points={outline.map(p=>p.join(',')).join(' ')} fill="#347df612" stroke="#77b4ff" vectorEffect="non-scaling-stroke"/>}
      <polyline points={points.map(p=>p.join(',')).join(' ')} fill={step==='outline'?'#347df633':'none'} stroke="#2074ff" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      {points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={Math.max(size[0],size[1])*.004} fill="white" stroke="#2474ff" strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}
    </svg></div>
    <div className="dialog-foot"><button className="btn" disabled={!points.length} onClick={()=>setPoints(p=>p.slice(0,-1))}><CornerUpLeft/>점 취소</button><button className="btn primary" disabled={step==='outline'?points.length<3:points.length===1} onClick={next}><Check/>{step==='outline'?'윤곽 적용':points.length?'사진 추가':'경계 생략하고 추가'}</button></div>
  </section></div>
}