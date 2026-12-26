/**
 * Ảnh thu nhỏ của Tủ đồ mẫu do scripts/optimize-dist.mjs tạo lúc build, nên chỉ có ở bản production.
 * Khi chạy dev thì dùng ảnh gốc.
 */
const SIZES = '(min-width: 1024px) 220px, 45vw'

const thumbnail = (path: string, width: number) => path.replace(/\.webp$/, `-w${width}.webp`)

/** Ảnh bộ phối gốc rộng 1024px. */
export const sampleLookThumbnailProps = (path: string) => import.meta.env.PROD
  ? { src: thumbnail(path, 320), srcSet: `${thumbnail(path, 320)} 320w, ${thumbnail(path, 640)} 640w`, sizes: SIZES }
  : { src: path }

/** Ảnh món gốc rộng 640px. */
export const sampleItemThumbnailProps = (path: string) => import.meta.env.PROD
  ? { src: thumbnail(path, 320), srcSet: `${thumbnail(path, 320)} 320w, ${path} 640w`, sizes: SIZES }
  : { src: path }
