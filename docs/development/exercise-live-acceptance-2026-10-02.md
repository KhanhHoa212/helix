# Exercise live acceptance — 2026-10-02

## Kết luận và phạm vi

Đã kiểm bằng PostgreSQL/R2 thật, API thật và Chrome: tạo bài, upload Word, chuyển đổi,
phát hành, làm/lưu/nộp/rút/nộp lại. Tải đột biến 50 học sinh hoàn thành các pha bên dưới.
Hai tiến trình độc lập với tổng bốn worker xử lý 12 file không trùng. Đây là bằng chứng
cho bộ mẫu và cấu hình đã chạy, không phải cam kết mọi file Word hoặc mọi deployment
đều không lỗi. Báo cáo này cập nhật phần runtime còn chưa kiểm trong
[review trước PR](exercise-pre-pr-review.md).

Host nghiệm thu dùng controller, DI, xác thực JWT, validation, handler, database và
storage thật; chỉ giới hạn hàng đợi vào lớp thử. Các hosted service ngoài bài tập
(mail/outbox/cleanup nền) bị tắt để không tác động dữ liệu nhóm. Không phải kiểm thử
toàn bộ production startup, reverse proxy hay hạ tầng deploy. Harness vận hành nằm
trong `artifacts/` bị Git bỏ qua, không đưa DB thật vào suite unit test.

## Lỗi thực tế và bản sửa

- Trước giới hạn pool, request trả 500 với `EMAXCONNSESSION`: session pool trên máy
  chủ chỉ có 15 kết nối. Sau khi giới hạn pool của host ở 8, các lượt kiểm dưới đây
  không còn lỗi đó. Theo đồng ý của người dùng, local `backend/.env` đã thêm
  `Maximum Pool Size=8`; không đổi database/tài khoản, không commit secrets.
- Có lỗi DNS kết nối DB gián đoạn trong các lượt thử ban đầu. Các lượt cuối chạy
  thành công; chưa chứng minh sự cố DNS đã được xử lý ở hạ tầng.
- Tiêu đề bài dài chồng nút Save/Submit trên mobile: tách hàng action trong trang
  học sinh, cho tiêu đề xuống dòng cả chuỗi không có khoảng trắng. Regression browser
  và trang nối API thật đạt ở 320/390/768/1440 px. Không sửa PageHeader dùng chung.

