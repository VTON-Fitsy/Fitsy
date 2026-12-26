// Chạy sau `vite build`: tạo ảnh thu nhỏ cho Tủ đồ mẫu và nén sẵn JS/CSS, để máy chủ (0,15 CPU) không phải
// làm việc này cho từng lượt tải. Chỉ ghi vào dist/, không đổi file nào trong repo.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'
import sharp from 'sharp'

const brotli = promisify(brotliCompress)
const gzipAsync = promisify(gzip)

// Khớp với src/features/wardrobe/sample-thumbnail.ts. Ảnh món gốc đã là 640px nên chỉ cần thêm cỡ 320.
const THUMBNAILS = [
  { directory: 'dist/sample-closet/looks', widths: [320, 640] },
  { directory: 'dist/sample-closet/items', widths: [320] },
]

const runInBatches = async (jobs, size = 4) => {
  for (let index = 0; index < jobs.length; index += size) await Promise.all(jobs.slice(index, index + size).map((job) => job()))
}

const thumbnailJobs = []
for (const { directory, widths } of THUMBNAILS) {
  for (const file of await readdir(directory)) {
    if (!file.endsWith('.webp') || /-w\d+\.webp$/.test(file)) continue
    for (const width of widths) {
      thumbnailJobs.push(() => sharp(path.join(directory, file))
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 78, effort: 4 })
        .toFile(path.join(directory, file.replace(/\.webp$/, `-w${width}.webp`))))
    }
  }
}
await runInBatches(thumbnailJobs)

const assets = (await readdir('dist/assets')).filter((file) => /\.(js|mjs|css|wasm)$/.test(file))
await runInBatches(assets.map((file) => async () => {
  const target = path.join('dist/assets', file)
  const content = await readFile(target)
  // File wasm hơn 20 MB: mức 11 mất cả phút mà chỉ nhỏ thêm chút ít.
  const quality = file.endsWith('.wasm') ? 9 : 11
  const [br, gz] = await Promise.all([
    brotli(content, { params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: content.length } }),
    gzipAsync(content, { level: 9 }),
  ])
  await Promise.all([writeFile(target + '.br', br), writeFile(target + '.gz', gz)])
}))

console.log(`[optimize-dist] ${thumbnailJobs.length} ảnh thu nhỏ, ${assets.length} file nén sẵn`)
