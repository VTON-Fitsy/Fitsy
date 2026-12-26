let running = false

/** true khi đang tải trước: lỗi lúc này không được làm trang tự tải lại (xem vite:preloadError ở main.tsx). */
export const isPrefetching = () => running

const whenIdle = (run: () => void) => {
  // Safari chưa có requestIdleCallback.
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 3_000 })
  else run()
}

/** Tải trước các màn hay mở khi trình duyệt rảnh. Trả về hàm huỷ. */
export const prefetchWhenIdle = (loaders: Array<() => Promise<unknown>>, delayMs = 2_000) => {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (connection?.saveData) return () => undefined
  let cancelled = false
  const timer = window.setTimeout(() => whenIdle(() => {
    if (cancelled) return
    running = true
    void Promise.allSettled(loaders.map((load) => load())).then(() => { running = false })
  }), delayMs)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
  }
}
