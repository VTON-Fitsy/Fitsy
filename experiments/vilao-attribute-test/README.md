# Đo ktv/gpt-5.6-terra (vilao.ai) làm model chấm thuộc tính đồ

Chạy đúng prompt/schema của app (`GarmentExtractorService.analyzeGarments`, `ATTRIBUTE_FIELD_INSTRUCTIONS`,
`SUBTYPES_BY_CATEGORY`), ảnh 384px webp, lô 8 món như `GarmentAttributeAnalyzer`.

```bash
# 1. Mẫu: 100 outfit Polyvore (disjoint test), mỗi outfit 1 món, xoay vòng 6 loại
python3 -I experiments/vilao-attribute-test/build_polyvore_sample.py /tmp/polyvore 100
# 2. Đo (đọc VILAO_API_KEY, VILAO_BASE_URL; không in khoá)
NODE_USE_ENV_PROXY=1 npx tsx experiments/vilao-attribute-test/run-attribute-benchmark.ts /tmp/polyvore /tmp/results.json
# So với model hiện tại (OpenRouter): PROVIDER=openrouter MODEL=google/gemini-3.1-flash-lite PRICE_IN_PER_M=… PRICE_OUT_PER_M=…
```

`NODE_USE_ENV_PROXY=1` chỉ cần khi mạng đi qua HTTPS proxy (fetch của Node không tự đọc HTTPS_PROXY).

## Kết quả 2026-12-17 (100 món / 100 outfit, 13 lần gọi)

| Chỉ số | Kết quả |
|---|---|
| HTTP OK / JSON hợp lệ | 13/13 lần gọi, 100/100 món |
| JSON thô đúng schema (đủ trường, đúng giá trị liệt kê) | 100/100 |
| subType thuộc đúng nhóm loại Polyvore | 95/100 |
| subType khớp từ khoá tên Polyvore | 58/69 (84,1%) |
| Màu chính khớp tên | 26/33 (78,8%) |
| Chất liệu khớp tên/mô tả | 33/42 (78,6%) |
| Hoa văn khớp tên/mô tả | 12/14 |
| layer nhất quán với loại | 93/100 |
| Độ trễ mỗi lần gọi (8 món) | p50 10,6 s, p90 15,2 s, max 17,2 s |
| Token | 28.650 vào, 12.963 ra (4.272 suy luận) |
| Chi phí theo giá niêm yết (₫200 / ₫1.000 mỗi 1M token) | ₫18,7 tổng, ≈ ₫0,19 / món |

Nhãn so sánh là nhãn yếu (loại Polyvore + từ khoá trong tên), nên một phần "sai" là do nhãn: soát tay
8 ca sai thì ~5 ca model đúng (Polyvore gắn nhầm loại, tên "denim" nhưng ảnh màu be, ảnh chỉ là cận vải).
