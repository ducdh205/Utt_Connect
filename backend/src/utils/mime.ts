import { type Readable } from 'node:stream';
const OFFICE_BY_EXT: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const OLE_BY_EXT: Record<string, string> = {
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
};

/** Âm thanh (tin nhắn thoại) nhận theo nội dung tệp. */
export const AUDIO_MIMES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg']);

/** Ảnh và âm thanh được phát inline (thẻ <img>/<audio>); mọi loại khác luôn là tệp tải về. */
export const INLINE_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', ...AUDIO_MIMES]);

const startsWith = (buf: Buffer, hex: string, at = 0) => buf.subarray(at, at + hex.length / 2).toString('hex') === hex;

/** Loại tệp theo nội dung (magic bytes); đuôi chỉ dùng để phân biệt tệp Office dạng zip/OLE. Không tin mime client gửi. */
export function sniffMime(buf: Buffer, name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (startsWith(buf, '89504e470d0a1a0a')) return 'image/png';
  if (startsWith(buf, 'ffd8ff')) return 'image/jpeg';
  if (buf.subarray(0, 6).toString('latin1') === 'GIF87a' || buf.subarray(0, 6).toString('latin1') === 'GIF89a')
    return 'image/gif';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP')
    return 'image/webp';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (startsWith(buf, '504b0304')) return OFFICE_BY_EXT[ext] ?? 'application/zip';
  if (startsWith(buf, 'd0cf11e0a1b11ae1')) return OLE_BY_EXT[ext] ?? 'application/octet-stream';
  // Ghi âm từ trình duyệt: Chrome/Firefox cho WebM hoặc Ogg, Safari cho MP4 (đặt đuôi .m4a).
  if (startsWith(buf, '1a45dfa3') && (ext === 'webm' || ext === 'weba')) return 'audio/webm';
  if (buf.subarray(0, 4).toString('latin1') === 'OggS') return 'audio/ogg';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp' && ext === 'm4a') return 'audio/mp4';
  if (buf.subarray(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && ext === 'mp3'))
    return 'audio/mpeg';
  return 'application/octet-stream';
}

/** Content-Disposition với tên tệp ASCII dự phòng và filename* theo RFC 5987/6266. */
export function contentDisposition(kind: 'inline' | 'attachment', name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/** Tệp sẵn sàng gửi về trình duyệt. */
export interface FileContent {
  stream: Readable;
  mime: string;
  size: number;
  disposition: string;
}
