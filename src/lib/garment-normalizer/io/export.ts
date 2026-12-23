import type { NormalizedGarment, NormalizeMeta, RGBAImage } from '../types'
import { createCanvas } from './canvas'

/**
 * TECHNICAL ARCHITECTURAL NOTE ON CANVAS ALPHA ACCURACY:
 * When Canvas 2D `getImageData` is invoked, the browser engine automatically
 * un-premultiplies alpha. For pixels with near-zero alpha (1-10/255), this precision
 * truncation can cause slight color drift.
 *
 * Therefore, our pipeline executes Phase 2 (Color Decontamination) directly on the raw
 * un-premultiplied buffer BEFORE any geometric warping or canvas scaling. This ensures
 * that edge pixels already have exact core garment pigment, completely avoiding
 * gray/white/dark edge discoloration across canvas drawImage operations.
 */

export async function exportNormalizedAssets(
  canvasImage: RGBAImage,
  meta: NormalizeMeta,
): Promise<NormalizedGarment> {
  const { width, height, data } = canvasImage

  // item.png: 1024x1024 transparent RGBA
  const itemCanvas = createCanvas(width, height)
  const imgData = itemCanvas.ctx.createImageData(width, height)
  imgData.data.set(data)
  itemCanvas.ctx.putImageData(imgData, 0, 0)
  const itemBlob = await itemCanvas.toBlob('image/png')

  return { item: itemBlob, meta }
}
