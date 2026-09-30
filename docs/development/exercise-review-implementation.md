# Kết quả sửa và nghiệm thu module bài tập

Ngày: 2026-09-30. Branch: `feature/DE180444/interactive-exercises`. Thay đổi vẫn ở worktree, chưa commit/push/deploy trong lượt này. Không thay schema hoặc ghi vào database lớp thật.

## Bổ sung: kiểm nghiệm ghi trên PostgreSQL và R2 thật

> Cập nhật UI tiếp theo: chỉ sửa module bài tập của Hào, theo yêu cầu không đụng
> task người khác. Nhãn/hướng dẫn editor, làm bài, điểm và các liên kết bài tập đã
> chuyển sang tiếng Anh; không dịch dữ liệu đề/đáp án của giáo viên. Hai component
> AnswerQuestion/SourceCropPreview chỉ có consumer trong module bài tập. Không sửa
> ConfirmDialog dùng chung, trang admin/auth/course/dashboard, audit rules hay
> các thay đổi có sẵn của người khác.
>
> Thay 2 native confirm bằng ConfirmDialog tại call site: hủy giữ dữ liệu, GET lỗi
> đóng dialog để thấy thông báo và vẫn giữ nội dung, chỉ thay bằng bản server khi
> GET thành công. Tạm dừng autosave khi dialog tải lại của học sinh đang mở.
> Browser regression đã thử hủy/lỗi/retry cho cả giáo viên và học sinh.
>
> Tái hiện lỗi upload tràn ngang 320px, sửa padding/grid/file input trong editor;
> reset file input để có thể chọn lại cùng file sau lỗi. Browser đã kiểm tra
> upload ở 320/390/768/1440px, chặn file rỗng/PDF khi chưa cấu hình, upload 503
> và chọn lại cùng file; không có pageerror hoặc tràn ngang trong các case này.
>
> Kiểm tra sau sửa: 682/682 backend, 11/11 frontend unit tests; TypeScript,
> production build và ESLint các file sửa đạt; browser regression mở rộng đạt.
> Audit nguyên bản còn 104 findings ngoài module, **0 findings trong các trang
> bài tập và component riêng của module**. Không tuyên bố toàn repo xanh; 9 lỗi
> lint ngoài task được giữ nguyên theo phạm vi người dùng chốt.
> Browser dùng API mock; không chạy lại live storage/DB trong lượt sửa UI này.

Sau khi người dùng cho phép tạo rồi xóa dữ liệu kiểm thử, đã chạy harness cục bộ
`backend/artifacts/live-acceptance/Live.csproj` (ignored, không thuộc unit-test suite).
Dùng tài khoản/lớp/bài tập tổng hợp, không dùng tài khoản học sinh thật. Mọi bản ghi
nằm trong transaction chưa commit rồi rollback; chỉ xóa các object key do lượt test
tự upload. Không in credential, URL có chữ ký hoặc object key.

**Đã xác nhận bằng các lượt chạy thật:**

| Kiểm tra | Kết quả |
|---|---|
| Upload DOCX mẫu lên R2, tải qua signed URL, so SHA-256 | PASS, byte-for-byte khớp |
| GET không chữ ký tại S3 endpoint | Bị từ chối HTTP 400; không suy ra cấu hình public custom domain |
| Signed URL hết hạn | Bị từ chối HTTP 403 |
| Worker claim/download/parse/save | PASS, 4 câu ở trạng thái review, chưa tự duyệt |
| Hosted worker StartAsync → lưu kết quả → StopAsync | PASS trong scope transaction kiểm thử |
| Claim processing quá 15 phút, retry bằng handler thật | PASS: failed → queued → review |
| Duyệt, phát hành, GET form học sinh | PASS; DTO học sinh không có AcceptedAnswers |
| Lưu đáp án hai lần, đối chiếu version trả về với PostgreSQL | PASS |
| Hai DbContext đọc cùng version, ghi xen kẽ | PASS: writer cũ nhận DbUpdateConcurrencyException, không xóa đáp án mới |
| Client gửi version cũ tới handler | PASS: ConflictException |
| Submit và replay cùng idempotency key | PASS: cùng submission ID |
| Bốn đáp án đúng của DOCX mẫu | Điểm gợi ý 4/4 |
| Rút bài | Xóa đáp án/điểm gợi ý ở submission cũ, phục hồi 4 đáp án trong draft có thể sửa |
| Nộp lại, chấm sau deadline, trả điểm | PASS, truy vấn SQL thực tế lọc graded trả điểm 4 |
| Cleanup | Rollback; truy vấn xác nhận tài khoản test không tồn tại; DELETE từng object thử và HEAD trả 404 |

