import type { Terminal } from './smtTerminal'
import type { ProductId } from './products'

export type Point = [number, number]
export type Bounds = { x: number; y: number; w: number; h: number }
export type Limits = { left: number; right: number; down: number; up: number }
export type GeometryData = { positions: Float32Array; indices: Uint32Array }
export type Support = {photoId:string; matrix:number[]; quad:Point[]; direction:'left'|'right'|'up'|'down'}
export type StoredPhoto = {
  id: string; name: string; productId?:ProductId; original: Blob; cutout: Blob; width: number; height: number
  bounds: Bounds; limits: Limits; geometry: GeometryData; focal: number; calibrated: boolean; orbitNormal?:readonly [number,number,number]; revision?:number; contour?:Uint8Array; support?: Support
}
export type Photo = StoredPhoto & { terminal?:Terminal; source: HTMLImageElement; image: HTMLImageElement; supportImage?:HTMLImageElement; reference?:{support:Support;image:HTMLImageElement} }
export type Settings = {
  yaw: number; pitch: number; zoom: number; panX: number; panY: number; sensitivity: number
  brightness: number; contrast: number; temperature: number; shadow: boolean
  strength: number; direction: number; background: 'transparent' | 'white' | 'gray'
  resolution: 'original' | '2048' | '4096'; trim: boolean; center: boolean
}
export const defaults: Settings = {
  yaw: 0, pitch: 0, zoom: 100, panX: 0, panY: 0, sensitivity: 1, brightness: 0, contrast: 0,
  temperature: 0, shadow: false, strength: 25, direction: 110, background: 'transparent',
  resolution: 'original', trim: true, center: true
}
export const demoId = 'nc7000-calibration-1'
export const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value))
export function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}
export function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG를 생성할 수 없습니다.')), 'image/png'))
}
export async function decode(blob: Blob, retainUrl = false) {
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } catch (error) { URL.revokeObjectURL(url); throw error } finally { if (!retainUrl) URL.revokeObjectURL(url) }
}
export async function hydrate(photo: StoredPhoto): Promise<Photo> {
  const [source, image] = await Promise.all([decode(photo.original, true), decode(photo.cutout, true)])
  return { ...photo, source, image }
}
export const degrees = (n: number) => `${Number(n.toFixed(1))}°`
