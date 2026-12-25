-- Thông báo đẩy gắn với phiên đăng nhập đã bật nó.
ALTER TABLE "PushSubscription"
  ADD COLUMN "deviceId" TEXT,
  ADD COLUMN "endedAt" TIMESTAMP(3),
  ADD COLUMN "legacyUntil" TIMESTAMP(3);

-- Máy đã bật từ trước chưa biết thuộc phiên nào: vẫn nhận thêm 30 ngày, mở lại ứng dụng thì được gắn vào phiên.
UPDATE "PushSubscription" SET "legacyUntil" = (now() AT TIME ZONE 'UTC') + interval '30 days';
