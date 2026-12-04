import type { Bounds, Point } from './model'

// Reference-camera coordinates: x points right, y up, z toward the camera.
// Width and length directions come from corresponding key centres in the top
// reference and the input photograph. Their cross product gives the deck normal.
export const ncNormal = [0.13427, 0.56811, 0.81192] as const
export const ncFocal = 1400
export const ncRevision = 4
export const ncLimits = {left:-30,right:30,down:-30,up:30}

const rim:Point[] = [
  [-100,21],[55,215],[391,621],[398,629],[406,635],[415,639],[424,641.5],
  [433,641.5],[442,640],[451,637],[458,633.5],[720,473],[815,415]
].map(([x,y])=>[158+x/2,106+y/2])

export function housingSurface(bounds:Bounds,normal:readonly [number,number,number],focal:number,rim:Point[],offset:number){
  const [nx,ny,nz]=normal, cx=bounds.x+bounds.w/2,cy=bounds.y+bounds.h/2
  const vx=cx-focal*nx/nz,vy=cy+focal*ny/nz
  // Each rim segment and the vanishing point bound a projected side strip.
  const strips=rim.slice(1).map(([bx,by],i)=>{
    const [ax,ay]=rim[i]
    return {ax,ay,dx:bx-ax,dy:by-ay}
  })
  function top(x:number,y:number){
    const k=(nx*(x-cx)+ny*(cy-y))/nz
    return (offset-k)/(1-k/focal)
  }
  return (x:number,y:number)=>{
    const rx=x-vx,ry=y-vy
    for(const {ax,ay,dx,dy} of strips){
      const den=rx*dy-ry*dx
      if(Math.abs(den)<1e-6)continue
      const u=((ax-vx)*ry-(ay-vy)*rx)/den
      if(u<0 || u>1)continue
      const tx=ax+u*dx,ty=ay+u*dy
      const fraction=((tx-x)*rx+(ty-y)*ry)/(rx*rx+ry*ry)
      if(fraction<=0)continue
      // On a vertical generator, inverse camera distance varies linearly
      // from the observed rim to the vertical vanishing point.
      return focal-(focal-top(tx,ty))*(1+fraction)
    }
    return top(x,y)
  }
}

export function housingDepth(bounds:Bounds){
  const shell=housingSurface(bounds,ncNormal,ncFocal,rim,38)
  return (x:number,y:number)=>{
    // The small observed tab behind the left reader projects out from the
    // housing. Its pixels sit across the width axis at their attachment depth.
    if(x<182 && y>200 && y<273){
      const reach=Math.min(10,Math.max(0,179.5-.12*(y-218)-x))
      const anchorY=y-.56*reach
      const fade=Math.max(0,Math.min(1,(anchorY-200)/15,(273-anchorY)/42))
      const extension=reach*fade*.72
      return shell(x+extension,y-.56*extension)+.55*extension
    }
    return shell(x,y)
  }
}