Npgsql mặc định cho phép tối đa 100 kết nối mỗi pool. Pool phía ứng dụng phải phù hợp
ngân sách kết nối phía server; tham khảo [Npgsql connection parameters](https://www.npgsql.org/doc/connection-string-parameters)
và [Supabase pooling limits](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits).
Không đặt 8 cho từng replica một cách máy móc: lượt hai tiến trình dùng **4 + 4**,
cần chừa kết nối cho các dịch vụ khác. Deploy phải cấu hình riêng; push code không
tự cập nhật environment production.

## Bằng chứng thao tác và tải

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Mentor trên Chrome | Đăng nhập, tạo bài, upload DOCX, worker hoàn thành, xem 4 câu, lưu, phát hành đạt |
| Student trên Chrome | Làm 4 câu, lưu, reload giữ đáp án, mobile, nộp, rút, sửa câu đầu, nộp lại đạt |
| Phân quyền | Student gọi review giáo viên nhận 403; DTO làm bài không chứa acceptedAnswers |
| Nộp trùng đồng thời | 12 request: 1 thành công, 11 conflict; chỉ một submission được nhận; replay cùng key trả cùng ID |
| 6 học sinh đồng thời | 18 lần lưu nháp và 6 lần nộp thành công |
| 8 client đọc | 160 request, p95 489 ms, max 929 ms |
| 4 worker / 1 tiến trình | 12 file, 228 lần đọc trạng thái, 25.624 giây, không lỗi; mỗi nguồn được extract một lần |
| 4 worker / 2 tiến trình | 12 file, 156 lần đọc trạng thái, 22.917 giây; tiến trình A nhận 7, B nhận 5, không trùng, không lỗi |

### Mục tiêu 30–50 học sinh

50 tài khoản học sinh khác nhau có enrollment thật, 50 request đồng thời ở mỗi pha.
Token của lượt tải được cấp bằng TokenService thật, không phải benchmark 50 lần login
hoặc 50 cửa sổ browser. Một phần tải chạy cùng lúc với import corpus.

| Pha | Thành công / request | p95 | Chậm nhất |
| --- | --- | --- | --- |
| Đọc bài | 250 / 250 | 3.109 s | 3.140 s |
| Lưu đáp án | 150 / 150 | 3.616 s | 3.754 s |
| Nộp cùng lúc | 50 / 50 | 7.957 s | 8.311 s |
| Đọc lại kết quả | 50 / 50 | 2.788 s | 2.843 s |

Đối chiếu DB sau tải: 50 submission riêng biệt đúng 50 học sinh, mỗi bản có 4 đáp án,
trạng thái Submitted, attempt 1 và điểm gợi ý 10 cho bộ đáp án đúng của đề thử.
Không mất/nhân đôi bài trong lượt này. Tuy nhiên thời gian nộp gần 8 giây khi dồn tải
không được mô tả là “không lag”; chưa có SLO thống nhất, chưa kiểm soak dài hạn,
worker bị kill giữa chừng hoặc phân vùng mạng trong lượt này.

## Toàn bộ corpus DOCX hiện có

- Upload **76/76 DOCX** qua API/R2/worker thật. Hash SHA-256 nguồn lưu khớp file cục bộ.
- **33 file tự tạo 1.177 câu**, DTO từng câu khớp baseline đã đối chiếu XML Word ở
  lượt review trước. **43 file cần biên tập**, không tính là tự chuyển thành công.
- Chrome nối API thật đã mở đủ **1.177 câu** ở bản preview giáo viên 390 px: chữ câu,
  đoạn dẫn, lựa chọn và ô điền khớp baseline; đoạn dài cuộn tới cuối, không tràn ngang,
  không lỗi JavaScript. Preview dùng chung thành phần hiển thị với học sinh.
- Không đánh đồng kiểm preview 1.177 câu với nộp/chấm trực tiếp mọi câu bằng tài khoản
  học sinh. Không bảo đảm pixel-perfect Word, ảnh/bảng bất kỳ hay ngữ nghĩa đáp án
  gốc. 19 file `.doc` cũ và PDF/OCR không nằm trong kết luận tự chuyển DOCX này.

Manifest không chứa nội dung đề hoặc URL storage:
[exercise-live-corpus-manifest.json](exercise-live-corpus-manifest.json).

## Kiểm thử hồi quy và dọn dữ liệu

- Backend: `dotnet test backend/Helix.slnx --no-restore` — **960/960**, không skip.
- Frontend: unit exercises **11/11**; typecheck, lint, build và browser regression
  exercise đều đạt trước đồng bộ develop. Kiểm tra sau merge ghi trong bàn giao PR.
- Kết quả chi tiết vận hành cục bộ: `frontend/artifacts/extended-live-results.json`,
  `fifty-load-results.json`, `queue-race-multiprocess-results.json`,
  `corpus-live-results.json`. Đây là artifact cục bộ, không phải test CI tái chạy tự động.
- Cleanup chỉ dùng ID lớp thử và tên run đã kiểm tra; xóa bài qua handler, xác nhận
  object R2 đã xóa bằng HEAD 404, xóa tài khoản/lớp/course/program thử trong transaction.
  Credential/token/cleanup manifest tạm đã được xóa sau khi kiểm tra cleanup thành công.
- Không thay tài khoản hoặc nội dung lớp thật. Không đưa `.env`, JWT, mật khẩu hay file
  đề Hope School vào commit.

## Đồng bộ develop trước PR

- Commit chức năng: `9815b1c`; merge `origin/develop` tại `e059d56` bằng commit
  `6f340f6`, không conflict. Giữ nguyên thay đổi notifications/realtime của nhóm.
- Sau merge: backend **967/967**, frontend typecheck, lint và production build đạt.
  Frontend unit exercises **11/11**, Prettier các file giao diện/script thay đổi và
  toàn bộ exercise browser regression cũng đạt. Lượt browser đầu timeout 10 giây
  khi tải trang ngay sau cài dependency; chạy lại đầy đủ thành công, không thay
  assertion hoặc tăng timeout để che lỗi. Đây vẫn là một lần chạy chưa ổn định
  cần theo dõi, không phải tất cả lượt thử đều thành công ngay lần đầu.
  Đã cài lại dependency bằng lockfile sau merge; không sửa lockfile ngoài nội dung
  lấy từ develop. File `.env` vẫn bị ignore và không nằm trong commit.
- Migration `20261002054515_AdvanceExerciseAggregateVersions` phải có trên database
  triển khai. Database thử đã áp dụng ở lượt review trước; không tự chạy migration
  trên môi trường khác chỉ vì merge/push.
- Kết quả tải/corpus/live browser bên trên được đo trước merge notifications.
  Không coi kết quả đó là một lần benchmark lại toàn bộ ứng dụng sau merge.
