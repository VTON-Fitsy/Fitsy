// Chạy sau `vite build`: tạo ảnh thu nhỏ cho Tủ đồ mẫu và nén sẵn JS/CSS, để máy chủ (0,15 CPU) không phải
// làm việc này cho từng lượt tải. Chỉ ghi vào dist/ và node_modules/.cache, không đổi file nào trong repo.
import { createHash, randomUUID } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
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

// Build ở máy mình nhớ lại kết quả lần trước theo nội dung file gốc, nên chỉ làm lại file mới hoặc đã đổi.
// CI và Render luôn làm từ đầu, để cache không bị tải lên cùng bản build.
const CACHE = process.env.CI || process.env.RENDER ? null : 'node_modules/.cache/optimize-dist'
const usedKeys = new Set()
let reused = 0

/** `recipe` là mọi thứ ngoài nội dung file có thể làm kết quả khác đi (cỡ, chất lượng, phiên bản thư viện). */
const cached = async (content, recipe, target, make) => {
  if (!CACHE) return writeFile(target, await make())
  const key = createHash('sha256').update(JSON.stringify(recipe)).update(content).digest('hex')
  usedKeys.add(key)
  const entry = path.join(CACHE, key)
  try {
    await copyFile(entry, target)
    reused += 1
    return
  } catch { /* chưa có trong cache */ }
  const result = await make()
  await writeFile(target, result)
  // Ghi ra tên tạm rồi mới đổi tên, để build bị tắt giữa chừng không để lại file cụt. Cache hỏng không làm hỏng build.
  const temporary = `${entry}.${randomUUID()}.tmp`
  await writeFile(temporary, result).then(() => rename(temporary, entry)).catch(() => undefined)
}
if (CACHE) await mkdir(CACHE, { recursive: true })

const thumbnailJobs = []
for (const { directory, widths } of THUMBNAILS) {
  for (const file of await readdir(directory)) {
    if (!file.endsWith('.webp') || /-w\d+\.webp$/.test(file)) continue
    for (const width of widths) {
      thumbnailJobs.push(async () => {
        const content = await readFile(path.join(directory, file))
        const resize = { width, withoutEnlargement: true }
        const webp = { quality: 78, effort: 4 }
        await cached(content, { resize, webp, versions: sharp.versions }, path.join(directory, file.replace(/\.webp$/, `-w${width}.webp`)),
          () => sharp(content).resize(resize).webp(webp).toBuffer())
      })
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
  await Promise.all([
    cached(content, { brotli: quality }, target + '.br', () => brotli(content, {
      params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: content.length },
    })),
    cached(content, { gzip: 9 }, target + '.gz', () => gzipAsync(content, { level: 9 })),
  ])
}))

// Bỏ kết quả của những file không còn dùng, để cache không phình dần theo từng bản JS.
if (CACHE) {
  const stale = (await readdir(CACHE)).filter((name) => !usedKeys.has(name))
  await Promise.all(stale.map((name) => rm(path.join(CACHE, name), { force: true }).catch(() => undefined)))
}

console.log(`[optimize-dist] ${thumbnailJobs.length} ảnh thu nhỏ, ${assets.length} file nén sẵn${CACHE ? ` (dùng lại ${reused} file từ lần build trước)` : ''}`)
