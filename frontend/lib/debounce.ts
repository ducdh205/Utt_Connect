import { useEffect, useState } from 'react';

/** Giá trị chỉ đổi khi người dùng ngừng gõ một lúc, để không tìm lại sau từng phím. */
export function useDebounced(value: string, ms = 250): string {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
