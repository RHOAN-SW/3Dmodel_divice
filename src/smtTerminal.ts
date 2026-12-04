import { Quaternion, Vector3 } from 'three'
import type { GeometryData, Point } from './model'
import { clamp } from './model'
import { smtFocal, smtNormal } from './smtCalibration'

// A station follows one cross section of the SAME case. Each line contains
// x/top/bottom on the switch and USB profiles, respectively. In particular the underside rises again under the arch.
type Station = [number,number,number,number,number,number]
const stations:Station[] = [
  [59,376,376,1130,389,389],
  [60,376,380.5,1129,389,393.5],
  [61.5,376.2,383,1127.5,389.2,396],
  [65,376.7,385.5,1123,389.6,399],
  [69,377,391,1119,390,404],
  [90,377,410,1099,386,421],
  [125,368,452,1063,376,463],
  [158,360,501,1039,370,506],
  [173,357,513,1023,366,518],
  [192,352,517,1004,361,522],
  [249,337,518,949,345,525],
  [400,300,519,799,302,521],
  [525,267,520,672,265,517],
  [600,248,520,597,243,515],
  [690,225,521,505,215,513],
  [742,212,521,454,202,511],
  [780,205,520,420,198,510],
  [797,205,515,403,200,507],
  [808,206,498,389,204,490],
  [820,209,443,380,206,439],
  [838,217,397,365,214,395],
  [860,230,379,343,232,372],
  [888,255,371,316,258,359],
  [914,283,370,288,285,357],
  [936,307,376,265,307,363],
  [960,335,390,244,329,373],
  [1015,395,447,190,388,423],
  [1075,460,507,134,445,478],
  [1088,475,514,120,459,490],
  [1102,490,510,105,472,495],
  [1111,500,500,95,483,483],
]
const sizes = [[640,640],[1920,1279],[1196,678],[1240,693],[367,411],[302,469]]
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const smooth=(lo:number,hi:number,v:number)=>{const t=clamp((v-lo)/(hi-lo),0,1);return t*t*(3-2*t)}
// A flat printed face with a rounded shoulder keeps each legend on one surface.
function keyRelief(x:number,y:number){
  if(y<280||y>435)return 0
  const column=clamp(Math.round((x-51.5)/39.4),0,3)
  const row=clamp(Math.round((y-299)/38.2),0,3)
  const dx=Math.abs(x-51.5-39.4*column)-9,dy=Math.abs(y-299-38.2*row)-7
  const keypad=Math.hypot(Math.max(dx,0),Math.max(dy,0))+Math.min(Math.max(dx,dy),0)-6
  const roundX=x<216?203:231,roundY=300+32*clamp(Math.round((y-300)/32),0,2)
  const auxiliary=Math.hypot(x-roundX,y-roundY)-10
  const enter=Math.hypot(x-218,(y-401)*1.03)-18
  return 2.1*(1-smooth(-3.5,1.5,Math.min(keypad,auxiliary,enter)))
}
export type TerminalGeometry = GeometryData & { chart:Float32Array; layer:Float32Array; frontEdge:Float32Array }
export type Terminal = {geometry:TerminalGeometry; sources:HTMLImageElement[];references:Blob[]}
export const terminalLimits={left:-132,right:47,down:-32,up:30}

