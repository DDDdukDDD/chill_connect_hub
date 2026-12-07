import { NextResponse } from 'next/server';
import { mediaStorage } from '@/lib/media';
import { hasAdminCredentials } from '@/lib/adminApiAuth';
import { getSessionMember, isSameOrigin } from '@/lib/members/session';
import { clientIp, isRateLimited } from '@/lib/rateLimit';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

// Only a signed-in member or staff may upload (2026-11-01: it was open to anyone while members had no server
// identity; every caller is a signed-in screen now). Members are also limited per IP (shared by every server,
// lib/rateLimit.ts) to curb abuse of paid storage; admin sessions are not limited.
// 40 since BE-541 (2026-12-07): a post's photos now upload while its caption is written, and again if one is edited after
const UPLOAD_LIMIT = 40;
const UPLOAD_WINDOW_MS = 10 * 60 * 1000;
/** An 800 px WebP is 60–150 KB; anything far past that is not a small copy */
const MAX_SMALL_BYTES = 512 * 1024;

/** A trip is told from many photos at once (docs/TRIPS_PLAN.md): its own allowance, counted per member */
const TRIP_UPLOAD_LIMIT = 320;
const TRIP_UPLOAD_WINDOW_MS = 60 * 60 * 1000;

async function isUploadLimited(request: Request, folder: string, memberId: string | undefined): Promise<boolean> {
  if (await hasAdminCredentials(request)) return false;
  if (folder === 'trips' && memberId) return isRateLimited(`upload-trip:${memberId}`, TRIP_UPLOAD_LIMIT, TRIP_UPLOAD_WINDOW_MS);
  return isRateLimited(`upload:${clientIp(request)}`, UPLOAD_LIMIT, UPLOAD_WINDOW_MS);
}

// Identify raster image formats from their magic bytes
function detectImageType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp' && ['avif', 'avis'].includes(buffer.toString('ascii', 8, 12))) return 'image/avif';
  return null;
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  const member = await getSessionMember(request);
  if (!member && !await hasAdminCredentials(request)) {
    return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนอัปโหลดรูป' }, { status: 401 });
  }
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const folder = (formData.get('folder') as string) || 'events';
    if (await isUploadLimited(request, folder, member?.id)) {
      return NextResponse.json(
        { success: false, message: 'อัปโหลดบ่อยเกินไป กรุณาลองใหม่ในอีกสักครู่' },
        { status: 429 }
      );
    }

    if (!file) {
      return NextResponse.json(
        { success: false, message: 'ไม่พบไฟล์รูปภาพที่ต้องการอัปโหลด' },
        { status: 400 }
      );
    }

    // Safety checks (SVG is not accepted: it can carry scripts and is served from our origin)
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        {
          success: false,
          message: `ประเภทไฟล์ไม่รองรับ (${file.type}) รองรับเฉพาะ JPG, PNG, WEBP, AVIF`,
        },
        { status: 400 }
      );
    }

    const maxSizeBytes = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSizeBytes) {
      return NextResponse.json(
        {
          success: false,
          message: 'ขนาดไฟล์เกิน 5MB กรุณาใช้รูปภาพขนาดเล็กลงหรือผ่านการบีบอัด',
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // The declared MIME type comes from the client; verify the file signature matches it
    if (detectImageType(buffer) !== file.type) {
      return NextResponse.json(
        { success: false, message: 'เนื้อหาไฟล์ไม่ตรงกับประเภทรูปภาพที่ระบุ' },
        { status: 400 }
      );
    }

    // The phone's small copy (lib/media/uploadPhoto.ts): kept only when it is the same type and checks out; otherwise
    // the photo is stored alone and screens show the original
    const small = formData.get('small');
    let smallCopy: Buffer | undefined;
    if (small instanceof File && small.type === file.type && small.size > 0 && small.size <= MAX_SMALL_BYTES && small.size < file.size) {
      const smallBuffer = Buffer.from(await small.arrayBuffer());
      if (detectImageType(smallBuffer) === file.type) smallCopy = smallBuffer;
    }

    const result = await mediaStorage.upload(buffer, file.name, file.type, {
      folder,
      maxSizeBytes,
      smallCopy,
    });

    return NextResponse.json({
      success: true,
      url: result.url,
      key: result.key,
      size: result.size,
      mimeType: result.mimeType,
      originalName: result.originalName,
    });
  } catch (error) {
    console.error('Error in /api/upload POST:', error);
    const msg = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการอัปโหลดรูปภาพ';
    return NextResponse.json({ success: false, message: msg }, { status: 500 });
  }
}
