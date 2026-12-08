/** Cổng ghi nhật ký thao tác. Việc 8 thay bản mặc định (không làm gì) bằng bản ghi vào AuditLog. */
export const AUDIT = Symbol('AUDIT');

export interface AuditPort {
  audit(actorId: string, action: string, targetType: string, targetId: string, meta?: Record<string, unknown>): Promise<void>;
}

export class NoopAudit implements AuditPort {
  async audit(): Promise<void> {}
}
