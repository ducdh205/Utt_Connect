import { useSyncExternalStore } from 'react';

/** Lựa chọn từ lúc mở trang. Trình duyệt chặn lưu trữ thì đây là chỗ giữ duy nhất, vẫn đổi được cho lần này. */
const chosen = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function read(key: string) {
  try {
    return chosen.get(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Lựa chọn của riêng máy này, lưu ở trình duyệt; mọi nơi đang hiện nó đổi cùng lúc. Mặc định là giá trị đầu của `values`. */
export function useDeviceChoice<T extends string>(key: string, values: readonly T[]): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => values.find((v) => v === read(key)) ?? values[0],
    () => values[0],
  );
  return [
    value,
    (next) => {
      chosen.set(key, next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // đã giữ trong `chosen`
      }
      listeners.forEach((l) => l());
    },
  ];
}
