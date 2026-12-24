import type { AttachmentDto } from '@utt/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiUpload, errorMessage } from './api';

const IMAGE_TYPES = ['image/png', 'image/jpeg'];

/** Lọc lấy ảnh dùng được trong các tệp vừa chọn. Quá `room` ảnh thì không lấy ảnh nào và báo `full`. */
export function pickImages(files: File[], room: number, full: string): { images: File[]; error: string | null } {
  const images = files.filter((f) => IMAGE_TYPES.includes(f.type));
  if (images.length > room) return { images: [], error: full };
  return { images, error: images.length < files.length ? 'Chỉ nhận ảnh PNG hoặc JPEG.' : null };
}

/**
 * Tải tệp lên, mỗi lúc một lượt. `percent` tính trên cả lượt, null khi không tải. Rời trang thì lượt đang chạy bị hủy.
 * Bị hủy thì `send` trả undefined, `upload` dừng; cả hai không ném lỗi.
 */
export function useUpload() {
  const [percent, setPercent] = useState<number | null>(null);
  const running = useRef<AbortController>(null);
  const cancel = useCallback(() => running.current?.abort(), []);
  useEffect(() => cancel, [cancel]);

  async function track<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> {
    const { signal } = (running.current = new AbortController());
    setPercent(0);
    try {
      return await work(signal);
    } catch (e) {
      if (!signal.aborted) throw e;
    } finally {
      setPercent(null);
    }
  }

  const send = <T>(path: string, body: FormData) => track((signal) => apiUpload<T>(path, body, setPercent, signal));

  /** Tải lần lượt các tệp đính kèm, xong tệp nào gọi `onFile` tệp đó: tệp sau hỏng thì các tệp trước vẫn giữ được. */
  const upload = (files: File[], onFile: (a: AttachmentDto) => void) =>
    track(async (signal) => {
      for (const [i, file] of files.entries()) {
        const body = new FormData();
        body.append('file', file);
        const progress = (p: number) => setPercent(Math.floor((i * 100 + p) / files.length));
        try {
          onFile(await apiUpload<AttachmentDto>('/uploads', body, progress, signal));
        } catch (e) {
          if (files.length === 1) throw e;
          const rest = files.length - i - 1;
          const what = `Chưa tải được ${file.name}${rest ? ` và ${rest} tệp sau đó` : ''}.`;
          throw new ApiError(0, 'UPLOAD', `${what} ${errorMessage(e, '')}`.trim());
        }
      }
    });

  return { percent, send, upload, cancel };
}
