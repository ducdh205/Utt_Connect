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
}

export const isOffsettable = (c: Clock): c is OffsettableClock => typeof (c as Partial<OffsettableClock>).setOffsetDays === 'function';

export class OffsetClock implements OffsettableClock {
  private offsetMs = 0;
  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }
  setOffsetDays(days: number): void {
    this.offsetMs = days * 86_400_000;
  }
}
