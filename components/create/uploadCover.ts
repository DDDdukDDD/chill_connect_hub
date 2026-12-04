import { compressImage } from '@/lib/media/compressor';
import { photoUploadForm } from '@/lib/media/uploadPhoto';

/** The shorter side of a cover, in pixels: a smaller picture is blurred on every card it fills */
const MIN_SIDE = 600;

/** A photo of the inside of a pocket, or one plain colour */
function isBlank(bitmap: ImageBitmap): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(bitmap, 0, 0, 24, 24);
  const { data } = ctx.getImageData(0, 0, 24, 24);
  const light: number[] = [];
  for (let i = 0; i < data.length; i += 4) light.push(0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]);
  const mean = light.reduce((sum, value) => sum + value, 0) / light.length;
  return Math.sqrt(light.reduce((sum, value) => sum + (value - mean) ** 2, 0) / light.length) < 4;
}

/** Checks and uploads one picture of a create form; `problem` says what to do about it */
export async function uploadCover(file: File, folder: string): Promise<{ url: string } | { problem: string }> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) return { problem: 'ใช้ได้เฉพาะไฟล์รูป .jpg .png .webp หรือ .avif' };
  if (file.size > 20 * 1024 * 1024) return { problem: 'รูปใหญ่เกิน 20MB ลองเลือกรูปที่เล็กลง' };
  try {
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (bitmap && Math.min(bitmap.width, bitmap.height) < MIN_SIDE) return { problem: `รูปนี้เล็กไป (${bitmap.width} × ${bitmap.height}) ใช้รูปที่ด้านสั้นอย่างน้อย ${MIN_SIDE} พิกเซลนะ` };
    if (bitmap && isBlank(bitmap)) return { problem: 'รูปนี้มองไม่เห็นอะไรเลย ลองเลือกรูปอื่นนะ' };
    bitmap?.close();
    const compressed = await compressImage(file, { maxWidth: 1600, maxHeight: 1600, quality: 0.82 });
    const res = await fetch('/api/upload', { method: 'POST', body: await photoUploadForm(compressed, folder) });
    const data = (await res.json().catch(() => null)) as { success?: boolean; url?: string; message?: string } | null;
    return res.ok && data?.success && data.url ? { url: data.url } : { problem: data?.message || 'อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง' };
  } catch {
    return { problem: 'อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง' };
  }
}
