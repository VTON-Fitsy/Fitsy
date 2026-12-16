import { wardrobeLanguages, type WardrobeLanguage } from '../../shared/wardrobe/ui-language'

export const landingLanguages = wardrobeLanguages
export type LandingLanguage = WardrobeLanguage

const vi = {
  overview: 'Giới thiệu', runway: 'Sàn diễn', features: 'Tính năng', start: 'Bắt đầu', footer: 'Cuối trang',
  sectionNavigation: 'Đi đến một mục', mainNavigation: 'Điều hướng trang giới thiệu', language: 'Ngôn ngữ',
  theme: 'Giao diện tối', lightMode: 'Chuyển sang giao diện sáng', darkMode: 'Chuyển sang giao diện tối',
  fitting: 'Vào phòng thử đồ', feed: 'Xem bảng tin', heroTry: 'Thử ngay', learnMore: 'Tìm hiểu thêm', login: 'Đăng nhập', tryNow: 'Trải nghiệm ngay',
  hero: 'Phòng thử đồ ảo', heroTail: 'và trợ lý phối đồ',
  heroDetail: 'Phối những món bạn có, lưu bộ yêu thích và thử trang phục trên ảnh khi bạn sẵn sàng.',
  closing: 'Mặc đẹp mỗi ngày\nbắt đầu từ tủ đồ của bạn', closingDetail: 'Tiết kiệm thời gian, tự tin mỗi ngày cùng Fitsy.',
  featureTitle: 'Từ tủ đồ đến bộ phối của bạn', carousel: 'Thẻ tính năng', swipe: 'Vuốt hoặc dùng phím mũi tên',
  previousFeature: 'Tính năng trước', nextFeature: 'Tính năng tiếp theo',
  cards: [
    { tag: 'Bước 1', title: 'Số hóa tủ đồ', desc: 'Thêm ảnh quần áo và sắp xếp theo nhóm để tìm lại nhanh.' },
    { tag: 'Bước 2', title: 'Phối theo thời tiết', desc: 'Chọn món phù hợp với nhiệt độ và hoàn cảnh.' },
    { tag: 'Bước 3', title: 'Phối màu', desc: 'Thử đổi màu và phom dáng từ những món sẵn có.' },
    { tag: 'Bước 4', title: 'Thử đồ bằng AI', desc: 'Xem trang phục trên ảnh của bạn khi đã chọn xong bộ phối.' },
    { tag: 'Tủ đồ', title: 'Tủ đồ tối giản', desc: 'Phối nhiều bộ từ một nhóm món cơ bản.' },
    { tag: 'Bạn bè', title: 'Bình chọn', desc: 'Gửi hai lựa chọn cho bạn bè góp ý.' },
    { tag: 'Bộ đã lưu', title: 'Bộ sưu tập riêng', desc: 'Lưu các bộ bạn thích để mở lại khi cần.' },
  ],
  collection: 'Bộ sưu tập', season: 'Thu đông 2026',
  collectionDetail: 'Khám phá cách phối len, dạ, lụa và các chất liệu theo mùa.',
  tryLook: 'Thử bộ này', chooseLook: 'Chọn bộ phối', look: 'Bộ', previous: 'Bộ trước', next: 'Bộ sau',
  pause: 'Dừng tự chuyển bộ', play: 'Bật tự chuyển bộ', piecesIn: 'Các món trong bộ',
  mix: 'Phối đồ', mixTitle: 'Thử phối với tủ đồ mẫu',
  mixHintTouch: 'Chạm vào món để chọn. Giữ lại món bạn thích trước khi đổi bộ.',
  mixHint: 'Kéo món đến đúng ô hoặc chạm để chọn. Giữ lại món bạn thích trước khi đổi bộ.',
  closet: 'Tủ đồ mẫu', board: 'Bộ đang phối', shuffle: 'Gợi ý bộ khác', undo: 'Dùng lại bộ trước',
  keep: 'Giữ', release: 'Bỏ giữ', locked: 'Đang giữ', noAlternative: 'Hãy bỏ giữ một món để tìm bộ phối khác.',
  wrongSlot: 'Hãy thả món vào đúng nhóm.',
  footerExplore: 'Khám phá', footerAccount: 'Tài khoản', footerSupport: 'Hỗ trợ',
  signUp: 'Tạo tài khoản', privacy: 'Quyền riêng tư', terms: 'Điều khoản', contact: 'Liên hệ',
  backToTop: 'Lên đầu trang', rights: 'Bảo lưu mọi quyền.',
}

