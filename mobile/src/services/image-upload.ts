import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';
import { wardrobePhotoMaxBytes, wardrobePhotoTypes } from '../../../src/shared/wardrobe/photo-intake';
import { t } from '@/i18n';

const supportedMimeTypes = new Set<string>(wardrobePhotoTypes);

type ExpoMultipartFile = Blob & {
  name: string;
  type: string;
  bytes: () => Promise<Uint8Array<ArrayBuffer>>;
};

const mimeFromName = (name: string) => {
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return '';
};

export function imageUploadFile(asset: ImagePickerAsset, fallbackName: string): ExpoMultipartFile {
  const localFile = asset.file ?? new File(asset.uri);
  if (localFile instanceof File && !localFile.exists) {
    throw new Error(t('Không thể đọc ảnh đã chọn. Vui lòng chọn lại ảnh.'));
  }

  const rawMimeType = (asset.mimeType || localFile.type || mimeFromName(asset.fileName || localFile.name)).toLowerCase();
  const mimeType = rawMimeType === 'image/jpg' ? 'image/jpeg' : rawMimeType;
  if (!supportedMimeTypes.has(mimeType)) {
    throw new Error(t('Ảnh cần có định dạng JPG, PNG hoặc WebP.'));
  }

  const size = asset.fileSize ?? localFile.size;
  if (!size) throw new Error(t('Tệp ảnh không có dữ liệu.'));
  if (size > wardrobePhotoMaxBytes) {
    throw new Error(t('Ảnh vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.'));
  }

  const sourceName = asset.fileName || localFile.name || fallbackName;
  const name = /\.(jpe?g|png|webp)$/i.test(sourceName) ? sourceName : fallbackName;
  if (asset.file) return asset.file as ExpoMultipartFile;
  return {
    name,
    type: mimeType,
    bytes: () => localFile.bytes(),
  } as ExpoMultipartFile;
}

/** Cạnh dài tối đa gửi lên máy chủ; ảnh máy ảnh 12–48 MP được thu nhỏ trước để tải nhanh và nhẹ. */
const MAX_UPLOAD_EDGE = 2048;

/**
 * Thu nhỏ ảnh lớn về cạnh dài 2048 px trước khi tải lên. Ảnh đã nhỏ, ảnh trên web hoặc khi
 * thu nhỏ lỗi thì giữ nguyên ảnh gốc. PNG giữ PNG để không mất nền trong suốt.
 */
export async function shrinkForUpload(asset: ImagePickerAsset): Promise<ImagePickerAsset> {
  const longEdge = Math.max(asset.width ?? 0, asset.height ?? 0);
  if (Platform.OS === 'web' || asset.file || longEdge <= MAX_UPLOAD_EDGE) return asset;
  try {
    const scale = MAX_UPLOAD_EDGE / longEdge;
    const png = (asset.mimeType ?? '').toLowerCase() === 'image/png' || /\.png$/i.test(asset.fileName ?? '');
    const rendered = await ImageManipulator.manipulate(asset.uri)
      .resize({ width: Math.round(asset.width * scale), height: Math.round(asset.height * scale) })
      .renderAsync();
    const saved = await rendered.saveAsync(png ? { format: SaveFormat.PNG } : { format: SaveFormat.JPEG, compress: 0.88 });
    const baseName = (asset.fileName ?? 'photo').replace(/\.[^.]+$/, '');
    return {
      ...asset,
      uri: saved.uri,
      width: saved.width,
      height: saved.height,
      fileSize: undefined,
      mimeType: png ? 'image/png' : 'image/jpeg',
      fileName: baseName + (png ? '.png' : '.jpg'),
    };
  } catch {
    return asset;
  }
}