Probe read-only sau lượt cuối: queued=0, processing=0, expired processing=0;
PostgreSQL kết nối được, 2 bảng/5 index còn đủ, R2 list HTTP 200.

### Lỗi phát hiện và sửa trong kiểm nghiệm

1. Timestamp .NET có độ chính xác 100ns, PostgreSQL lưu microsecond. Đã chuẩn hóa
   timestamp do ứng dụng tạo trước SaveChanges để phiên bản trả về không khác phiên
   bản đọc lại. Có 3 unit cases và kiểm tra round-trip database thật.
2. Trigger `trg_assignments_updated_at` / `trg_submissions_updated_at` thay timestamp
   khi UPDATE nhưng EF chưa đọc lại. **Đã tái hiện FAIL** khi so version DTO sau
   publish với SELECT độc lập. Cấu hình `ValueGeneratedOnAddOrUpdate` cho hai trường
   để EF nhận giá trị trigger qua RETURNING; chạy lại assertion publish và toàn
   luồng đạt; version submission sau chấm cũng khớp SELECT độc lập. Thêm 2 model-only tests, không mở kết nối DB. Kiểm tra
   `HasPendingModelChanges()` trả false: sửa runtime readback, không cần DDL/migration.

Harness ban đầu tái sử dụng entity tracked qua nhiều thao tác, trong khi API dùng
DbContext theo request; đã thêm reload tại ranh giới phù hợp. Không coi mọi lỗi
harness là lỗi sản phẩm. Lỗi unsigned GET ban đầu là kỳ vọng quá chặt HTTP 403,
trong thực tế R2 trả 400 cho request thiếu auth; đã ghi đúng trạng thái thực tế,
không gọi đó là lộ file. Một lượt kết nối đầu gặp DNS, chạy lại kết nối được.
Lượt thử lifecycle đầu dừng worker khi entity trong RAM vừa thành review nhưng
SaveChanges chưa xong. Đã sửa harness chờ SaveChanges hoàn tất trước StopAsync;
không sửa worker để che lỗi đồng bộ của harness.

Regression: **682 backend unit tests**, **11 frontend unit tests**, TypeScript và
browser script `test:review:exercises` đạt. Browser dùng API mock, tách biệt với
kiểm nghiệm handler/worker/database/R2 thật nêu trên. Lint chạy lại vẫn **9 errors**;
quality audit vẫn fail (chi tiết ở phần dưới), không tắt rule.

### Giới hạn còn lại, không được suy diễn thành PASS

- Tranh chấp ghi đã kiểm chứng bằng hai change tracker và thứ tự xen kẽ trên cùng
  transaction PostgreSQL; **chưa phải stress test nhiều connection/replica đồng thời**.
- Khóa bảng queue có timeout 3 giây và chỉ chạy khi không có queued/processing job;
  worker chỉ nhìn thấy dữ liệu thử trong transaction. Không kiểm chứng cạnh tranh
  giữa nhiều worker production hay kill/restart máy chủ giữa lúc upload.
- Không chạy browser → HTTP/JWT → database như một E2E duy nhất; không kiểm chứng
  reverse proxy, deployment health hoặc cấu hình public R2 domain.
