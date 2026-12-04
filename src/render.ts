import * as THREE from 'three'
import { homography } from './support'
import { ncNormal } from './calibration'
import { smtNormal } from './smtCalibration'
import { png, surface } from './model'
import type { Photo, Settings } from './model'

export function photoMesh(photo: Photo) {
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.BufferAttribute(photo.geometry.positions,3))
  geometry.setIndex(new THREE.BufferAttribute(photo.geometry.indices,1))
  const terminal=photo.terminal
  if(terminal){
    geometry.setAttribute('chartUV',new THREE.BufferAttribute(terminal.geometry.chart,2))
    geometry.setAttribute('frontEdge',new THREE.BufferAttribute(terminal.geometry.frontEdge,2))
    geometry.setAttribute('chartId',new THREE.BufferAttribute(terminal.geometry.layer,1))
  }
  const charts=terminal?.sources.slice(1).map(image=>{
    const map=new THREE.Texture(image)
    map.minFilter=THREE.LinearMipmapLinearFilter;map.needsUpdate=true
    return map
  })??[]
  const contour=!terminal && photo.contour?new THREE.DataTexture(photo.contour,photo.width,photo.height,THREE.RedFormat):null
  if(contour){
    contour.minFilter=THREE.LinearFilter;contour.magFilter=THREE.LinearFilter;contour.needsUpdate=true
  }
  const texture=new THREE.Texture(contour||terminal?photo.source:photo.image)
  texture.generateMipmaps=true
  texture.minFilter=THREE.LinearMipmapLinearFilter
  texture.magFilter=THREE.LinearFilter
  texture.premultiplyAlpha=true
  texture.needsUpdate=true
  const b=photo.bounds
  const mapped=!terminal && photo.support && photo.supportImage ? {support:photo.support,image:photo.supportImage} : undefined
  const support=mapped?.support
  const extra=mapped?new THREE.Texture(mapped.image):null
  if(extra){
    extra.generateMipmaps=true;extra.minFilter=THREE.LinearMipmapLinearFilter;extra.magFilter=THREE.LinearFilter
    extra.premultiplyAlpha=true;extra.needsUpdate=true
  }
  const material=new THREE.ShaderMaterial({
    defines:{...(terminal?{SHARED_CASE:1}:{}),...(support?{USE_SUPPORT:1}:{}),...(contour?{USE_CONTOUR:1}:{})}, transparent:!terminal, side:terminal?THREE.DoubleSide:THREE.FrontSide, toneMapped:false,
    uniforms:{ lcdRegistration:{value:new THREE.Matrix3().fromArray(homography([[68,177],[68,73],[211,73],[211,177]],[[76,150],[214,54],[417,159],[278,268]])).transpose()},
      keypadRegistration:{value:new THREE.Matrix3().fromArray(homography([[51.5,299],[169.5,299],[170,413.5],[51.5,413.5]],[[48,51],[236,51],[236,226.5],[50,226.5]])).transpose()},
      bezel:{value:charts[6]},keypad:{value:charts[5]},oblique:{value:charts[0]},switchSide:{value:charts[1]},usbSide:{value:charts[2]},top:{value:charts[4]},contourMap:{value:contour},original:{value:texture}, focal:{value:photo.focal},
      principal:{value:new THREE.Vector2(b.x+b.w/2,b.y+b.h/2)},
      sourceSize:{value:new THREE.Vector2(photo.width,photo.height)},
      supportMap:{value:extra}, supportMatrix:{value:new THREE.Matrix3().fromArray(support?.matrix??[1,0,0,0,1,0,0,0,1]).transpose()},
      supportQuad:{value:support?.quad.map(([x,y])=>new THREE.Vector2(x,y))??[]},
      supportWeight:{value:0},
      grade:{value:new THREE.Vector3(0,1,0)} },
    vertexShader:`
      #ifdef SHARED_CASE
      attribute vec2 chartUV;
      attribute float chartId;
      attribute vec2 frontEdge;
      varying vec2 edgeInfo;
      varying vec2 chart;
      flat varying int sourceId;
      #endif
      uniform float focal;
      uniform vec2 principal, sourceSize;
      varying vec3 sourceProjection;
      void main(){
        #ifdef SHARED_CASE
        edgeInfo=frontEdge;chart=chartUV;sourceId=int(chartId+.5);
        #endif
        float d=focal-position.z;
        sourceProjection=vec3((principal*d+vec2(position.x,-position.y)*focal)/sourceSize,d);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      #ifdef SHARED_CASE
      varying vec2 chart;
      flat varying int sourceId;
      uniform sampler2D oblique,switchSide,usbSide,top,keypad,bezel;
      uniform mat3 lcdRegistration,keypadRegistration;
      varying vec2 edgeInfo;
      // Use the sharper exposure on the printed key faces. The top photo supplies
      // the transparent cap rims, which have different reflections in the two shots.
      float roundedMask(vec2 delta,vec2 extent,float radius){
        vec2 q=abs(delta)-extent+radius;
        float d=length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
        return 1.-smoothstep(-1.5,1.5,d);
      }
      float printMask(vec2 q){
        vec2 cell=clamp(round((q-vec2(48.,51.))/vec2(62.6,58.5)),0.,3.);
        vec2 center=vec2(48.+cell.x*62.6+.55*cell.y,51.+cell.y*58.5);
        float grid=roundedMask(q-center-vec2(0.,1.5),vec2(22.8,15.2),5.);
        vec2 dotCell=clamp(round((q-vec2(291.,55.))/vec2(44.8,48.8)),vec2(0.),vec2(1.,2.));
        vec2 caption=vec2(291.,55.)+dotCell*vec2(44.8,48.8)+vec2(0.,23.);
        float labels=roundedMask(q-caption,vec2(20.,5.8),3.);
        float enter=roundedMask(q-vec2(311.,207.),vec2(25.,14.),6.);
        return max(grid,max(labels,enter));
      }
      vec3 frontPlastic(float w,float depth){
        float corner=1.-smoothstep(0.,.16,min(w,1.-w));
        float falloff=smoothstep(5.,83.,depth);
        vec3 plastic=mix(vec3(.908,.920,.947),vec3(.826,.842,.878),falloff);
        plastic+=.017*corner+.022*(w-.5);
        float aa=max(fwidth(depth),.1);
        float seam=1.-smoothstep(.16,.65+aa,abs(depth-3.4));
        float lip=1.-smoothstep(1.2,3.3,depth);
        float underLip=1.-smoothstep(3.9,9.,depth);
        return plastic+lip*.034-seam*.105-(1.-lip)*underLip*.025;
      }

      #endif
      uniform sampler2D original;
      uniform vec2 sourceSize;
      #ifdef USE_CONTOUR
      uniform sampler2D contourMap;
      #endif
      vec4 cubicWeights(float t){
        float t2=t*t, t3=t*t2;
        return vec4(-.5*t+t2-.5*t3, 1.-2.5*t2+1.5*t3, .5*t+2.*t2-1.5*t3, -.5*t2+.5*t3);
      }
      vec4 samplePhoto(sampler2D photo,vec2 uv,vec2 size){
        vec2 px=uv*size-.5;
        float footprint=max(length(dFdx(px)),length(dFdy(px)));
        vec4 area=texture2D(photo,uv);
        if(footprint>=1.6 || area.a<.995)return area;
        ivec2 base=ivec2(floor(px)),last=ivec2(size)-1;
        vec4 wx=cubicWeights(fract(px.x)),wy=cubicWeights(fract(px.y));
        vec4 total=vec4(0.),lo=vec4(1.),hi=vec4(0.);
        for(int j=0;j<4;j++)for(int i=0;i<4;i++){
          vec4 t=texelFetch(photo,clamp(base+ivec2(i-1,j-1),ivec2(0),last),0);
          total+=t*wx[i]*wy[j];
          if(i>0&&i<3&&j>0&&j<3){lo=min(lo,t);hi=max(hi,t);}
        }
        return mix(clamp(total,lo,hi),area,smoothstep(1.,1.6,footprint));
      }
      #ifdef USE_SUPPORT
      uniform sampler2D supportMap;
      uniform mat3 supportMatrix;
      uniform vec2 supportQuad[4];
      uniform float supportWeight;
      float edgeDistance(vec2 p,vec2 a,vec2 b){
        vec2 d=b-a;
        return (d.x*(p.y-a.y)-d.y*(p.x-a.x))/length(d);
      }
      #endif
      uniform vec3 grade;
      varying vec3 sourceProjection;
      void main(){
        vec2 uv=sourceProjection.xy/sourceProjection.z;
        float coverage=1.;
        #ifdef USE_CONTOUR
        float distancePx=(texture2D(contourMap,uv).r-.5)*12.;
        float edgeWidth=max(fwidth(distancePx),.03);
        coverage=clamp(.5+distancePx/edgeWidth,0.,1.);
        if(coverage<.004)discard;
        #endif
        #ifdef SHARED_CASE
        vec4 s=vec4(1.);
        if(sourceId==1)s=texture2D(oblique,chart);
        if(sourceId==2)s=texture2D(switchSide,chart);
        if(sourceId==3)s=texture2D(usbSide,chart);
        if(sourceId==4)s=vec4(frontPlastic(chart.x,(1.-chart.y)*411.),1.);
        if(sourceId==2||sourceId==3){
          s.rgb=mix(s.rgb,frontPlastic(sourceId==2?1.:0.,edgeInfo.y),edgeInfo.x);
        }
        if(sourceId==5){
          vec2 p=vec2(chart.x,1.-chart.y)*vec2(302.,469.);
          float rim=18.+9.*smoothstep(432.,453.,p.y);
          s=texture2D(top,vec2(clamp(p.x,rim,280.-rim)/302.,chart.y));
          // The registration feather lies in the unprinted plastic outside every key.
          float margin=min(min(p.x-31.,251.-p.x),min(p.y-280.,434.-p.y));
          if(margin>0.){
            vec3 mappedKey=keypadRegistration*vec3(p,1.);
            vec2 k=mappedKey.xy/mappedKey.z/vec2(382.,270.);
            vec4 recorded=samplePhoto(keypad,vec2(k.x,1.-k.y),vec2(382.,270.));
            float ink=printMask(k*vec2(382.,270.));
            s=mix(s,recorded,ink*smoothstep(0.,3.,margin));
          }
          float edge=min(min(p.x-40.,238.-p.x),min(p.y-50.,197.-p.y));
          if(edge>0.){
            vec3 h=lcdRegistration*vec3(p,1.);
            vec2 k=h.xy/h.z/vec2(494.,322.);
            vec4 face=samplePhoto(bezel,vec2(k.x,1.-k.y),vec2(494.,322.));
            s=mix(s,face,smoothstep(1.,5.,edge));
          }
        }
        s.a=1.;
        #else
        vec4 s=samplePhoto(original,vec2(uv.x,1.-uv.y),sourceSize);
        #endif
        if(s.a<0.004) discard;
        vec3 c=s.rgb/s.a;
        #ifdef USE_SUPPORT
        vec2 p=uv*sourceSize;
        float edge=min(min(edgeDistance(p,supportQuad[0],supportQuad[1]),edgeDistance(p,supportQuad[1],supportQuad[2])),
                       min(edgeDistance(p,supportQuad[2],supportQuad[3]),edgeDistance(p,supportQuad[3],supportQuad[0])));
        if(edge>0. && supportWeight>0.){
          vec3 coord=supportMatrix*vec3(uv,1.);
          vec2 auxUV=coord.xy/coord.z;
          vec4 aux=texture2D(supportMap,vec2(auxUV.x,1.-auxUV.y));
          if(aux.a>.01)c=mix(c,aux.rgb/aux.a,smoothstep(0.,1.5,edge)*aux.a*supportWeight);
        }
        #endif
        c=(c-.5)*grade.y+.5+grade.x+vec3(grade.z,0.,-grade.z);
        gl_FragColor=vec4(clamp(c,0.,1.),s.a*coverage);
      }`
  })
  const mesh=new THREE.Mesh(geometry,material)
  mesh.userData.charts=charts
  mesh.userData.support=support
  mesh.userData.limits=photo.limits
  return mesh
}
export function filterTextures(mesh:ReturnType<typeof photoMesh>,limit:number){
  for(const map of [mesh.material.uniforms.original.value,...mesh.userData.charts]){
    if(map.anisotropy!==limit){map.anisotropy=limit;map.needsUpdate=true}
  }
}
export function release(mesh: ReturnType<typeof photoMesh>){
  for(const t of mesh.userData.charts)t.dispose()
  mesh.material.uniforms.contourMap.value?.dispose();mesh.material.uniforms.supportMap.value?.dispose();mesh.material.uniforms.original.value.dispose(); mesh.geometry.dispose();mesh.material.dispose()
}
export function grade(mesh:ReturnType<typeof photoMesh>,s:Settings){
  const dir=mesh.userData.support?.direction as 'left'|'right'|'up'|'down'|undefined
  if(dir){
    const angle=dir==='left'||dir==='right'?s.yaw:s.pitch
    mesh.material.uniforms.supportWeight.value=THREE.MathUtils.smoothstep(angle/mesh.userData.limits[dir],0,1)
  }
  mesh.material.uniforms.grade.value.set(s.brightness/180,1+s.contrast/100,s.temperature/500)
}
export function cameraPose(camera:THREE.PerspectiveCamera,photo:Photo,s:Settings,
                           w:number,h:number,scale:number,offsetX:number,offsetY:number){
  const f=photo.focal
  // Fit the oblique source camera to bezel corners, keys and case landmarks.
  // The other camera anchors are already expressed in the profile frame.
  const oblique=photo.terminal?1-THREE.MathUtils.smoothstep(Math.hypot(s.yaw/43,s.pitch/32),0,1):0
  const a=THREE.MathUtils.degToRad(s.yaw-10.48*oblique), b=THREE.MathUtils.degToRad(s.pitch-12.67*oblique)
  offsetX-=14.88*scale*oblique;offsetY-=16.76*scale*oblique
  scale*=1+.0868*oblique
  if(photo.calibrated){
    const vertical=new THREE.Vector3(...(photo.orbitNormal??(photo.productId==='smt-t266'?smtNormal:ncNormal))).normalize()
    const right=new THREE.Vector3(vertical.y,-vertical.x,0).normalize()
    // Transport the source camera frame as well as its position. This keeps the
    // original camera roll at zero and turns around the terminal's own axis.
    camera.quaternion.setFromAxisAngle(vertical,a)
      .multiply(new THREE.Quaternion().setFromAxisAngle(right,-b))
    camera.position.set(0,0,f).applyQuaternion(camera.quaternion)
    if(oblique)camera.rotateZ(THREE.MathUtils.degToRad(7.86*oblique))
  } else {
    camera.position.set(f*Math.sin(a)*Math.cos(b),f*Math.sin(b),f*Math.cos(a)*Math.cos(b))
    camera.up.set(0,1,0);camera.lookAt(0,0,0)
  }
  camera.near=f*.1;camera.far=f*4;camera.aspect=w/h
  camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(h/(2*f*scale)))
  camera.updateProjectionMatrix()
  camera.projectionMatrix.elements[8]-=2*offsetX/w
  camera.projectionMatrix.elements[9]+=2*offsetY/h
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.updateMatrixWorld()
}
export const previewScale=(p:Photo,w:number,h:number)=>Math.min(w*.82/p.bounds.w,h*.83/p.bounds.h)
export function shadowStyle(p:Photo,s:Settings,scale:number) {
  const angle=s.direction*Math.PI/180, unit=Math.max(p.bounds.w,p.bounds.h)*scale
  return {x:Math.cos(angle)*unit*.035,y:Math.sin(angle)*unit*.035,blur:unit*.024,
    color:`rgba(30,40,53,${s.strength/100})`}
}
function projectedBounds(p:Photo,s:Settings,scale:number){
  const camera=new THREE.PerspectiveCamera(),v=new THREE.Vector3()
  cameraPose(camera,p,s,2,2,scale,0,0)
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity
  const coords=p.geometry.positions
  for(const i of new Set(p.geometry.indices)){
    v.fromArray(coords,i*3).project(camera)
    l=Math.min(l,v.x);r=Math.max(r,v.x);t=Math.min(t,-v.y);b=Math.max(b,-v.y)
  }
  return {l:Math.floor(l),t:Math.floor(t),w:Math.ceil(r)-Math.floor(l),h:Math.ceil(b)-Math.floor(t)}
}
function trimCanvas(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext('2d')!
  const w=canvas.width,h=canvas.height,data=ctx.getImageData(0,0,w,h).data
  let l=w,r=-1,t=h,b=-1
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]){
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
  }
  if(r<l) throw Error('출력 프레임에 제품이 없습니다. 제품 중심 정렬을 켜 주세요.')
  const out=surface(r-l+1,b-t+1)
  out.getContext('2d')!.drawImage(canvas,l,t,out.width,out.height,0,0,out.width,out.height)
  return out
}
export async function exportImage(p:Photo,s:Settings){
  const zoom=s.zoom/100
  const neutral=s.yaw===0 && s.pitch===0 && !s.brightness && !s.contrast && !s.temperature
  const native=neutral?{l:-p.bounds.w*zoom/2,t:-p.bounds.h*zoom/2,w:Math.ceil(p.bounds.w*zoom),h:Math.ceil(p.bounds.h*zoom)}:projectedBounds(p,s,zoom)
  const margin=s.shadow?Math.ceil(Math.max(p.bounds.w,p.bounds.h)*zoom*.15):2
  const frameW=s.trim?native.w+margin*2:p.width, frameH=s.trim?native.h+margin*2:p.height
  const factor=s.resolution==='original'?1:Number(s.resolution)/Math.max(frameW,frameH)
  const w=Math.round(frameW*factor), h=Math.round(frameH*factor), scale=zoom*factor
  if(w*h>36000000 || Math.max(w,h)>8192)throw Error('출력 크기가 큽니다. 4096px 출력 또는 더 낮은 확대율을 선택해 주세요.')
  const b=p.bounds
  const cx=s.trim?(-native.l+margin)*factor:
    (s.center?w/2:(b.x+b.w/2+s.panX*zoom)*factor)
  const cy=s.trim?(-native.t+margin)*factor:
    (s.center?h/2:(b.y+b.h/2+s.panY*zoom)*factor)
  let layer:HTMLCanvasElement
  if(neutral) {
    layer=surface(w,h)
    const ctx=layer.getContext('2d')!
    ctx.imageSmoothingQuality='high'
    const x=cx-(b.x+b.w/2)*scale,y=cy-(b.y+b.h/2)*scale
    ctx.drawImage(p.image,scale===1?Math.round(x):x,scale===1?Math.round(y):y,p.width*scale,p.height*scale)
  } else {
    const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
    const mesh=photoMesh(p)
    try {
      const cap=renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE)
      if(Math.max(w,h)>cap) throw Error('이 GPU의 출력 크기를 초과했습니다.')
      filterTextures(mesh,renderer.capabilities.getMaxAnisotropy())
      const camera=new THREE.PerspectiveCamera(), scene=new THREE.Scene()
      scene.add(mesh);grade(mesh,s)
      cameraPose(camera,p,s,w,h,scale,cx-w/2,cy-h/2)
      renderer.setSize(w,h,false);renderer.setClearColor(0,0);renderer.render(scene,camera)
      layer=surface(w,h)
      layer.getContext('2d')!.drawImage(renderer.domElement,0,0)
    } finally {release(mesh);renderer.dispose();renderer.forceContextLoss()}
  }
  if(s.shadow && s.strength>0){
    const canvas=surface(w,h),ctx=canvas.getContext('2d')!,shadow=shadowStyle(p,s,scale)
    ctx.shadowColor=shadow.color;ctx.shadowOffsetX=shadow.x;ctx.shadowOffsetY=shadow.y;ctx.shadowBlur=shadow.blur*2
    ctx.drawImage(layer,0,0);layer=canvas
  }
  if(s.trim) layer=trimCanvas(layer)
  const resize=s.resolution==='original'?1:Number(s.resolution)/Math.max(layer.width,layer.height)
  const out=surface(layer.width*resize,layer.height*resize), ctx=out.getContext('2d')!
  if(s.background!=='transparent'){
    ctx.fillStyle=s.background==='white'?'#ffffff':'#e8ecf2';ctx.fillRect(0,0,out.width,out.height)
  }
  ctx.imageSmoothingQuality='high';ctx.drawImage(layer,0,0,out.width,out.height)
  return {blob:await png(out),width:out.width,height:out.height}
}
