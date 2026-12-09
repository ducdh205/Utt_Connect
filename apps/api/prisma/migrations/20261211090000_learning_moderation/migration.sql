-- Kiểm duyệt hỏi đáp và kinh nghiệm môn: ẩn mềm câu hỏi, câu trả lời, bài kinh nghiệm.
ALTER TABLE "Question" ADD COLUMN "hiddenAt" TIMESTAMP(3);
ALTER TABLE "Answer" ADD COLUMN "hiddenAt" TIMESTAMP(3);
ALTER TABLE "CourseReview" ADD COLUMN "hiddenAt" TIMESTAMP(3);

-- Báo cáo được cả bài kinh nghiệm môn học.
ALTER TYPE "ReportTargetType" ADD VALUE 'COURSE_REVIEW';