- Lượt thật này dùng DOCX mẫu, không chứng minh mọi PDF/OCR hoặc mọi Word đầu vào
  đều chuyển đúng. Cấu hình OCR trong harness này không bật; không xác nhận OCR
  đang được cấu hình trên server triển khai.
- Không benchmark truy vấn trên tập dữ liệu lớn. Lint/audit toàn repo vẫn chưa đạt.

Các mục read-only và kết quả cũ bên dưới là lịch sử trước lượt thử ghi này.

## Kiểm tra bổ sung sau bàn giao ban đầu

### Kiểm tra hạ tầng thật theo yêu cầu tiếp theo

Đã chạy probe cục bộ `backend/artifacts/infra-review` trên cấu hình `backend/.env`. Không log credential/hostname/object key/signed URL. **Không khởi động API/worker, không upload/delete object, không tạo bài tập hay thay đổi schema.**

| Kiểm tra | Kết quả thực tế | Giới hạn |
|---|---|---|
| PostgreSQL kết nối và query trong transaction READ ONLY rồi rollback | PASS | Không thử insert/update/concurrency |
| Migration `20260929104857_AddAssignmentExercises` | Có | Không khẳng định mọi migration khác đều khớp |
| Hai bảng assignment_exercises / exercise_response_drafts | 2/2 có | Chỉ xác nhận tồn tại |
| Năm index exercise draft/exercise assignment/submission attempt/idempotency/current grade | 5/5 có | Chưa thử tranh chấp ghi thực tế |
| Queue snapshot | queued=0, processing=0, expired processing=0 | Không chứng minh worker đang chạy; chỉ ảnh chụp thời điểm probe |
| R2 ListObjectsV2 giới hạn 1 object | HTTP 200, có object | Xác nhận network/credential/quyền list, chưa chứng minh PUT/GET signed URL/DELETE |
| Local API/Vite listeners 5250/5173 | Không thấy listener lúc kiểm tra | Không suy ra trạng thái deployment ở máy khác |
| Worker registration | Có AddHostedService<ExerciseImportWorker> | Review code, chưa chạy lifecycle thật |
| Lint toàn repo | FAIL: 9 errors | Các file như phần giới hạn bên dưới |
| Quality audit | FAIL: 281 vietnamese-copy, 2 browser-native-dialog | Không có rule khác được báo trong lần chạy này; không tắt rule để giả đạt |

Hai native confirm còn ở thao tác tải lại bản nháp của mentor/student. Tiếng Việt là vấn đề chính sách ngôn ngữ của audit, không tự đổi toàn bộ giao diện sang Anh. Chưa sửa lỗi ngoài phạm vi trong lượt **kiểm nghiệm** này.

Ở thời điểm probe read-only chưa có quyền tạo dữ liệu. Người dùng sau đó đã cho phép; kết quả thử ghi được bổ sung ở đầu tài liệu. Không phát hành/nộp/chấm bài giả trong lớp thật của nhóm.

- Backend hiện **677/677 unit tests passed**, thêm 2 regression phân biệt lỗi DB/chạy đồng thời khi chấm điểm và 4 case giới hạn 20.000/20.001 ký tự của ShortAnswer/Essay. Không kiểm tra DB thật.
- Browser regression giáo viên ở 320px: sửa prompt hủy Reviewed; PUT lỗi 503 giữ nội dung; retry thành công tải version mới; chọn khóa B, đánh dấu reviewed rồi duyệt gửi đúng version/khóa. Đây là kiểm tra UI và payload trên API mock; quyền duyệt/validation backend vẫn được kiểm tra bằng unit tests riêng.
- Toàn bộ script `test:review:exercises` chạy lại đạt, gồm các ca phân trang, deadline, chấm bài, xem điểm và phục hồi sau nộp đã ghi bên dưới.
- Sửa nhỏ: nhóm loại câu/điểm/nguồn xếp một cột dưới breakpoint sm; ô giải thích đáp án giới hạn 10.000 ký tự khớp backend. Không thay nghiệp vụ.
- ESLint script và editor đã sửa đạt; TypeScript chạy lại đạt. Không suy ra lint toàn repo hoặc nghiệm thu production đạt.

