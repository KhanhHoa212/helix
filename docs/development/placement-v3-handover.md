# Bàn giao: phép đo placement v3

> Cập nhật 2026-11-18. Kế hoạch đầy đủ và số liệu: `placement-measurement-plan.md`. Tài liệu này chỉ nói **cái gì đã đổi, áp dụng thế nào,
> quay lui thế nào và cần kiểm gì**. Mọi thay đổi đã commit trên nhánh `feature/de180869/adaptive-placement-test`; chưa mở PR.

## 1. Vì sao có v3

Bài test v2 ra B1 dù học sinh làm đúng gần hết. Nguyên nhân là cơ chế "bậc thang": mức tổng là mức thấp nhất của ba kỹ năng, và một
câu sai ở đầu bài kéo mọi kỹ năng xuống rồi không còn đường lên đủ nhanh. v3 thay bằng ước lượng xác suất: sau mỗi câu, mỗi kỹ năng có
một phân bố về mức, câu tiếp theo là câu cho nhiều thông tin nhất, và bài dừng khi cả ba kỹ năng đã đủ chắc.

## 2. Cái gì đã đổi

| Phần | Thay đổi |
|---|---|
| Thuật toán | Chuỗi `adaptive-placement-rule-v3`. Mức kỹ năng là trung bình của phân bố làm tròn; mức tổng là trung bình ba kỹ năng làm tròn; chênh từ 2 bậc thì kết quả ghi chú "mức tổng chỉ là trung bình" |
| Tham số | `PlacementEstimatorSettings` nằm trong policy snapshot của mỗi bài (`routing.estimator`), nên đổi tham số không cần mã mới và không ảnh hưởng bài đang làm |
| Ngân sách | Tối thiểu 24 câu, mỗi kỹ năng tối thiểu 8, tối đa 40; dừng sớm khi độ lệch chuẩn mỗi kỹ năng ≤ 0,55 |
| Hao câu | Lượt xem câu (`StudentContentExposures`) ghi khi **nộp** câu, không phải khi hiện câu, nên huỷ giữa chừng không làm hao câu chưa trả lời |
| Mức hiện tại | `CurrentLevelRule`: lên ngay, xuống chỉ sau hai kết quả thấp liên tiếp (xuống mức cao hơn trong hai). Dùng chung cho `availability`, tổng quan Coordinator, ngữ cảnh AI và từng kỹ năng trong sổ bằng chứng |
| Sổ bằng chứng | Kỹ năng có độ lệch chuẩn ≤ 0,8 ghi `Final` kèm mức; kỹ năng kém chắc ghi `Provisional`, không đặt mức, cờ cần đo lại |
| Cơ sở dữ liệu | Migration `20261118153748_AllowPlacementAlgorithmV3` thay hàm `guard_placement_item_presentation` để nhận v2 **và** v3. Không đổi bảng |
| Giao diện | Trang kết quả (mức ước lượng, độ chắc chắn từng kỹ năng, kỹ năng lệch nhau), thẻ học sinh và tổng quan Coordinator (đang giữ mức), cài đặt Coordinator (tên thuật toán và các tham số ước lượng ở dạng chỉ đọc); i18n en/vi |

Bài v1 và v2 cũ vẫn đọc và hiển thị như trước (`AdaptivePlacementPolicy.KindOf`).

## 3. Áp dụng (migration đã áp lên DB dùng chung ngày 2026-11-19; còn lại các bước 3 và 4)

1. **Đã làm:** sao lưu, diễn tập trên bản khôi phục, rồi áp một transaction có kiểm tra gồm `AddStudentLearningEvidence`, `AddNotificationUserCreatedIndex`, `AddMentorAndScheduleNotificationTypes` và `AllowPlacementAlgorithmV3` (`AddCancelledAttemptStatus` đã có từ trước). Chi tiết ở mục 11.6 của `placement-measurement-plan.md`.
2. Bài đang làm dở tiếp tục dưới v2. **Chưa có gì đổi với học sinh** cho đến khi Coordinator công bố lại policy.
3. Coordinator công bố lại policy (cùng tham số, không cần chọn thuật toán): hệ thống tự chọn v3 khi DB đã nhận được, tạo phiên bản mới và bài đánh giá mới. Từ đó bài **mới** chạy v3.
4. Đặt lại `AdaptivePlacementPolicy.RetakeCooldownDays` từ 0 về 5 trước khi cho học sinh thật dùng.

Nay DB đã nhận v3 nên công bố không chỉ định thuật toán sẽ ra v3 (trước migration thì bị từ chối bằng `ADAPTIVE_V3_SCHEMA_REQUIRED`).

## 4. Quay lui

Công bố lại policy với `algorithm = "adaptive-placement-rule-v2"` (API `POST /api/QuestionCatalog/Placement/delivery/publish`, trường `algorithm`).
Bài đang làm dở dưới v3 vẫn hoàn tất dưới v3; kết quả v3 đã lưu vẫn đọc được. Migration không có `Down` (cố ý ném `NotSupportedException`
vì có thể đã có bài v3): nếu cần, viết migration sửa tiến.

## 5. Cần kiểm trước khi cho học sinh thật dùng

- Chạy lại đúng bài test thật bằng trình duyệt trên môi trường thử: trả lời đúng hết, kỳ vọng C2 hoặc C1, không quá 40 câu.
- Xem 5 đến 10 bài thật đầu tiên bằng truy vấn **chỉ đọc**: tỷ lệ đúng theo mức câu có khớp giả định (khoảng 80% ở mức mình, 95% một bậc dưới, 45% một bậc trên) không. Nếu lệch, chỉnh `PlacementEstimatorSettings` trong policy (WP7), không sửa mã.
- Ngân hàng câu hỏi: v3 dùng cả câu mức cao, nên mức C1 và C2 mỏng làm hai đầu thang kém chính xác (xem mục 9 của kế hoạch). Việc bổ sung câu hỏi là của người soạn ngân hàng.
- `placement-simulation/` (Python) và `PlacementCalibrationTests` (C#) là hai nơi để thử tham số mới trước khi công bố.

## 6. Kiểm tra đã chạy

Xem mục 11 của `placement-measurement-plan.md`. Lệnh chạy lại:

```text
dotnet test backend/tests/Helix.UnitTests --configuration Rehearsal
dotnet run --project backend/tools/Helix.CatalogAcceptance --configuration Rehearsal -- --native   # cần cụm PostgreSQL 17 tạm ở 127.0.0.1:55439
cd frontend && npm run typecheck && npm run lint && npm run build && npm run test:quality
node scripts/adaptive-placement.browser.mjs && node scripts/placement-results.browser.mjs
```
