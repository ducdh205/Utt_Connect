export interface ImageSize {
  width: number;
  height: number;
}

/**
 * Kích thước hiển thị của ảnh PNG/JPEG, chỉ đọc phần đầu tệp; null nếu không đọc được.
 * Ảnh điện thoại chụp dọc thường lưu nằm ngang kèm EXIF xoay 90°: trình duyệt tự xoay nên đổi chiều ở đây.
 */
export function imageSize(buf: Buffer): ImageSize | null {
  try {
    const size = buf.readUInt32BE(0) === 0x89504e47 ? pngSize(buf) : buf.readUInt16BE(0) === 0xffd8 ? jpegSize(buf) : null;
    return size && size.width > 0 && size.height > 0 ? size : null;
  } catch {
    return null; // tệp cụt hoặc hỏng: đọc quá cuối
  }
}

const pngSize = (buf: Buffer): ImageSize => ({ width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });

/** SOF0–SOF15 (khung ảnh, có kích thước), trừ DHT, JPG và DAC cùng dải mã. */
const isFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

function jpegSize(buf: Buffer): ImageSize | null {
  let rotated = false;
  let at = 2;
  for (;;) {
    if (buf.readUInt8(at) !== 0xff) return null;
    while (buf.readUInt8(at) === 0xff) at++; // 0xFF lặp lại là byte đệm
    const marker = buf.readUInt8(at++);
    const length = buf.readUInt16BE(at);
    if (length < 2) return null;
    if (isFrame(marker)) {
      const height = buf.readUInt16BE(at + 3);
      const width = buf.readUInt16BE(at + 5);
      return rotated ? { width: height, height: width } : { width, height };
    }
    if (marker === 0xe1) rotated ||= isRotated(buf.subarray(at + 2, at + length));
    at += length;
  }
}

/** EXIF Orientation (0x0112) từ 5 đến 8: ảnh xoay 90° hoặc 270°. */
function isRotated(app1: Buffer): boolean {
  if (app1.subarray(0, 6).toString('latin1') !== 'Exif\0\0') return false;
  const tiff = app1.subarray(6);
  const le = tiff.subarray(0, 2).toString('latin1') === 'II';
  const u16 = (i: number) => (le ? tiff.readUInt16LE(i) : tiff.readUInt16BE(i));
  try {
    const ifd = le ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    const count = u16(ifd);
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12;
      if (u16(entry) === 0x0112) return u16(entry + 8) >= 5 && u16(entry + 8) <= 8;
    }
  } catch {
    // EXIF hỏng: coi như không xoay
  }
  return false;
}
