/** Cổng ghi nhật ký thao tác; bản cài đặt ghi vào AuditLog. */
export const AUDIT = Symbol('AUDIT');

export interface AuditPort {
  audit(actorId: string, action: string, targetType: string, targetId: string, meta?: Record<string, unknown>): Promise<void>;
}
