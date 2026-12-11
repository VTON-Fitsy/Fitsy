import { t } from '../../i18n'
export type FashionFrame = {
  id: number
  title: string
  subtitle: string
  tag: string
  category: string
  desc: string
  colors: [string, string, string]
  accent: string
}

export type ConveyorViewMode = 'sketch' | 'curved' | 'cinema'

export const FASHION_FRAMES: FashionFrame[] = [
  {
    id: 1,
    title: t('PHÒNG THỬ ĐỒ ẢO AI'),
    subtitle: 'VIRTUAL TRY-ON',
    tag: t('Ướm thử trực quan'),
    category: t('Thử đồ AI'),
    desc: t('Ướm thử trang phục trực tiếp lên vóc dáng thực tế của bạn trong 1.2s, chuẩn xác về ánh sáng, nếp vải và độ rủ tự nhiên.'),
    colors: ['#12182c', '#2c193e', '#ff5a6e'],
    accent: '#ff5a6e',
  },
  {
    id: 2,
    title: t('SỐ HOÁ TỦ ĐỒ 1-CHẠM'),
    subtitle: 'DIGITAL CLOSET',
    tag: t('Tách nền tự động'),
    category: t('Tủ đồ thông minh'),
    desc: t('Chụp ảnh bằng điện thoại, AI tự động tách nền studio trong suốt và phân loại áo, quần, váy, giày trong tích tắc.'),
    colors: ['#0d2318', '#173f24', '#52b788'],
    accent: '#52b788',
  },
  {
    id: 3,
    title: t('GỢI Ý THEO THỜI TIẾT'),
    subtitle: 'WEATHER ADAPTIVE',
    tag: t('Đồng bộ thời tiết'),
    category: t('Trợ lý Stylist'),
    desc: t('Tự động cập nhật nhiệt độ và nắng mưa thực tế tại địa phương để đề xuất chất liệu và phom dáng thoáng mát, phù hợp nhất.'),
    colors: ['#241508', '#6b4623', '#f5b041'],
    accent: '#f5b041',
  },
  {
    id: 4,
    title: t('PHỐI ĐỒ THEO HOÀN CẢNH'),
    subtitle: 'OCCASION STYLIST',
    tag: t('Chuẩn sự kiện'),
    category: t('Trợ lý Stylist'),
    desc: t('Lựa chọn bối cảnh: Đi biển, Đi làm, Dạo phố, Hẹn hò, Dự tiệc — AI tự động lọc và kết hợp các món đồ có sẵn trong tủ.'),
    colors: ['#042235', '#0f544b', '#00dfd8'],
    accent: '#00dfd8',
  },
  {
    id: 5,
    title: t('PHỐI MÀU HÀI HOÀ 100%'),
    subtitle: 'COLOR HARMONY',
    tag: t('Bánh xe màu sắc'),
    category: t('Quy tắc thẩm mỹ'),
    desc: t('Thuật toán phối màu chuẩn thời trang (đơn sắc, tương phản, tông trung tính) đảm bảo tổng thể trang phục luôn thanh lịch.'),
    colors: ['#171412', '#383533', '#e0a96d'],
    accent: '#e0a96d',
  },
  {
    id: 6,
    title: t('TỦ ĐỒ CON NHỘNG CAPSULE'),
    subtitle: 'MINIMALIST WARDROBE',
    tag: t('Tối ưu tủ đồ'),
    category: t('Chiến lược phối đồ'),
    desc: t('Tối đa hoá hơn 30 bản phối đa dạng chỉ từ những món đồ cơ bản chọn lọc, tiết kiệm thời gian chọn đồ mỗi sáng.'),
    colors: ['#1c1c1c', '#333333', '#ffffff'],
    accent: '#ffffff',
  },
  {
    id: 7,
    title: t('BÌNH CHỌN CÙNG BẠN BÈ'),
    subtitle: 'SOCIAL FASHION POLL',
    tag: t('Góp ý nhanh 5s'),
    category: t('Cộng đồng'),
    desc: t('Phân vân giữa các bộ đồ trước buổi hẹn? Tạo poll bình chọn bí mật gửi cho hội bạn thân để nhận ý kiến khách quan tức thì.'),
    colors: ['#2e042c', '#6b006b', '#ff69b4'],
    accent: '#ff69b4',
  },
  {
    id: 8,
    title: t('XUẤT LOOKBOOK CHUẨN TẠP CHÍ'),
    subtitle: 'EDITORIAL LOOKBOOK',
    tag: t('Poster chất lượng cao'),
    category: t('Lưu & Chia sẻ'),
    desc: t('Lưu giữ nhật ký phong cách cá nhân với poster lookbook Showcase Grid sắc nét kèm ghi chú nhiệt độ và thông điệp của stylist.'),
    colors: ['#151d2a', '#283344', '#38bdf8'],
    accent: '#38bdf8',
  },
]
