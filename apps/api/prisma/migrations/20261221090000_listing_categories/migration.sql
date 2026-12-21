-- Loại hàng chỉ còn danh sách cố định (LISTING_CATEGORIES); đưa tin cũ về đúng danh sách để bộ lọc tìm thấy.
UPDATE "Listing" SET "category" = 'Dụng cụ học tập' WHERE "category" = 'Đồ dùng học tập';
UPDATE "Listing" SET "category" = 'Khác'
WHERE "category" NOT IN ('Giáo trình', 'Đồ điện tử', 'Dụng cụ học tập', 'Quần áo', 'Khác');
