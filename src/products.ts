import { demoId } from './model'
import { smtLeftObliqueId, smtLeftSideId, smtRightSideId } from './smtReferences'

export type ProductId = 'nc7000' | 'smt-t266'
export type DetailRegion = {title:string;x:number;y:number;w:number;h:number;sourceIndex?:number}
type CatalogPhoto = {
  id:ProductId
  photoId:string
  photoName:string
  imageUrl:string
  details:DetailRegion[]
}
type Product=CatalogPhoto & {label:string}
export const smtPhotoId='smt-t266-calibration-1'
export const referencePhotos:CatalogPhoto[]=[
  {id:'smt-t266',photoId:smtLeftObliqueId,photoName:'좌측 사선 · USB 포트',imageUrl:'/photos/smt-t266-ref-1.png',
    details:[
      {title:'LCD 화면',x:688,y:293,w:487,h:302},
      {title:'키패드',x:1020,y:528,w:445,h:377},
      {title:'USB 포트',x:795,y:745,w:98,h:87}
    ]},
  {id:'smt-t266',photoId:smtRightSideId,photoName:'우측면 · 전원 스위치',imageUrl:'/photos/smt-t266-ref-2.png',
    details:[
      {title:'전원 스위치',x:507,y:444,w:110,h:74},
      {title:'인증 스티커',x:641,y:406,w:111,h:106},
      {title:'후면 아치',x:785,y:265,w:335,h:267}
    ]},
  {id:'smt-t266',photoId:smtLeftSideId,photoName:'좌측면 · USB 포트',imageUrl:'/photos/smt-t266-ref-3.png',
    details:[
      {title:'USB 포트',x:558,y:429,w:114,h:74},
      {title:'측면 버튼',x:453,y:228,w:145,h:128},
      {title:'후면 아치',x:88,y:282,w:319,h:246}
    ]}
]
export const products:Record<ProductId,Product>={
  nc7000:{
    id:'nc7000',label:'NC-7000',photoId:demoId,photoName:'좌측 사선',imageUrl:'/photos/nc7000-source.png',
    details:[
      {title:'LCD 화면',x:234,y:162,w:157,h:117},
      {title:'키패드',x:307,y:245,w:201,h:162},
      {title:'하우징',x:175,y:260,w:111,h:107}
    ]
  },
  'smt-t266':{
    id:'smt-t266',label:'SMT-T266',photoId:smtPhotoId,photoName:'우측 사선',imageUrl:'/photos/smt-t266-source.png',
    details:[
      {title:'LCD 화면',sourceIndex:7,x:0,y:0,w:494,h:322},
      {title:'키패드',sourceIndex:6,x:0,y:0,w:382,h:270},
      {title:'하우징',x:315,y:295,w:238,h:184}
    ]
  }
}
export const catalogPhotos=[...Object.values(products),...referencePhotos]
