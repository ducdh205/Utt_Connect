import JSZip from 'jszip';
import { sniffMime } from '../common/mime';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Tệp Office thật có vài trăm mục; zip nhiều hơn mức này bị coi là không hỗ trợ. */
const MAX_ZIP_ENTRIES = 10_000;

export const DOCUMENT_EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  [DOCX]: 'docx',
  [PPTX]: 'pptx',
  [XLSX]: 'xlsx',
};

/** Phát inline: PDF và ảnh. Các loại còn lại luôn tải về. */
export const INLINE_DOCUMENT_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg']);

/**
 * Loại tệp tài liệu theo nội dung (không tin đuôi hay mime client gửi); null nếu không thuộc danh sách cho phép.
 * Tệp zip phải có `[Content_Types].xml` và thư mục `word/`, `ppt/` hoặc `xl/` mới là docx, pptx, xlsx.
 */
export async function sniffDocumentMime(buf: Buffer): Promise<string | null> {
  const mime = sniffMime(buf, '');
  if (mime === 'application/pdf' || mime === 'image/png' || mime === 'image/jpeg') return mime;
  if (mime !== 'application/zip') return null;
  let names: string[];
  try {
    names = Object.keys((await JSZip.loadAsync(buf)).files);
  } catch {
    return null;
  }
  if (names.length > MAX_ZIP_ENTRIES) return null;
  if (!names.includes('[Content_Types].xml')) return null;
  const has = (dir: string) => names.some((n) => n.startsWith(dir));
  if (has('word/')) return DOCX;
  if (has('ppt/')) return PPTX;
  if (has('xl/')) return XLSX;
  return null;
}
