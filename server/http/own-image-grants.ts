import type { Response } from 'express'

/**
 * Route vừa đọc từ CSDL danh sách ảnh của chính người đang đăng nhập thì báo lại ở đây, để các request
 * `/uploads/:key` ngay sau đó không phải hỏi quyền từng ảnh. Chỉ truyền khoá ảnh thuộc về người dùng này.
 */
export const grantOwnImages = (response: Response, keys: Iterable<string | null | undefined>): void => {
  const grant = response.locals.grantOwnImages as ((keys: string[]) => void) | undefined
  grant?.([...keys].filter((key): key is string => Boolean(key)))
}
