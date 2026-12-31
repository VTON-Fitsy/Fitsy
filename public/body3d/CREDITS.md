# Nguồn của mô hình 3D

Hai người mẫu là người hư cấu, không dựa trên ảnh của người thật nào.

| Phần | Nguồn | Giấy phép |
| --- | --- | --- |
| Lưới thân và các độ lệch số đo (`female.bin`, `male.bin`) | MakeHuman | CC0 1.0 |
| Giày (`*-shoes.webp` và lưới giày trong `*.bin`) | Có sẵn từ bản trước, chưa kiểm lại nguồn | Cần xác nhận |
| Hình khối đầu, tai, mắt (`*-head.bin`) | [Google GNM v4](https://huggingface.co/google/gnm-v4), khớp bằng [GLR v4](https://huggingface.co/google/glr-v4) và [GMR v4](https://huggingface.co/google/gmr-v4) | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Ảnh da mặt (`*-face.webp`, `*-face-n.webp`) | Chân dung hư cấu tạo bằng [Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) | Mô hình tạo ảnh: Apache 2.0 |
| Tóc, lông mi, mắt, ảnh da thân (`hair.webp`, `*-eye.webp`, `*-skin.webp`) | Dựng riêng cho Fitsy; ảnh da thân chỉnh màu từ bản có sẵn trước đó | Của dự án (ảnh da thân theo nguồn của bản trước) |

Đã sửa so với bản gốc: đầu GNM được khớp theo chân dung, nối vào cổ thân MakeHuman, bỏ phần thừa và nén lại;
lưới thân được làm phẳng nhẹ ở ngực để lớp áo lót nền trông gọn. Số đo và cách chỉnh số đo giữ nguyên.
