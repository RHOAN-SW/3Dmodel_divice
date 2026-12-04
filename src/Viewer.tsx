import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { PerspectiveCamera } from 'three'
import { Maximize, Minimize, MousePointer2, Move, Rotate3d, ScanLine, SplitSquareHorizontal } from 'lucide-react'
import { cameraPose, filterTextures, grade, photoMesh, previewScale, release, shadowStyle } from './render'
import { clamp } from './model'
import type { Photo, Settings } from './model'

type Props={photo:Photo;s:Settings;update:(change:Partial<Settings>)=>void;motionId:number}
class RendererBoundary extends Component<{children:ReactNode; onFail:()=>void},{failed:boolean}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.onFail()}
  render(){return this.state.failed?null:this.props.children}
}
function Scene({photo,s}:{photo:Photo;s:Settings}){
  const mesh=useMemo(()=>photoMesh(photo),[photo])
  const {size,camera,invalidate,gl}=useThree()
  useEffect(()=>()=>release(mesh),[mesh])
  useLayoutEffect(()=>{
    const scale=previewScale(photo,size.width,size.height)*s.zoom/100
    cameraPose(camera as PerspectiveCamera,photo,s,size.width,size.height,scale,s.panX*scale,s.panY*scale)
    grade(mesh,s)
    filterTextures(mesh,gl.capabilities.getMaxAnisotropy())
    invalidate()
  },[photo,s,size,camera,mesh,invalidate,gl])
  return <primitive object={mesh} dispose={null}/>
}
export function Viewer({photo,s,update,motionId}:Props) {
  const box=useRef<HTMLDivElement>(null), frame=useRef<HTMLDivElement>(null)
  const [sz,setSz]=useState({w:1,h:1}),[tool,setTool]=useState<'orbit'|'pan'>('orbit')
  const [compare,setCompare]=useState(false),[split,setSplit]=useState(48),[full,setFull]=useState(false)
  const [failed,setFailed]=useState(false)
  const pose=useRef(s);pose.current=s
  const drag=useRef<{x:number;y:number;t:number;vx:number;vy:number;pan:boolean;id:number}|null>(null)
  const animation=useRef(0)
  function stop(){cancelAnimationFrame(animation.current);drag.current=null}
  useEffect(()=>{stop();return stop},[photo,motionId,tool,compare])
  useEffect(()=>{
    const host=box.current!
    const resize=new ResizeObserver(()=>setSz({w:host.clientWidth,h:host.clientHeight}))
    resize.observe(host)
    const wheel=(e:WheelEvent)=>{e.preventDefault();stop();update({zoom:clamp(Math.round(pose.current.zoom*Math.exp(-e.deltaY*.0013)),40,250)})}
    host.addEventListener('wheel',wheel,{passive:false})
    const fullscreen=()=>setFull(document.fullscreenElement===frame.current)
    document.addEventListener('fullscreenchange',fullscreen)
    return ()=>{resize.disconnect();host.removeEventListener('wheel',wheel);document.removeEventListener('fullscreenchange',fullscreen)}
  },[update])
  const scale=previewScale(photo,sz.w,sz.h)*s.zoom/100
  const shadow=shadowStyle(photo,s,scale), bounds=photo.bounds
  function rotate(dx:number,dy:number){
    const cur=pose.current,lim=photo.limits
    const yaw=clamp(cur.yaw+dx,lim.left,lim.right),pitch=clamp(cur.pitch+dy,lim.down,lim.up)
    pose.current={...cur,yaw,pitch};update({yaw,pitch})
  }
  function coast(vx:number,vy:number){
    let previous=performance.now()
    const step=(now:number)=>{
      const dt=Math.min(now-previous,35);previous=now
      const decay=Math.exp(-dt/70)
      vx*=decay;vy*=decay
      if(Math.max(Math.abs(vx),Math.abs(vy))<.002) return
      rotate(vx*dt,vy*dt);animation.current=requestAnimationFrame(step)
    }
    animation.current=requestAnimationFrame(step)
  }
  const originalStyle={width:photo.width*scale,height:photo.height*scale,
    left:sz.w/2+(s.panX-bounds.x-bounds.w/2)*scale,top:sz.h/2+(s.panY-bounds.y-bounds.h/2)*scale}
  return <div className="view-frame" ref={frame}>
    <div className="stage-tools">
      <div className="tool-switch">
        <button aria-pressed={tool==='orbit'} onClick={()=>setTool('orbit')}><Rotate3d/>회전</button>
        <button aria-pressed={tool==='pan'} onClick={()=>setTool('pan')}><Move/>이동</button>
      </div>
      <div className="tools-right"><button className={'compare-btn '+(compare?'on':'')} aria-pressed={compare} onClick={()=>setCompare(v=>!v)}><SplitSquareHorizontal/>원본 비교</button>
      <span className="separator"/><button className="icon-button" aria-label="전체 화면" onClick={()=>document.fullscreenElement?document.exitFullscreen():frame.current?.requestFullscreen()}>{full?<Minimize/>:<Maximize/>}</button></div>
    </div>
    <div className={'stage bg-'+s.background+' '+tool} ref={box} aria-label="제품 시점 뷰어"
      onPointerDown={e=>{if(drag.current||e.button>1)return;stop();e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,t:performance.now(),vx:0,vy:0,pan:tool==='pan'||e.shiftKey||e.button===1,id:e.pointerId}}}
      onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return
        const dx=e.clientX-d.x,dy=e.clientY-d.y,now=performance.now(),dt=Math.max(10,now-d.t)
        if(d.pan){const cur=pose.current;const panX=clamp(cur.panX+dx/scale,-bounds.w,bounds.w),panY=clamp(cur.panY+dy/scale,-bounds.h,bounds.h);pose.current={...cur,panX,panY};update({panX,panY})}
        else if(!failed){const factor=(photo.calibrated ? .17 : .11)*pose.current.sensitivity;rotate(dx*factor,-dy*factor);d.vx=clamp(dx*factor/dt,-.08,.08);d.vy=clamp(-dy*factor/dt,-.08,.08)}
        d.x=e.clientX;d.y=e.clientY;d.t=now}}
      onPointerUp={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;drag.current=null;if(!d.pan&&!failed&&performance.now()-d.t<80)coast(d.vx,d.vy)}}
      onPointerCancel={stop} onLostPointerCapture={()=>{drag.current=null}}>
      <div className={'webgl '+(photo.terminal&&s.yaw===0&&s.pitch===0&&!s.brightness&&!s.contrast&&!s.temperature?'native-frame':'')} style={{filter:s.shadow?`drop-shadow(${shadow.x}px ${shadow.y}px ${shadow.blur}px ${shadow.color})`:undefined}}>
        <RendererBoundary onFail={()=>setFailed(true)}><Canvas frameloop="demand" dpr={photo.terminal?[1.5,2]:[1,2]} gl={{alpha:true,antialias:true}} onCreated={({gl})=>gl.setClearColor(0,0)}>
          <Scene photo={photo} s={s}/></Canvas></RendererBoundary>
        {(failed||(photo.terminal&&s.yaw===0&&s.pitch===0&&!s.brightness&&!s.contrast&&!s.temperature))&&<img className="original" style={originalStyle} src={photo.image.src} alt="기준 사진"/>}
      </div>
      {compare&&<><div className="original-clip" style={{clipPath:`inset(0 ${100-split}% 0 0)`}}>
        <div className={'original-back bg-'+s.background}/><img className="original" style={originalStyle} src={photo.image.src} alt="원본 제품"/></div>
        <span className="compare-label">원본</span><div className="divider" style={{left:split+'%'}}><span>‹ ›</span></div>
        <input aria-label="원본 비교 경계" className="compare-range" type="range" min="5" max="95" value={split} onPointerDown={e=>e.stopPropagation()} onChange={e=>setSplit(+e.target.value)}/></>}
      <div className="stage-tag"><span className="live-dot"/>{compare?'비교 보기':'시점 미리보기'}</div>
      <div className="axis" aria-hidden="true"><svg width="43" height="43" viewBox="0 0 43 43"><g fill="none" strokeWidth="1.5"><path stroke="#57a985" d="M15 27V8"/><path stroke="#ef8b83" d="m15 27 17 6"/><path stroke="#648de4" d="m15 27-9 7"/></g><g fontSize="8" fontWeight="700"><text x="12" y="7" fill="#398961">Y</text><text x="33" y="36" fill="#c96d63">X</text><text x="1" y="40" fill="#5276c2">Z</text></g></svg></div>
    </div>
    <div className="stage-caption"><span><MousePointer2/>드래그하여 시점 변경</span><i/><span>휠로 확대·축소</span><span className="render-type"><ScanLine/>{photo.terminal?'3D 통합 모델':'2.5D 메시'}</span></div>
    {failed&&<div role="alert" className="error-note">WebGL을 사용할 수 없어 기준 사진을 표시합니다. 브라우저의 그래픽 가속을 켜 주세요.</div>}
  </div>
}
