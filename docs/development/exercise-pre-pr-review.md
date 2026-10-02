# Exercise upload/submission — pre-PR review, 2026-10-02

> Cập nhật sau review: [nghiệm thu API/browser/R2 và tải 50 học sinh](exercise-live-acceptance-2026-10-02.md)
> đã bổ sung kiểm tra runtime, bốn worker trên hai tiến trình và toàn bộ 76 DOCX.
> Các giới hạn ghi bên dưới là trạng thái tại lượt review ban đầu; xem báo cáo mới
> để phân biệt phần đã kiểm thêm với giới hạn còn tồn tại.

## Phạm vi và kết luận

Rà và sửa module bài tập của Hào: nhập/thay Word, chuyển đổi, lưu/phát hành,
nộp/rút/nộp lại và chấm lại. Giữ kiến trúc Clean Architecture + CQRS hiện có;
không sửa nghiệp vụ ngoài phạm vi, không thêm thư viện hay framework kiểm thử.

Các lỗi tái hiện bên dưới đã có bản sửa và regression test. Những bài kiểm đã chạy
đạt không chứng minh phần mềm không thể còn lỗi, mọi Word đều tự chuyển được,
hoặc deployment chịu tải/multi-worker đã được nghiệm thu.

## Lỗi đã sửa

| Vấn đề | Bản sửa | Bằng chứng |
| --- | --- | --- |
| Chỉ đổi `UpdatedAt` của Assignment/Submission không tạo SQL UPDATE vì cột do trigger sinh; bỏ qua kiểm tra phiên bản cha | DbContext đánh dấu cột Status hiện tại để thực sự UPDATE, giữ nguyên original concurrency token | Hai regression bằng EF change tracker/metadata; import thật làm tăng phiên bản assignment |
| Chấm lại khi trạng thái vẫn Graded/Returned không tăng phiên bản submission | Handler chạm phiên bản submission khi sửa điểm | Hai unit test; PostgreSQL thật xác nhận chấm lại cùng trạng thái tăng phiên bản và từ chối phiên bản cũ |
| Trigger dùng thời gian cố định của transaction, nhiều lần lưu có thể trùng phiên bản | Migration riêng cho hai trigger assignments/submissions, lấy thời gian thực và bảo đảm tăng ít nhất một microsecond | Sinh SQL, áp dụng PostgreSQL thật, đọc lại phiên bản qua các bước lưu/phát hành/chấm |
| Rút bài biến cả lỗi database thông thường thành conflict | Chỉ chuyển `DbUpdateConcurrencyException` thành conflict; giữ nguyên các lỗi khác | Regression lỗi DB và xác nhận không xóa storage trước commit |
| Thay file/rút bài/xóa crop mất thông tin cần dọn nếu storage lỗi sau commit | Đưa key cũ vào `AssignmentFileDeletion` trong cùng lần SaveChanges, tái sử dụng worker dọn file hiện có | Regression storage thất bại khi thay nguồn, rút bài, bỏ crop |
| Trong lúc upload, bài bị đóng/đổi hạn/giảm số file hoặc học sinh bị ngừng ghi danh nhưng vẫn nhận bài | Đọc lại chính sách sau upload; transaction và khóa SHARE assignment/enrollment bao quanh kiểm tra cuối và lưu | Bốn regression thay chính sách/ghi danh; chạy SQL khóa và transaction thật |
| Command, validator, handler và DTO gộp trong cùng file | Tách bảy command/query theo cấu trúc feature hiện tại; đưa DTO vào thư mục DTOs | Build, unit suite và luồng worker thật vẫn hoạt động |

Không giữ khóa database trong thời gian tải file lên storage. Transaction do caller
sở hữu được giữ nguyên; khi chưa có transaction, bước nhận bài tự mở, commit hoặc
rollback transaction của nó. Không tạo repository hoặc hàng đợi thứ hai.

## Kết quả kiểm tra

