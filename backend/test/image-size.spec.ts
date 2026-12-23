import { imageSize } from '../src/utils/image-size';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

const u16 = (n: number) => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n);
  return b;
};
const segment = (marker: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, marker]), u16(body.length + 2), body]);
const sof = (width: number, height: number, marker = 0xc0) =>
  segment(marker, Buffer.concat([Buffer.from([8]), u16(height), u16(width), Buffer.from([1, 1, 0x11, 0])]));

/** APP1 EXIF chỉ có một mục: Orientation (0x0112). */
function exif(orientation: number, le: boolean) {
  const tiff = Buffer.alloc(26);
  tiff.write(le ? 'II' : 'MM', 0, 'latin1');
  const w16 = (v: number, at: number) => (le ? tiff.writeUInt16LE(v, at) : tiff.writeUInt16BE(v, at));
  const w32 = (v: number, at: number) => (le ? tiff.writeUInt32LE(v, at) : tiff.writeUInt32BE(v, at));
  w16(42, 2);
  w32(8, 4);
  w16(1, 8);
  w16(0x0112, 10);
  w16(3, 12);
  w32(1, 14);
  w16(orientation, 18);
  return segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]));
}
const jpeg = (...parts: Buffer[]) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts]);
const app0 = segment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'));

describe('imageSize: kích thước hiển thị của ảnh', () => {
  it('PNG đọc từ IHDR', () => {
    expect(imageSize(PNG)).toEqual({ width: 1, height: 1 });
  });

  it('JPEG thường và JPEG progressive', () => {
    expect(imageSize(jpeg(app0, sof(1200, 800)))).toEqual({ width: 1200, height: 800 });
    expect(imageSize(jpeg(app0, sof(640, 480, 0xc2)))).toEqual({ width: 640, height: 480 });
  });

  it('không nhầm bảng Huffman (0xC4) với khung ảnh; bỏ qua byte đệm 0xFF', () => {
    const dht = segment(0xc4, Buffer.alloc(20, 9));
    expect(imageSize(jpeg(dht, Buffer.from([0xff, 0xff]), sof(300, 200)))).toEqual({ width: 300, height: 200 });
  });

  it('ảnh điện thoại chụp dọc (EXIF hướng 5–8) đổi chiều; hướng 1–4 giữ nguyên', () => {
    for (const le of [true, false]) {
      expect(imageSize(jpeg(exif(6, le), sof(4000, 3000)))).toEqual({ width: 3000, height: 4000 });
      expect(imageSize(jpeg(exif(8, le), sof(4000, 3000)))).toEqual({ width: 3000, height: 4000 });
      expect(imageSize(jpeg(exif(3, le), sof(4000, 3000)))).toEqual({ width: 4000, height: 3000 });
    }
  });

  it('EXIF hỏng thì vẫn lấy kích thước khung ảnh', () => {
    const broken = segment(0xe1, Buffer.from('Exif\0\0MM\0\x2a\xff\xff\xff\xff', 'latin1'));
    expect(imageSize(jpeg(broken, sof(400, 300)))).toEqual({ width: 400, height: 300 });
  });

  it('tệp cụt, hỏng hoặc không phải PNG/JPEG → null, không ném lỗi', () => {
    const whole = jpeg(exif(6, true), app0, sof(4000, 3000));
    const sizeEnd = whole.length - 4; // hết phần chiều rộng
    for (let n = 0; n < sizeEnd; n++) expect(imageSize(whole.subarray(0, n))).toBeNull();
    expect(imageSize(PNG.subarray(0, 20))).toBeNull();
    expect(imageSize(jpeg(sof(0, 0)))).toBeNull();
    expect(imageSize(jpeg(Buffer.from([0xff, 0xe0, 0, 0]), sof(10, 10)))).toBeNull();
    expect(imageSize(Buffer.from('%PDF-1.4'))).toBeNull();
  });
});
