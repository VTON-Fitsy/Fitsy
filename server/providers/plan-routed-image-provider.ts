import { aiProviderSwitch } from './ai-provider-switch.js'
import type { GenerateImageInput, GeneratedImage, ImageProvider } from './image-provider.js'

/**
 * Chọn bên tạo ảnh cho từng lượt, nên admin gạt nút là lượt sau đổi ngay.
 * Chưa chọn bên nào: gói Free và admin dùng `vilao` (nếu có), gói trả phí dùng `main` (IMAGE_PROVIDER).
 * Đã chọn: gói trả phí luôn OpenRouter; gói Free và admin theo bên được chọn.
 */
export class PlanRoutedImageProvider implements ImageProvider {
  constructor(
    private readonly main: ImageProvider,
    private readonly vilao: ImageProvider | undefined,
    private readonly openrouter: () => ImageProvider,
  ) {}

  generate(input: GenerateImageInput): Promise<GeneratedImage> {
    const chosen = aiProviderSwitch()
    if (input.preferVilao && this.vilao && chosen !== 'openrouter') return this.vilao.generate(input)
    return (chosen ? this.openrouter() : this.main).generate(input)
  }

  clearCache() {
    this.main.clearCache?.()
    this.vilao?.clearCache?.()
  }
}
