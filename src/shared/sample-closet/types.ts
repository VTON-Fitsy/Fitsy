import type { GarmentCategory } from '../../types/fitting-room'

export type SampleClosetPack = { id: string; label: { vi: string; en: string } }

/** Nhóm phong cách của Bộ phối sẵn (Hàn Quốc, Thu Đông...). */
export type SampleLookCollection = { id: string; label: { vi: string; en: string } }

export type SampleClosetItem = {
  id: string
  pack: string
  category: GarmentCategory
  /** Thuộc bộ cơ bản hiện sẵn cho người mới. */
  featured?: boolean
  /** Màu trung bình của món (ước lượng, đồ hoạ tiết không chính xác). */
  hex: string
}
