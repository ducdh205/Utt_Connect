-- Kích thước ảnh để giao diện chừa sẵn chỗ; tệp khác hoặc ảnh tải lên trước đây thì để trống.
ALTER TABLE "Attachment" ADD COLUMN "width" INTEGER,
ADD COLUMN "height" INTEGER;
