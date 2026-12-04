import { useEffect, useState } from 'react'
import { Aperture, ArrowLeftRight, ArrowUpDown, Box, Camera, Check, ChevronDown, Crop, Focus, Hand, Info, Maximize2, RotateCcw, SlidersHorizontal, Sun, SunMedium, Wallpaper } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { clamp, degrees } from './model'
import type { Photo, Settings } from './model'
type Props={photo:Photo;s:Settings;change:(v:Partial<Settings>)=>void;tab:string;setTab:(v:string)=>void}
type SliderProps={label:string;value:number;min:number;max:number;onChange:(n:number)=>void;unit?:string;step?:number;ends?:boolean;icon?:LucideIcon}
function Slider({label,value,min,max,onChange,unit='',step=1,ends=false,icon:Icon}:SliderProps){
  const [draft,setDraft]=useState(String(Number(value.toFixed(1))))
  useEffect(()=>setDraft(String(Number(value.toFixed(1)))),[value])
  function commit(){const n=parseFloat(draft);if(Number.isFinite(n))onChange(clamp(n,min,max));setDraft(String(Number((Number.isFinite(n)?clamp(n,min,max):value).toFixed(1))))}
  return <div className="slider-control"><div className="slider-head"><label>{Icon&&<Icon/>}{label}</label><div className="numeric">
    <input type="number" step={step} min={min} max={max} aria-label={label+' 직접 입력'} value={draft} onChange={e=>setDraft(e.target.value)} onBlur={commit}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/><span>{unit}</span></div></div>
    <input className="slider" aria-label={label} type="range" value={value} min={min} max={max} step={step} style={{'--fill':((value-min)/(max-min)*100)+'%'} as React.CSSProperties} onChange={e=>onChange(+e.target.value)}/>
    {ends&&<div className="ends"><span>{min}{unit}</span><span>{max>0&&min<0?'+':''}{max}{unit}</span></div>}
  </div>
}
function Toggle({label,on,click}:{label:string;on:boolean;click:()=>void}){
  return <button className="toggle-line" role="switch" aria-checked={on} onClick={click}>{label}<span className={'toggle '+(on?'on':'')}><i/></span></button>
}
function Section({icon:Icon,title,children}:{icon:LucideIcon;title:string;children:React.ReactNode}){
  return <section className="setting-section"><h3><Icon/>{title}</h3>{children}</section>
}
export function Controls({photo,s,change,tab,setTab}:Props){
  const lim=photo.limits
  return <aside className="inspector"><div className="side-title"><SlidersHorizontal/><h2>편집 설정</h2></div>
    <div className="tabs" role="tablist" aria-label="편집 설정">{['시점','보정','출력'].map(t=><button role="tab" aria-selected={tab===t} key={t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    <div className="settings-scroll" role="tabpanel">
      {tab==='시점'&&<>
        <Section icon={Box} title="카메라 시점">
          {photo.terminal&&<div className="orbit-presets">{([['좌측면',-132,-32],['좌측 사선',-86,0],['우측 사선',0,0],['우측면',47,-32],['상단',-45,8]] as const).map(([label,yaw,pitch])=><button key={label} aria-pressed={s.yaw===yaw&&s.pitch===pitch} onClick={()=>change({yaw,pitch})}>{label}</button>)}</div>}
          <Slider icon={ArrowLeftRight} label="좌우 회전" value={s.yaw} min={lim.left} max={lim.right} unit="°" step={.1} ends onChange={yaw=>change({yaw})}/>
          <Slider icon={ArrowUpDown} label="상하 회전" value={s.pitch} min={lim.down} max={lim.up} unit="°" step={.1} ends onChange={pitch=>change({pitch})}/>
          <button className="full-btn" onClick={()=>change({yaw:0,pitch:0})}><RotateCcw/>기준 시점 복귀</button>
        </Section>
        <Section icon={Focus} title="화면 조정">
          <Slider label="확대율" value={s.zoom} min={40} max={250} unit="%" onChange={zoom=>change({zoom})}/>
          <div className="select-line"><label htmlFor="sensitivity">회전 감도</label><div className="select-wrap"><select id="sensitivity" value={s.sensitivity} onChange={e=>change({sensitivity:+e.target.value})}><option value=".5">낮음</option><option value="1">보통</option><option value="1.8">높음</option></select><ChevronDown/></div></div>
          <button className="full-btn" onClick={()=>change({panX:0,panY:0,zoom:100})}><Maximize2/>화면에 맞추기</button>
        </Section>
        <div className="info-box"><Info/><div><strong>{photo.terminal?'통합 모델 회전 범위':'사진별 회전 범위'}</strong><p>{photo.terminal?'단말기는':'이 사진은'} 좌우 {degrees(lim.left)}~{degrees(lim.right)}, 상하 {degrees(lim.down)}~{degrees(lim.up)} 범위에서 회전합니다.</p></div></div>
      </>}
      {tab==='보정'&&<>
        <Section title="색상 조정" icon={Sun}><Slider label="밝기" value={s.brightness} min={-50} max={50} onChange={brightness=>change({brightness})}/>
          <Slider label="색온도" value={s.temperature} min={-100} max={100} onChange={temperature=>change({temperature})}/>
          <Slider label="대비" value={s.contrast} min={-50} max={50} onChange={contrast=>change({contrast})}/>
          <button className="full-btn" onClick={()=>change({brightness:0,temperature:0,contrast:0})}><RotateCcw/>원본 색상 복귀</button></Section>
        <Section title="그림자" icon={SunMedium}><Toggle label="그림자 표시" on={s.shadow} click={()=>change({shadow:!s.shadow})}/>
          {s.shadow&&<><Slider label="그림자 방향" min={0} max={360} unit="°" value={s.direction} onChange={direction=>change({direction})}/>
          <Slider label="그림자 강도" min={0} max={100} unit="%" value={s.strength} onChange={strength=>change({strength})}/></>}</Section>
      </>}
      {tab==='출력'&&<>
        <Section icon={Aperture} title="출력 해상도"><div className="resolutions">{(['original','2048','4096'] as const).map(v=><button key={v} onClick={()=>change({resolution:v})} aria-pressed={s.resolution===v}><span>{v==='original'?'원본 해상도':v+'px'}</span>{s.resolution===v&&<Check/>}</button>)}</div><p className="fine">원본 {photo.width} × {photo.height}px · 고해상도 출력의 글자 선명도는 원본 픽셀 수에 따라 달라집니다.</p></Section>
        <Section icon={Wallpaper} title="배경"><div className="swatches">{(['transparent','white','gray'] as const).map((v,i)=><button key={v} aria-pressed={s.background===v} onClick={()=>change({background:v})}><i className={'bg-'+v}/>{['투명','흰색','회색'][i]}</button>)}</div></Section>
        <Section icon={Crop} title="프레임"><Toggle label="불필요한 여백 제거" on={s.trim} click={()=>change({trim:!s.trim})}/>
        {s.trim?<p className="fine">제품과 그림자의 외곽에 맞춰 자릅니다.</p>:<><Toggle label="제품 중심 정렬" on={s.center} click={()=>change({center:!s.center})}/><p className="fine">{s.center?'제품을 출력 프레임 중앙에 배치합니다.':'원본 사진 속 위치와 이동 값을 적용합니다.'}</p></>}
        </Section>
      </>}
    </div></aside>
}