// The top, underbody, and both side walls use identical boundary samples.
// UV seams duplicate vertices only, never their 3D coordinates.
export function buildTerminal():TerminalGeometry {
  const positions:number[]=[],indices:number[]=[],chart:number[]=[],layer:number[]=[],frontEdge:number[]=[]
  const normal=new Vector3(...smtNormal).normalize()
  const rightAxis=new Vector3(normal.y,-normal.x,0).normalize()
  const topPose=new Quaternion().setFromAxisAngle(normal,-45*Math.PI/180)
    .multiply(new Quaternion().setFromAxisAngle(rightAxis,-8*Math.PI/180))
  const topVertical=normal.clone().applyQuaternion(topPose.clone().invert())
  // Near and far profile photos establish height. The additional frontal
  // view constrains the width, paper outlet, and front corner radii.
  const topRail=[[59,451],[158,409],[249,364],[400,295],[525,231],[690,145],[780,75],[820,47],[1111,14]]
  function railAt(s:number){
    let i=1;while(i<topRail.length-1&&s>topRail[i][0])i++
    const [a,b]=[topRail[i-1],topRail[i]]
    return mix(a[1],b[1],(s-a[0])/(b[0]-a[0]))
  }
  function vertex(p:{x:number;y:number;z:number},source:number,uv:Point,edgeMix=0,drop=0){
    frontEdge.push(edgeMix,drop)
    positions.push(p.x,p.y,p.z)
    chart.push(uv[0]/sizes[source][0],1-uv[1]/sizes[source][1]);layer.push(source)
    return positions.length/3-1
  }
  const rows:Station[]=[]
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i],steps=Math.ceil((b[0]-a[0])/8)
    for(let j=0;j<steps;j++)rows.push(a.map((n,k)=>mix(n,b[k],j/steps)) as Station)
  }
  rows.push(stations[stations.length-1])
  function sample(r:Station,w:number,h:number){
    const [s,top,base]=r
    const yRail=railAt(s)
    const edgeRound=Math.min(w,1-w)/.14
    const arc=edgeRound>=1?0:1-Math.sqrt(1-(1-edgeRound)**2)
    const nose=1-smooth(60,130,s),back=smooth(820,1111,s)
    const topInset=back*18
    // The underbody steps inward below the top lip with a rounded transition.
    const drop=(base-top)*(1-h)
    const bevel=1.8*smooth(3,9,drop)*(1-smooth(160,260,s))
    const inset=(1-h)*Math.min(14,(base-top)*.13)+bevel
    const x=mix(15+topInset+inset,265-topInset-inset,w)
    const rounding=mix(1-smooth(170,230,s),nose,h)
    const yUpper=yRail+(-rounding*(16+8*(1-h)*smooth(0,50,base-top))+back*5)*arc
    const panel=smooth(18,46,x)*(1-smooth(232,256,x))*smooth(32,52,yUpper)*(1-smooth(198,264,yUpper))
    const surfaceHeight=(360-top)*.53+panel*18
    const height=mix((360-base)*.53,surfaceHeight,h)+h*keyRelief(x,yUpper)+Math.min(7,(base-top)*.09)*rounding*arc*(1-h)
    const k=1.13
    const upperY=(237-yUpper)*k
    const y=upperY-(surfaceHeight-(height-h*keyRelief(x,yUpper)))*topVertical.y
    const px=(x-140)*k
    const projected=topVertical.x*px+topVertical.y*y
    const z=(height-projected)/(topVertical.z-projected/smtFocal)
    const f=1-z/smtFocal
    const position=new Vector3(px*f,y*f,z).applyQuaternion(topPose)
    return {position,x,y:yUpper}
  }
  function sheet(segments:number,emit:(r:Station,t:number)=>number,from=0,to=rows.length-1){
    let previous:number[]=[]
    for(let j=from;j<=to;j++){
      const next=Array.from({length:segments+1},(_,i)=>emit(rows[j],i/segments))
      if(j>from)for(let i=0;i<segments;i++)
        indices.push(previous[i],next[i],next[i+1],previous[i],next[i+1],previous[i+1])
      previous=next
    }
  }
  const strip=(r:Station,w:number,h:number,source:number,uv:Point)=>{
    return vertex(sample(r,w,h).position,source,uv)
  }
  sheet(60,(r,w)=>{
    const p=sample(r,w,1)
    return vertex(p.position,5,[p.x,p.y])
  })
  // Parameterize the unprinted front by width and millimetre-scale profile depth.
  // The shell shader uses the same lip and inset boundaries as the side profiles.
  const heel=rows.findIndex(r=>r[0]>=173)
  sheet(60,(r,w)=>{
    const drop=(r[2]-r[1])*.53
    return strip(r,w,0,4,[w*sizes[4][0],drop])
  },0,heel)
  sheet(60,(r,w)=>{
    // The shell under the arch is unmarked. Use the photographed inner
    // return in the left oblique view, staying clear of the floor shadow.
    const along=smooth(805,1100,r[0])
    return strip(r,w,0,1,[mix(603,619,along)+3*w,536+9*(1-w)+along*4])
  },heel)
  for(const right of [false,true]){
    sheet(60,(r,h)=>{
      const w=right?1:0,source=right?2:3
      const [x,top,base]=right?r.slice(0,3):r.slice(3,6)
      const inset=Math.min(1.5,(base-top)*.1)
      const edgeMix=(1-smooth(150,215,r[0]))*(1-smooth(0,15,h*(base-top)))
      return vertex(sample(r,w,h).position,source,[x,mix(base-inset,top+inset,h)],edgeMix,(base-top)*(1-h)*.53)
    })
  }
  return {positions:new Float32Array(positions),indices:new Uint32Array(indices),chart:new Float32Array(chart),layer:new Float32Array(layer),frontEdge:new Float32Array(frontEdge)}
}

