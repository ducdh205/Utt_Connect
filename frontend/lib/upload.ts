import type { AttachmentDto } from '@utt/shared';
import { useState } from 'react';
import { apiUpload } from './api';

/** Tải lần lượt các tệp đính kèm. `percent` tính trên cả lượt, null khi không tải. */
export function useUpload() {
  const [percent, setPercent] = useState<number | null>(null);
  async function upload(files: File[]): Promise<AttachmentDto[]> {
    setPercent(0);
    try {
      const done: AttachmentDto[] = [];
      for (const file of files) {
        const body = new FormData();
        body.append('file', file);
        const before = done.length;
        done.push(
          await apiUpload<AttachmentDto>('/uploads', body, (p) =>
            setPercent(Math.floor((before * 100 + p) / files.length)),
          ),
        );
      }
      return done;
    } finally {
      setPercent(null);
    }
  }
  return { percent, upload };
}
