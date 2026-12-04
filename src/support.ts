import type { Photo, Point, Support } from './model'
import { surface } from './model'

function winding(poly:Point[]){
  const crosses=poly.map(([x,y],i)=>{
    const [u,v]=poly[(i+1)%4], [a,b]=poly[(i+2)%4]
    return (u-x)*(b-y)-(v-y)*(a-x)
  })
  if(crosses.some(v=>Math.abs(v)<1e-5) || crosses.some(v=>Math.sign(v)!==Math.sign(crosses[0])))
    throw Error('겹치지 않도록 평면의 네 모서리를 둘레 순서대로 선택해 주세요.')
  return Math.sign(crosses[0])
}
function verifySurface(photo:Photo,points:Point[]){
  const c=surface(photo.width,photo.height),ctx=c.getContext('2d')!
  ctx.drawImage(photo.image,0,0)
  const data=ctx.getImageData(0,0,c.width,c.height).data
  // Check the interior and edges of the marked patch against the observed product matte.
  for(let j=0;j<=10;j++)for(let i=0;i<=10;i++){
    const u=i/10,v=j/10,weights=[(1-u)*(1-v),u*(1-v),u*v,(1-u)*v]
    const x=Math.round(points.reduce((n,p,k)=>n+p[0]*weights[k],0))
    const y=Math.round(points.reduce((n,p,k)=>n+p[1]*weights[k],0))
    if(x<0||x>=photo.width||y<0||y>=photo.height||data[(y*photo.width+x)*4+3]<200)
      throw Error('모든 점과 선택 면이 제품 윤곽 안에 있어야 합니다.')
  }
}
function normalize(points:Point[],p:Photo):Point[]{return points.map(([x,y])=>[x/p.width,y/p.height])}
export function registerSupport(base:Photo,aux:Photo,basePoints:Point[],auxPoints:Point[],direction:Support['direction']):Support{
  if(base.id===aux.id || basePoints.length!==4||auxPoints.length!==4)throw Error('두 사진에서 네 점을 선택해 주세요.')
  const a=normalize(basePoints,base),b=normalize(auxPoints,aux)
  const orientation=winding(a)
  if(orientation!==winding(b))throw Error('글자가 반전되지 않도록 양쪽의 점 순서를 일치시켜 주세요.')
  verifySurface(base,basePoints);verifySurface(aux,auxPoints)
  return {photoId:aux.id,matrix:homography(a,b),quad:orientation>0?basePoints:[...basePoints].reverse(),direction}
}
export function homography(a:Point[],b:Point[]){
  // Solve a planar homography between corresponding observed image coordinates.
  const rows:number[][]=[]
  a.forEach(([x,y],i)=>{const [u,v]=b[i]
    rows.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v])})
  for(let col=0;col<8;col++){
    let pivot=col
    for(let i=col+1;i<8;i++)if(Math.abs(rows[i][col])>Math.abs(rows[pivot][col]))pivot=i
    if(Math.abs(rows[pivot][col])<1e-10)throw Error('선택한 면이 너무 좁습니다. 모서리를 다시 지정해 주세요.')
    ;[rows[pivot],rows[col]]=[rows[col],rows[pivot]]
    const denom=rows[col][col]
    for(let j=col;j<=8;j++)rows[col][j]/=denom
    for(let i=0;i<8;i++)if(i!==col){const ratio=rows[i][col];for(let j=col;j<=8;j++)rows[i][j]-=rows[col][j]*ratio}
  }
  return [...rows.map(r=>r[8]),1]
}