## Phần đã sửa

| Nhóm | Thay đổi |
|---|---|
| Danh sách học sinh | Backend tìm theo tên bài/lớp/kỹ năng, lọc theo **lần nộp mới nhất của chính học sinh**, phân trang server; số đếm toàn tập theo tìm kiếm, không chỉ đếm trang hiện tại. Bài 101+ truy cập được. |
| Chấm điểm | Bộ chọn bài có tìm kiếm/phân trang; giữ bài đang chọn khi đổi trang lựa chọn. Có đường dẫn mở đề read-only trong tab mới để đối chiếu ngữ liệu/ảnh/khóa. |
| Xem điểm | Trang phản hồi truy vấn assignmentId trực tiếp; danh sách điểm dùng phân trang server và lỗi thật. Bỏ KPI trung bình/điểm danh tính từ 100 bản ghi đầu, không tạo số liệu thay thế chưa được xác nhận. |
| Deadline | Chuyển UTC sang giờ địa phương cho datetime-local. Nếu không đổi trường giờ, giữ nguyên timestamp gốc, kể cả giây/millisecond; sửa tiêu đề không đổi hạn nộp. |
| Bản nháp giáo viên/học sinh | Router hỗ trợ blocker; dialog chung xác nhận rời trang, có lựa chọn ở lại. Browser refresh/close vẫn dùng beforeunload. Không cho rời trong lúc mutation đang bận qua dialog. |
| Xung đột bản nháp học sinh | Tải lại cần xác nhận nếu đang có thay đổi; chỉ thay đáp án và version sau GET thành công. Không tự đổi version rồi ghi đè bài ở cửa sổ khác. Chặn reload khi save/submit đang chạy. |
| Submit thành công / GET lỗi | Khóa form ngay sau POST thành công; báo rõ đã nhận bài nhưng chưa tải trạng thái; tải lại không tạo lần nộp mới. |
| Mobile | Sửa grid danh sách không kéo giãn document; vùng bảng vẫn cuộn ngang. Đặt tiến độ/actions trước câu hỏi trên mobile, giới hạn chiều cao navigator và thêm liên kết cố định quay lại lưu/nộp. Header dưới 400px giảm padding/gap để không tràn 320px. |
| Trình bày | Dialog nộp/rút có nhãn Việt; trạng thái bài nộp không còn enum thô. Nội dung dài trong câu/context/options wrap; source Word hiển thị marker đáp án dễ hiểu ở preview, raw text giữ trong mục chẩn đoán. Sticky panel tránh header. |
| Giới hạn trả lời | ShortAnswer UI cho tối đa 20.000 ký tự như API đang chấp nhận; không siết validation server làm mất khả năng đọc/sửa dữ liệu đã lưu. Khóa đáp án vẫn có giới hạn riêng 2.000. |
| Backend | Danh sách bài nộp thêm ID vào ordering; grade history thêm ID khi thời gian bằng nhau. Chỉ map unique violations của các constraint bài nộp/điểm đã biết thành 409 tại Infrastructure. Lỗi DB khác không bị giả thành conflict; cleanup file vẫn chạy. |

Không đổi quy tắc: deadline đóng đúng thời điểm server; essay chấm tay; điểm gợi ý không tự công bố; sửa điểm bài đã Returned giữ hành vi hiện có. Không bổ sung bảng/ảnh/công thức Word ngoài phạm vi parser.

## Bằng chứng kiểm tra

