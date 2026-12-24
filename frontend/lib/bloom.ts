/** Nửa đường kính (px) của chấm mà nút co lại, trước khi chấm loang ra. */
const DOT = 27;

/**
 * Đăng nhập xong: nút co thành chấm cam rồi loang kín màn hình, cả thảy 700ms. Lớp loang gắn vào <body> nên sống qua
 * lần đổi trang và không chặn thao tác bấm. Trả về hàm gỡ: đợi loang xong rồi mờ dần, để lộ trang mới bên dưới.
 */
export function bloom(button: HTMLElement): () => void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => undefined;
  const { left, top, width, height } = button.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];

  const layer = document.createElement('div');
  layer.className = 'bloom';
  layer.dataset.testid = 'bloom';
  // Chữ chỉ hiện khi trang sau tới chậm (xem .bloom trong globals.css).
  layer.innerHTML = '<i></i><i></i><p>Đang vào…</p>';
  const [pill, dot] = layer.children as unknown as HTMLElement[];
  Object.assign(pill.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  Object.assign(dot.style, { left: `${x - DOT}px`, top: `${y - DOT}px`, width: `${2 * DOT}px`, height: `${2 * DOT}px` });
  document.body.append(layer);
  // Nút thật ẩn đi, để thấy chính nó co lại.
  button.style.opacity = '0';

  const inset = `${Math.max(0, height / 2 - DOT)}px ${Math.max(0, width / 2 - DOT)}px`;
  pill.animate([{ clipPath: 'inset(0 round 12px)' }, { clipPath: `inset(${inset} round ${DOT}px)` }], {
    duration: 240,
    easing: 'cubic-bezier(.5, 0, .2, 1)',
    fill: 'forwards',
  });
  // Tính theo cạnh dài nhất cho cả hai chiều, để xoay máy lúc đang phủ vẫn kín.
  const side = Math.max(innerWidth, innerHeight);
  const reach = Math.hypot(Math.max(x, side - x), Math.max(y, side - y)) / DOT + 0.4;
  const flood = dot.animate([{ transform: 'none' }, { transform: `scale(${reach})` }], {
    delay: 240,
    duration: 460,
    easing: 'cubic-bezier(.6, 0, .35, 1)',
    fill: 'forwards',
  });
  return () =>
    void flood.finished.then(async () => {
      await layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out', fill: 'forwards' }).finished;
      layer.remove();
    });
}
