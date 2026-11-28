# Wardrobe insights

Thống kê tủ đồ từ danh sách trang phục, outfit và màu đã tải của một người dùng. Gói chạy cục bộ trong ứng dụng, dùng được với Node hoặc trình duyệt và có khai báo TypeScript.

```ts
import { summarizeWardrobe } from '@hdwc-151/wardrobe-insights';

const stats = summarizeWardrobe({
  garments, outfits, colors, categories: ['top', 'bottom', 'shoes'], now: Date.now(),
});
```

Caller-provided category order and tie order are preserved. The report includes total items, outfit count, category counts, up to three favorites, up to eight items older than seven days with no recorded use in the past thirty days, and color counts. Pass rows for a single account and include all available pages. Only colors belonging to the supplied garments are counted.
