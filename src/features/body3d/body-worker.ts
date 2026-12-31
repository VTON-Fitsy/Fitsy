/** Chạy nền: khớp cơ thể theo số đo và mô phỏng vải, để trang không bị khựng. */
import { fitBody, loadBody, type BodyData, type Gender, type Measurements } from './body-model'
import { dress, type ClothMesh, type DressItem } from './dress'

export type BodyRequest = { job: number; assets: string; measurements: Measurements; items: DressItem[] }
export type BodyReply =
  | { job: number; ok: true; posed: Float32Array; measured: Record<string, number>; meshes: ClothMesh[]; failed: string[] }
  | { job: number; ok: false; message: string }

const bodies = new Map<Gender, Promise<BodyData>>()
const scope = self as unknown as { onmessage: ((event: MessageEvent<BodyRequest>) => void) | null; postMessage: (message: BodyReply) => void }

scope.onmessage = async ({ data }) => {
  const { job, assets, measurements, items } = data
  try {
    const { gender } = measurements
    if (!bodies.has(gender)) bodies.set(gender, loadBody(`${assets}/${gender}.bin`).catch((error: unknown) => { bodies.delete(gender); throw error }))
    const body = await bodies.get(gender)!
    const fitted = fitBody(body, measurements)
    scope.postMessage({ job, ok: true, measured: fitted.measured, ...dress(body, fitted, items) })
  } catch (error) {
    scope.postMessage({ job, ok: false, message: error instanceof Error ? error.message : '' })
  }
}
