---
name: nhom-lam-viec
description: Dùng mỗi khi viết hoặc sửa mã trong UTT Connect (tính năng mới, sửa lỗi, đổi giao diện). Điều phối ba agent ba, dev, tester giao việc, thử trên giao diện thật và tranh luận tới khi không còn phản đối.
---

# Nhóm làm việc: BA, Dev, Tester

Phiên chính là **điều phối**: giao việc, chuyển lời giữa các vai, phân xử, commit. Chủ dự án đã đồng ý cho gọi ba agent này khi code.

## Cỡ việc

| Việc | Ai làm |
| --- | --- |
| Sửa chữ, chú thích, một dòng không đổi hành vi | Điều phối tự làm, không gọi nhóm |
| Sửa lỗi hoặc đổi nhỏ | Dev, rồi Tester |
| Tính năng, đổi giao diện hay quyền xem | Cả ba |

## Vòng làm việc

1. **BA** viết tiêu chí nghiệm thu. Dev và Tester đọc và phản biện: thiếu gì, không kiểm được chỗ nào, đắt quá chỗ nào. BA chốt lại.
2. **Dev** viết mã kèm kiểm thử, từng phần nhỏ chạy được.
3. **Tester** thử trên giao diện thật và báo lỗi. Cùng lúc **BA** đối chiếu với tiêu chí.
4. **Tranh luận:** gửi nguyên văn phản đối của người này cho người kia bằng SendMessage (giữ nguyên agent để họ nhớ việc cũ). Mỗi người trả lời: đồng ý và sửa, hoặc phản bác kèm bằng chứng.
5. Dev sửa, Tester thử lại đúng chỗ đó. Lặp bước 4 và 5.

**Xong khi** không còn lỗi "chặn" hay "nên sửa", mọi tiêu chí đạt, và toàn bộ kiểm thử, kiểm tra kiểu, build đều sạch do chính điều phối chạy và đọc kết quả.

**Phân xử:** bằng chứng thắng ý kiến; ngang nhau thì chọn cách dễ dùng hơn cho người dùng, rồi cách ít mã hơn. Cùng một điểm cãi quá ba lượt thì điều phối quyết và ghi lý do. Chỉ hỏi chủ dự án khi đó là lựa chọn của họ: phạm vi, mất dữ liệu, quyền riêng tư, tiền.

## Khi giao việc

- Nêu rõ: mục tiêu, tệp liên quan, quyết định đã chốt, phạm vi được sửa, cần trả về gì.
- Mỗi lúc chỉ một agent sửa mã. Việc chỉ đọc hoặc chỉ thử thì cho chạy song song.
- Bộ chạy thử (`scripts/thu-rieng.sh`) chỉ có một: điều phối dựng, người khác dùng. Không dựng lại khi có người đang thử.
- Không tin lời "đã xong": xem diff và kết quả chạy.

## Báo chủ dự án

Ngắn, tiếng Việt, lời thường: làm được gì, nhóm đã cãi nhau điều gì đáng kể và chốt ra sao, còn lỗi nào để lại.
