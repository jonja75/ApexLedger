import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export interface CompressedImage {
  base64: string;
  mimeType: 'image/jpeg';
  uri: string;
  width: number;
  height: number;
}

/**
 * Downscales to max 1280px on the long edge and re-encodes as JPEG q≈0.7 before upload.
 * Labels keep a little more resolution so small print stays legible to the model.
 */
export async function compressForAnalysis(uri: string, kind: 'label' | 'meal', srcWidth?: number, srcHeight?: number): Promise<CompressedImage> {
  const maxEdge = kind === 'label' ? 1600 : 1280;
  const ctx = ImageManipulator.manipulate(uri);
  const landscape = (srcWidth ?? 0) >= (srcHeight ?? 1);
  if ((srcWidth ?? Infinity) > maxEdge || (srcHeight ?? Infinity) > maxEdge) {
    ctx.resize(landscape ? { width: maxEdge } : { height: maxEdge });
  }
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: kind === 'label' ? 0.75 : 0.65, base64: true });
  ctx.release();
  ref.release();
  if (!out.base64) throw new Error('image_encode_failed');
  return { base64: out.base64, mimeType: 'image/jpeg', uri: out.uri, width: out.width, height: out.height };
}
