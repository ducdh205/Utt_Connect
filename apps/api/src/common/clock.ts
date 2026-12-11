export interface Clock {
  now(): Date;
}

export const CLOCK = Symbol('CLOCK');

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Đồng hồ cho phép tua giờ (chỉ dùng khi DEMO_MODE): giờ = giờ hệ thống + offsetDays ngày. */
export interface OffsettableClock extends Clock {
  setOffsetDays(days: number): void;
  getOffsetDays(): number;
}

export const isOffsettable = (c: Clock): c is OffsettableClock =>
  typeof (c as Partial<OffsettableClock>).setOffsetDays === 'function' && typeof (c as Partial<OffsettableClock>).getOffsetDays === 'function';

export class OffsetClock implements OffsettableClock {
  private offsetDays = 0;
  now(): Date {
    return new Date(Date.now() + this.offsetDays * 86_400_000);
  }
  setOffsetDays(days: number): void {
    this.offsetDays = days;
  }
  getOffsetDays(): number {
    return this.offsetDays;
  }
}