| Kiểm tra | Kết quả / giới hạn |
| --- | --- |
| Backend `dotnet test backend/tests/Helix.UnitTests/Helix.UnitTests.csproj --no-restore` | 960 passed, 0 failed, 0 skipped |
| Frontend `npm run typecheck`, `npm run lint`, `npm run build` | Đạt |
| Frontend `npm run test:unit:exercises` | 11/11 đạt |
| `node scripts/exercise-review.browser.mjs` | Đạt; các màn liên quan chạy ở 320/390/768/1440 px, API giả lập |
| Ca browser bổ sung | Rút bài: cancel không gửi DELETE, conflict giữ đáp án, retry phục hồi bản nháp, sửa đáp án và nộp lại đúng payload |
| Prettier các file frontend thay đổi, `git diff --check` | Đạt |
| R2 thật | Upload/download DOCX khớp SHA-256; đọc không ký và URL hết hạn bị chặn; xóa và HEAD 404 |
| PostgreSQL + worker + handlers thật | Upload queued, khôi phục claim quá hạn, retry, start/process/stop worker, đọc nguồn R2, sinh bốn câu, duyệt và phát hành |
| PostgreSQL + submission/grading handlers thật | Lưu đáp án, từ chối writer cũ, idempotent replay, tính gợi ý 4/4, rút xóa đáp án/điểm gợi ý cũ, phục hồi draft, nộp lại, chấm và trả điểm |
| Transaction sở hữu riêng | Callback có transaction, commit thành công, rollback khi callback lỗi; kiểm bằng bảng tạm, đã xóa bảng |

Các phép thử thật dùng harness cục bộ trong `backend/artifacts/live-acceptance`
(không đưa secrets hay artifacts vào Git), gọi implementation thật, không gọi
qua HTTP/authentication của trình duyệt. Worker chỉ nhìn thấy assignment thử qua
query filter của context thử, không lấy job của nhóm. Hai context đọc/ghi xen kẽ
được kiểm trên cùng connection/transaction; đây không phải tải nhiều process.

Fixture tạo mentor, student, lớp và assignment tổng hợp trong transaction;
rollback toàn bộ và truy vấn xác nhận user thử không còn. Object R2 thử được xóa
và kiểm tra HEAD 404. Không xóa tài liệu hoặc bài nộp của người dùng khác.

## Migration và môi trường

`20261002054515_AdvanceExerciseAggregateVersions` đã áp dụng vào database cấu hình
của nhóm theo quyền người dùng đã cấp. Trước khi áp dụng xác nhận chỉ migration
này đang pending; sau đó không còn migration pending. Migration chỉ thay trigger
của assignments/submissions, không sửa trigger timestamp của module khác.

Đầu lượt kiểm tra kết nối bị lỗi DNS; lần thử lại sau đó đã thành công. Không đổi
connection string hoặc in thông tin kết nối. Công cụ EF cục bộ 8.0.8 báo cũ hơn
runtime 10.0.4 khi sinh SQL; migration được áp dụng qua EF runtime của ứng dụng.
Cảnh báo model `Class.ScheduleSlots` thiếu value comparer là phần ngoài phạm vi,
không được sửa trong lượt này.

## Các giới hạn cần giữ rõ trước khi PR/deploy

- Bộ Hope hiện tại: **33/76 DOCX tự tạo 1.177 câu; 43 DOCX cần biên tập**. 19 DOC
  cũ không tự chuyển. Không đổi kết quả này thành “tất cả Word đã đạt”. Xem
  [đối chiếu corpus](exercise-hope-corpus-progress.md).
- Browser với API thật và đăng nhập mentor/student chưa chạy lại trong vòng này.
  Browser mock và harness handler thật là hai bằng chứng riêng, không phải E2E HTTP.
- Chưa thử tải lớn, nhiều worker/process cùng tranh job, hoặc race chính sách
  bằng hai connection chạy đồng thời. Regression unit và SQL thực không thay thế
  bài kiểm deployment này.
- Cleanup sau commit đã có hàng đợi bền vững. Cleanup file mới khi database thất
  bại vẫn là best-effort; sự cố đồng thời DB + storage cần đối soát object mồ côi
  ở vận hành, không thể coi rollback DB là rollback được object storage.
- Không tự commit/push hoặc tạo PR trong lượt review này. Khi deploy code phải
  triển khai cả migration mới; các môi trường khác chưa được cập nhật tự động.