export const landingCopy = {
  vi,
  en: {
    overview: 'Overview', runway: 'Runway', features: 'Features', start: 'Get started', footer: 'Footer',
    sectionNavigation: 'Jump to a section', mainNavigation: 'Landing page navigation', language: 'Language',
    theme: 'Dark theme', lightMode: 'Switch to light mode', darkMode: 'Switch to dark mode',
    fitting: 'Open the fitting room', feed: 'View the feed', heroTry: 'Try it now', learnMore: 'Learn more', login: 'Sign in', tryNow: 'Get started',
    hero: 'A virtual fitting room', heroTail: 'and outfit planner',
    heroDetail: 'Style what you own, save your favorite outfits, and try them on your photo when you are ready.',
    closing: 'Get dressed with\nwhat you already own', closingDetail: 'Spend less time deciding what to wear with Fitsy.',
    featureTitle: 'From your wardrobe to your next outfit', carousel: 'Feature cards', swipe: 'Swipe or use the arrow keys',
    previousFeature: 'Previous feature', nextFeature: 'Next feature',
    cards: [
      { tag: 'Step 1', title: 'Digitize your wardrobe', desc: 'Add clothing photos and group items so they are easy to find.' },
      { tag: 'Step 2', title: 'Dress for the weather', desc: 'Pick pieces for the temperature and occasion.' },
      { tag: 'Step 3', title: 'Style by color', desc: 'Try a different color or silhouette with pieces you own.' },
      { tag: 'Step 4', title: 'AI try-on', desc: 'See your chosen outfit on your own photo.' },
      { tag: 'Wardrobe', title: 'Capsule wardrobe', desc: 'Build several outfits from a small set of essentials.' },
      { tag: 'Friends', title: 'Outfit polls', desc: 'Share two options and ask your friends to vote.' },
      { tag: 'Saved outfits', title: 'Private collection', desc: 'Save outfits you like and come back to them later.' },
    ],
    collection: 'Collection', season: 'Fall and winter 2026',
    collectionDetail: 'Explore seasonal outfits in knitwear, wool, and silk.',
    tryLook: 'Try this outfit', chooseLook: 'Select an outfit', look: 'Look', previous: 'Previous outfit', next: 'Next outfit',
    pause: 'Pause auto-advance', play: 'Resume auto-advance', piecesIn: 'Pieces in',
    mix: 'Mix outfits', mixTitle: 'Style the sample wardrobe',
    mixHintTouch: 'Tap a piece to select it. Lock pieces you want to keep before shuffling.',
    mixHint: 'Drag a piece to its slot or tap to select it. Lock pieces you want to keep before shuffling.',
    closet: 'Sample wardrobe', board: 'Current outfit', shuffle: 'Suggest another outfit', undo: 'Restore the previous outfit',
    keep: 'Keep', release: 'Unlock', locked: 'Locked', noAlternative: 'Unlock a piece to try a different outfit.',
    wrongSlot: 'Drop the piece in its matching slot.',
    footerExplore: 'Explore', footerAccount: 'Account', footerSupport: 'Support',
    signUp: 'Create account', privacy: 'Privacy', terms: 'Terms', contact: 'Contact',
    backToTop: 'Back to top', rights: 'All rights reserved.',
  },
} satisfies Record<LandingLanguage, typeof vi>

export type LandingCopy = typeof vi