- Backend: **671 unit tests passed** (665 trước sửa; bổ sung 6 case cho search/paging/filter/validation). Mock DB/services, không integration test.
- Frontend: **11 pure-function unit tests passed**, gồm UTC/local deadline round-trip ở UTC và Việt Nam.
- TypeScript và production build: passed.
- ESLint các file frontend module đã sửa, AppShell và script mới: passed; TypeScript kiểm tra lại sau sửa header cũng đạt.
- `npm run test:review:exercises`: browser + API mock, synthetic fixtures, script được lưu trong repo. Có ca phân trang/search đến bài 121, deep link điểm bài 121, selector chấm bài giữ lựa chọn, deadline giữ giây/millisecond, hủy nộp không POST, POST thành công/GET lỗi khóa form và phục hồi không nộp lại.
- Harness cục bộ editor: GET lỗi và version mới không xóa dirty state; explicit reload thay bản nháp; dialog rời trang có thể hủy để giữ nội dung hoặc đồng ý rời.
- Harness cục bộ student conflict: PUT lần đầu version cũ bị 409, sau xác nhận GET mới thì PUT gửi version mới và đúng đáp án server.
- Harness cục bộ withdrawal: desktop1440/mobile390, xác nhận mới gửi DELETE một lần, phục hồi đáp án B có thể sửa.
- Browser danh sách và Word editor/student tại **320/390/768/1440px**: không tràn ngang document, không pageerror ở các scenario đã chạy. Đã xem screenshot mobile; chuyển shortcut lưu/nộp từ nút nổi phía dưới sang thanh sticky dưới header để không che lựa chọn trả lời.
- Chạy lại **9 Word nguồn**: 5 chuyển được, 3 bị chặn do lỗi nguồn, 1 do định dạng chưa hỗ trợ. Kiểm tra độc lập khớp **200 câu / 800 lựa chọn / 30 ngữ liệu**, có chuẩn hóa whitespace/nhãn/trang trí; **80/80 khóa cyan** của 2 bản GV khớp. Không phải chứng minh mọi Word/PDF chuyển chính xác tuyệt đối.

Một số lỗi test trong quá trình sửa là lỗi harness/fixture và đã sửa rõ nguyên nhân: locator trang 7 phải dùng aria-label `Go to page 7`; fixture submission mới thiếu navigation Assignment/Student; validator C# cần ghi rõ kiểu query tránh overload ambiguous. Các assertion nội dung/phiên bản vẫn giữ nguyên mục tiêu nghiệp vụ.

## Chưa đủ để ký nghiệm thu toàn hệ thống

1. Lint toàn repo còn **9 lỗi** ở ClassesPage, MyCoursesPage, SessionsPage, StudentDashboardPage, NotificationCenterPage; không thuộc các file module đang sửa. Không sửa ngoài phạm vi hoặc tắt rule để làm xanh.
2. `test:quality` còn fail do rule cấm chữ Việt/browser-native dialog, gồm các phần cũ và giao diện bài tập Việt. `test:routes` dừng tại `/admin/users/import` do chữ Việt. Chưa thay chính sách ngôn ngữ toàn ứng dụng, chưa tuyên bố route audit passed. Dialog explicit reload hiện còn native confirm; dialog điều hướng đã dùng component chung.
3. Đã kiểm chứng claim/retry, R2 URL hết hạn/cleanup và ghi xen kẽ trên DB thật như phần bổ sung. Chưa kiểm chứng nhiều replica/connection chạy đồng thời hoặc kill/restart server trong vận hành.
4. Bộ browser hiện là regression các lỗi đã xác nhận, không bao phủ toàn bộ checklist nút, keyboard/focus, 200 câu, 200% zoom, mọi dạng PDF, mọi trạng thái quyền. Không đánh dấu các case chưa chạy thành PASS.
5. Query lọc graded/assignmentId đã chạy trên PostgreSQL thật với dữ liệu thử; chưa benchmark phân trang trên dataset lớn. Không có migration mới.
6. Form chuẩn giáo viên và những định dạng bị từ chối vẫn phải được thông báo khi nghiệm thu. Không tự sửa khóa/ngữ liệu sai trong tài liệu nguồn.

Kết luận: đã triển khai sửa các lỗi xác nhận trong đợt review và có regression cục bộ. **Chưa ký đạt 100% / chưa xác nhận production-ready** khi các mục còn lại chưa kiểm chứng.
