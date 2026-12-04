# Kế hoạch kiểm thử phần Tự học (Self-study)

Ngày lập: 2026-12-03. Phạm vi: trang Tự học của học sinh (`/student/self-study`), câu hỏi AI chạy nền, mức luyện, kết quả bài,
báo lỗi câu hỏi và phần kho đề liên quan. Không gồm Luyện nói (roleplay), bài xếp lớp (chỉ dùng kết quả của nó) và bài tập
của lớp.

Tài liệu này mô tả **cách hệ thống đang chạy** (gồm cả các thay đổi chưa commit tới ngày lập) và **cách kiểm tra từng phần**.
Mỗi ca có cột "Đạt?" để ghi kết quả. Khi một ca không đạt, ghi: tài khoản, giờ, mã bài (`session id`) và dòng log liên quan.

## 0. Chuẩn bị

### 0.1 Môi trường

| Việc | Cách làm | Ghi chú |
|---|---|---|
| API | Khởi động lại `dotnet watch` sau mỗi lần đổi backend | Hot reload không nạp endpoint mới (đã gặp lỗi 405 ở `leave-open`) |
| Giao diện | Vite tự nạp lại; tải lại trang (Ctrl+F5) trước mỗi đợt test | |
| AI | `backend/.env`: `SelfStudyAi__Enabled=true`, `Ai__Provider=Gemini` | Tắt lại khi test xong |
| Kết nối DB | `Database__MinPoolSize=2`, `Database__ConnectionIdleLifetimeSeconds=60` | |
| Log | Mỗi request có `(db N cmd X ms, open N Y ms)` | Dùng để đo tốc độ ở mục 11 |
| Thời gian chờ thi lại xếp lớp | Đang là 0 ngày để thử | Phải trả về 5 ngày trước khi có học sinh thật |

### 0.2 Tài khoản cần có

| Tài khoản | Dùng để kiểm tra |
|---|---|
| Học sinh **đã xếp lớp ở mức thấp** (ví dụ 27: Ngữ pháp, Từ vựng, Đọc đều PreA1) | Trần mức luyện, kho cạn, câu AI ở mức thấp |
| Học sinh **chưa xếp lớp** | Bắt đầu ở A1 |
| Học sinh **ở mức cao** (B2 trở lên) | Câu AI ở C1/C2, chất lượng câu khó |
| Học sinh **mới tinh** (chưa làm bài tự học nào) | Màn hình trống, lịch sử trống, lời chào |
| Coordinator hoặc Admin | Kho đề: báo lỗi, bộ lọc AI, lý do chặn duyệt |

Ghi lại mức đo được của từng kỹ năng trước khi test. Câu SQL ở Phụ lục A.

### 0.3 Quy tắc hiện tại (để biết thế nào là đúng)

- **Kỹ năng:** Ngữ pháp, Từ vựng, Đọc hiểu. Ngữ pháp và Từ vựng chọn được 5, 10, 15 hoặc 20 câu. Đọc hiểu luôn là 1 bài đọc.
- **Mức bắt đầu:** mức đo được từ bài xếp lớp, chưa có thì A1.
- **Lên mức:** trong 20 câu được tính gần nhất ở mức hiện tại, đúng ≥ 16 câu, và các câu đó đến từ ≥ 2 bài.
- **Xuống mức:** trong 20 câu đó đúng ≤ 8 câu.
- **Đếm lại từ đầu:** khi đổi mức, hoặc khi có kết quả xếp lớp mới.
- **Trần:** mức luyện chỉ lệch tối đa **2 mức** so với mức đo được (`LevelReach`).
- **Câu được tính cho mức luyện:** không phải câu ôn, và đúng mức của bài. Câu đã duyệt hay câu AI đã qua kiểm duyệt đều được tính.
- **Câu được tính cho hồ sơ năng lực:** chỉ câu đã duyệt.
- **Bài được tính:** khi có ≥ 3 câu được tính.
- **Thứ tự lấy câu:**
  1. câu AI đúng mức, khoảng 30% bài;
  2. câu đã duyệt đúng mức chưa gặp;
  3. thêm câu AI đúng mức;
  4. ôn câu sai lần trước, tối đa 10% bài, chỉ khi câu đó sai cách đây **≥ 24 giờ**;
  5. câu mới thấp hơn 1 mức;
  6. câu mới cao hơn 1 mức, tối đa 30% bài;
  7. câu cũ (câu ôn);
  8. thêm câu cao hơn 1 mức.
- **Không có câu mới nào:** bài bị cắt còn 5 câu ôn, ô tiến trình hiện dòng vàng.
- **Câu gần trùng:** không đi chung một bài. Đề chung ≥ 60% từ (hoặc ≥ 45% khi cùng đáp án), và cùng đáp án hoặc lựa chọn chung ≥ 50% từ.
- **"Đã gặp":** đã trả lời, hoặc đang nằm trong bài chưa kết thúc. Câu trong bài bị huỷ mà chưa trả lời thì là mới trở lại.
- **Thoát giữa chừng:**
  - đã trả lời ≥ 1 câu: bài kết thúc sớm, các câu đã làm được tính;
  - chưa trả lời câu nào: bài bị huỷ.
  Mở trang chủ là đóng mọi bài còn mở, **trừ** bài vừa tạo dưới 30 giây mà chưa trả lời câu nào.
- **AI:**
  - chỉ Ngữ pháp và Từ vựng, mọi mức từ PreA1 tới C2, chạy nền;
  - viết khi học sinh còn ít hơn khoảng 2 bài câu mới;
  - tối đa 12 job mỗi học sinh mỗi ngày, 100 câu nháp mỗi ô kỹ năng × mức, tối đa 3 job nối tiếp, nghỉ 30 giây giữa các job;
  - mở trang chủ thì nhờ AI chuẩn bị câu, mỗi kỹ năng tối đa 1 lần trong 10 phút.

## 1. Trang chủ tự học

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| H-01 | Mở `/student/self-study` | Trang hiện, không lỗi. Có 3 thẻ kỹ năng, mỗi thẻ có mức luyện và nút Bắt đầu | Log: `leave-open` 200, `recommendations` 200 | |
| H-02 | Học sinh mới tinh mở trang | Không có lịch sử. Có lời gợi ý bắt đầu. Không có số liệu giả | | |
| H-03 | Đổi số câu (5/10/15/20), tải lại trang | Lựa chọn được giữ | | |
| H-04 | Bỏ dở một bài (đã trả lời 2 câu), quay về trang chủ | Không còn trạng thái "Đang làm dở". Bài đó vào lịch sử, đã kết thúc | SQL A2: `Completed`, `answered`=2 | |
| H-05 | Bắt đầu bài, chưa trả lời, đợi hơn 30 giây, quay về trang chủ | Bài bị huỷ (`Abandoned`), không có trong lịch sử | SQL A2 | |
| H-06 | Mở trang chủ khi AI bật | Log có dòng nhờ AI kiểm tra Ngữ pháp và Từ vựng (job nếu sắp hết câu) | Mở lại trong 10 phút: không có lượt mới | |
| H-07 | Thẻ combo | Chỉ hiện khi cả Ngữ pháp và Từ vựng đều có câu | | |
| H-08 | Chuyển tiếng Việt / tiếng Anh | Mọi chữ đổi theo, không có khoá dịch thô (dạng `selfStudy.xxx`) | | |
| H-09 | Điện thoại (390 px) và laptop nhỏ (1024 px) | Không bị cuộn ngang, nút bấm được | | |

## 2. Bắt đầu bài

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| S-01 | Bắt đầu Ngữ pháp 10 câu | Hiện câu 1/10. Trả lời được câu đầu, **không** báo "Bài luyện này đã kết thúc" | SQL A2: bài `InProgress` cho tới khi xong | |
| S-02 | Bấm Bắt đầu 2 lần thật nhanh | Chỉ một bài được tạo | SQL A2: một bài mới | |
| S-03 | Bắt đầu Từ vựng khi Từ vựng đang có bài mở cũ | Bài cũ đóng (tính nếu đã trả lời), bài mới tạo | | |
| S-04 | Bắt đầu **combo** | Phần 1 Ngữ pháp, trả lời câu đầu bình thường. Hết phần 1 có nút sang Từ vựng | Lỗi cũ: bài combo bị huỷ sau 1–2 giây | |
| S-05 | Đọc hiểu | Một bài đọc, bài đọc hiện bên cạnh câu hỏi | | |
| S-06 | Kỹ năng không còn câu nào trong kho | Báo không có câu hỏi, không treo trang | | |
| S-07 | Kho đúng mức sắp hết, AI bật | Lúc bắt đầu có thông báo kiểu "Câu hỏi mới đang được chuẩn bị…" hoặc "Chỉ còn N câu mới…" | | |
| S-08 | Bắt đầu từ thẻ gợi ý "Hôm nay nên học" | Đúng kỹ năng gợi ý. Có điểm kiến thức được nhắc (nếu có) | | |

## 3. Câu hỏi trong một bài

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| Q-01 | Bài 10 câu khi kho còn nhiều câu đúng mức | Hầu hết là câu mới đúng mức. Khoảng 3 câu AI. Không có câu ôn nếu chưa có câu sai từ 24 giờ trước | SQL A3: `is_review`, `target_cefr`, `source` | |
| Q-02 | Đọc hết các câu trong bài | **Không** có hai câu đọc lên giống nhau, ví dụ "…works in a hospital" và "…works at the hospital" | SQL A4 | |
| Q-03 | Trả lời sai một câu, làm ngay bài kế tiếp cùng kỹ năng | Câu sai đó **không** quay lại | | |
| Q-04 | Câu sai từ hơn 24 giờ trước, làm bài 10 câu | Có đúng 1 câu ôn ở cuối bài, nhãn "Câu ôn · không tính điểm" | | |
| Q-05 | Câu đã trả lời ở bài trước | Không xuất hiện lại như câu mới. Chỉ có thể quay lại dưới dạng câu ôn (Q-04) | SQL A5 | |
| Q-06 | Câu trong một bài bị huỷ khi chưa trả lời | Có thể gặp lại như câu mới. Đây là đúng thiết kế | | |
| Q-07 | Kho đúng mức và thấp hơn đã hết, còn câu cao hơn 1 mức | Có ≤ 30% câu cao hơn, rồi tới câu ôn. Các câu này không tính cho mức | | |
| Q-08 | Không còn câu mới nào (cả AI) | Bài chỉ 5 câu ôn (dù chọn 20). Ô tiến trình có dòng vàng "…không tính điểm" | | |
| Q-09 | Thứ tự câu trong bài | Câu mới đúng mức trước, câu ôn cuối. Câu dễ hơn không dồn lên đầu | | |
| Q-10 | Câu AI | Có nhãn câu AI. Đáp án duy nhất, giải thích hợp lý | Ghi lại câu nào sai nội dung (mục 10) | |

## 4. Trả lời câu hỏi

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| A-01 | Chọn đáp án, bấm Kiểm tra | Hiện đúng/sai, đáp án đúng, giải thích, điểm kiến thức. Không đổi được đáp án | | |
| A-02 | Phím 1–4 để chọn, Enter để tiếp | Chạy đúng như gợi ý dưới bài | | |
| A-03 | Chuyển câu liên tục | Mỗi lần trả lời dưới khoảng 1 giây khi DB bình thường | Log `answer`: khoảng 5 cmd | |
| A-04 | Báo lỗi câu hỏi (chọn lý do, ghi chú) | Báo "Đã gửi báo lỗi". Báo lại câu đó: "Bạn đã báo lỗi câu này" | Tối đa 10 lần mỗi ngày | |
| A-05 | Hai tab cùng một bài, trả lời ở tab A rồi tab B | Tab B hiện đáp án như server đang có, không ghi đè | | |
| A-06 | Mất mạng lúc trả lời | Báo lỗi rõ ràng, thử lại được, không mất câu đã trả lời | | |
| A-07 | Ô tiến trình bên phải | "Câu tính điểm" và "Độ chính xác" đúng với số câu đã làm | | |

## 5. Kết thúc và thoát bài

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| E-01 | Làm hết câu cuối | Hiện màn kết quả. Bài `Completed` | | |
| E-02 | Bấm kết thúc sớm sau 3 câu | Bài kết thúc, 3 câu được tính (nếu đủ điều kiện) | | |
| E-03 | Bấm "Về trang tự học" giữa chừng (đã trả lời ≥ 1 câu) | Bài kết thúc và được tính, không còn bài mở | | |
| E-04 | Đóng tab giữa chừng, mở lại sau vài phút | Mở trang chủ thì bài cũ đóng theo quy tắc thoát | | |
| E-05 | Trả lời vào một bài đã kết thúc (ví dụ tab cũ) | Báo "Bài luyện này đã kết thúc", có đường quay về | Log: 409 `SELF_STUDY_SESSION_CLOSED` | |

## 6. Màn kết quả

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| R-01 | Kết thúc bài 10 câu | Có điểm, bài có được tính không, danh sách điểm kiến thức tốt và yếu | | |
| R-02 | Dòng tiến độ mức | Một trong các câu: "Đã làm X/20 câu ở mức …", "… cần đúng 16/20 …", "Làm thêm một bài …", "Bạn đã lên mức …", "Mức luyện chuyển về …", "Bạn đang ở mức luyện cao nhất …" | Đối chiếu SQL A6 | |
| R-03 | Làm lại câu sai | Chỉ gồm câu sai của bài vừa xong, đều là câu ôn, không tính điểm, mức không đổi | | |
| R-04 | Bài toàn đúng | Không có nút làm lại câu sai | | |
| R-05 | Phần 2 của combo | Kết quả phần 2 hiện kèm tóm tắt phần 1 | | |
| R-06 | Bài toàn câu ôn | Màn kết quả nói rõ bài không được tính | | |

## 7. Mức luyện

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| L-01 | Học sinh chưa xếp lớp | Mọi kỹ năng bắt đầu ở A1 | | |
| L-02 | Hai bài 10 câu, đúng 8 + 8 (16/20) | Bài kế tiếp lên mức | SQL A6 | |
| L-03 | Một bài 20 câu đúng 20 | **Chưa** lên mức (cần ≥ 2 bài) | | |
| L-04 | Bốn bài 5 câu, mỗi bài đúng 4 | Lên mức (16/20 từ 4 bài) | | |
| L-05 | Hai bài 10 câu, đúng 4 + 4 | Xuống 1 mức | | |
| L-06 | Vừa lên mức | Đếm lại từ 0/20 ở mức mới | | |
| L-07 | Mức đo được PreA1, làm tốt ở A1 rồi A2 | Lên tới A2 là trần. Hiện "mức luyện cao nhất (A2)" | Tài khoản 27 | |
| L-08 | Làm lại bài xếp lớp, kết quả mới khác | Mức luyện bắt đầu lại từ mức mới, bỏ qua các bài cũ | | |
| L-09 | Câu dễ hơn, khó hơn, câu ôn | Không tính vào 20 câu | SQL A6: cột `counted` | |
| L-10 | Câu AI đúng mức | Tính vào mức luyện nhưng **không** vào hồ sơ năng lực | | |

## 8. Câu hỏi AI

| ID | Bước | Kết quả mong đợi | Kiểm tra thêm | Đạt? |
|---|---|---|---|---|
| AI-01 | Làm bài khi kho đúng mức sắp hết | Sau bài, log có `Self-study AI job N (Skill Level): written X, passed Y, saved Z` | SQL A7 | |
| AI-02 | Mức PreA1 và mức C2 | AI viết được ở cả hai mức | | |
| AI-03 | Câu AI gần trùng câu có sẵn | Bị loại với lý do "reads like a question in a bank" | SQL A7: `result_manifest_json` | |
| AI-04 | 12 job trong một ngày cho một học sinh | Job thứ 13 không chạy, bài vẫn tạo bình thường | | |
| AI-05 | AI lỗi (tắt mạng hoặc hết hạn mức) | Bài vẫn tạo từ kho, không lỗi trang | | |
| AI-06 | Tắt `SelfStudyAi__Enabled` | Không có job mới, không có câu AI trong bài | | |
| AI-07 | Chất lượng câu AI | Mỗi câu chỉ một đáp án đúng, đúng mức, giải thích tiếng Việt đúng | Báo lỗi câu sai (A-04) | |

## 9. Liên quan tới phần khác

| ID | Bước | Kết quả mong đợi | Đạt? |
|---|---|---|---|
| X-01 | Hoàn thành một bài tự học | Chuỗi ngày học ở Dashboard tăng (nếu là ngày mới) | |
| X-02 | Bài được tính | Trạng thái kỹ năng trong hồ sơ năng lực được cập nhật. Câu AI không làm đổi điểm hồ sơ | |
| X-03 | Làm lại câu sai | Chỉ ghi ngày học, không ghi điểm | |
| X-04 | Ôn lại lỗi sai từ Luyện nói (`?review=1`) | Mở được, quay về Luyện nói được | |

## 10. Kho đề (Coordinator / Admin)

| ID | Bước | Kết quả mong đợi | Đạt? |
|---|---|---|---|
| K-01 | Học sinh báo lỗi một câu | Câu hiện trong kho đề với bộ lọc "bị báo cáo", kèm lý do và ghi chú | |
| K-02 | Bộ lọc câu AI tự học | Lọc đúng các câu nháp AI | |
| K-03 | Duyệt câu có vấn đề | Hiện lý do bị chặn và bằng chứng, không chỉ báo lỗi chung | |
| K-04 | Rà danh sách câu gần trùng | Xem `C:\Users\ASUS\helix-near-duplicates\2026-12-03\cau-gan-trung.html`: 13 cặp câu đã duyệt và 5 cặp câu nháp gần trùng câu đã duyệt | |

## 11. Tốc độ (đọc từ log `db N cmd`)

| API | Số câu lệnh mong đợi | Số lần đi về DB (gồm BEGIN/COMMIT) | Thời gian mong đợi khi DB bình thường |
|---|---|---|---|
| `POST …/self-study/sessions` (bắt đầu) | khoảng 7 (bài đọc hoặc có câu ôn tập thêm 1–2) | ≤ 8 | p50 ≤ 1 giây, p95 ≤ 2 giây |
| `POST …/answer` | 3 (câu cuối khoảng 11) | ≤ 3 (câu cuối ≤ 13) | dưới 0,5 giây (câu cuối dưới 1,5 giây) |
| `GET …/self-study/recommendations` | khoảng 4–6 | ≤ 6 | dưới 1,5 giây |
| `GET …/self-study/daily-plan` | 3 (lần đầu của ngày khoảng 9, có 1 ghi) | 3 (lần đầu ≤ 9) | dưới 0,5 giây (lần đầu dưới 1,5 giây) |
| `PUT …/self-study/daily-goal` | khoảng 9 | ≤ 9 | dưới 1,5 giây |
| `GET /api/student/ai-practice/context` | khoảng 4 | khoảng 4 | dưới 1 giây |
| `GET /api/student/proficiency-summary` | khoảng 6 | khoảng 6 | dưới 1,5 giây |
| `GET /api/AdaptivePlacement/availability` | khoảng 4 | khoảng 4 | dưới 1 giây |

- Hub (`/student/learning`) gọi `context`, `recommendations`, `daily-plan` song song, nên thời gian sẵn sàng là của lần chậm nhất, không phải tổng.
- Công cụ native (`dotnet run --project backend/tools/Helix.CatalogAcceptance -- --self-study`) kiểm các ngân sách này tự động; dùng nó để đối chiếu khi log thật lệch.
- `open … ms` lớn hơn 0 nghĩa là phải chờ kết nối. Chỉ được phép ngay sau khi khởi động lại API.
- Log có `WRN … First/FirstOrDefault without OrderBy` là lỗi, ghi lại.
- Bắt đầu bài khi `SelfStudyAi__Enabled=true` (câu AI nháp bật): phải **7** câu lệnh (đọc câu nháp là 1 câu lệnh). Đã xác nhận trên DB chung ngày 2026-12-04 (`log-20261204_004.txt`, phiên 91 & 92): `db 7 cmd`, `open 7 0 ms`, thời gian DB `1068–1191 ms`; trả lời câu thường `db 3 cmd` (`248–529 ms` DB); câu cuối/nộp bài `db 12–13 cmd` (`1298–1652 ms` DB). Thấy 9 nghĩa là API đang chạy bản cũ chưa gộp; hãy khởi động lại API.
- Sau khi API chạy bản mới nhất, kiểm `Application started` trong log có giờ sau lần sửa mã cuối; `dotnet watch` đôi khi chờ xác nhận khởi động lại và vẫn chạy mã cũ.
- Cache ngân hàng câu hỏi được làm nóng ngầm mỗi ~55 giây (`SelfStudyBankWarmer`, tắt bằng `SelfStudy__BankWarmer__Enabled=false`); log có dòng "Self-study bank cache warmed in N ms". Sau 3 giây đầu khi khởi động, lần bắt đầu bài đầu tiên không còn trả giá đọc lạnh.
- Bấm thẻ kỹ năng ở Hub phải chuyển ngay sang khung "Đang chuẩn bị…" rồi tự đổi thành câu hỏi đầu; mạng lỗi thì thấy nút thử lại, nút Back không để lại bài nửa chừng.
- Hai cú bấm gần như đồng thời trên cùng kỹ năng chỉ được tạo một bài (chỉ mục duy nhất `uq_self_study_sessions_open`); lần còn lại tiếp tục bài đang mở.

## 12. Hồi quy các lỗi đã gặp

| ID | Lỗi đã gặp | Cách kiểm tra lại | Đạt? |
|---|---|---|---|
| B-01 | Trang tự học trắng: "Cannot read properties of undefined (reading 'map')" | H-01 | |
| B-02 | Trả lời câu đầu thì báo "Bài luyện này đã kết thúc" (cả combo) | S-01, S-04 | |
| B-03 | Lần đầu toàn câu dễ hơn mức | Q-09 | |
| B-04 | Bài 20 câu toàn câu ôn, không tính điểm câu nào | Q-08 | |
| B-05 | Chuyển câu chậm, trang khựng | A-03 | |
| B-06 | `leave-open` 405 | Khởi động lại API rồi chạy H-04 | |
| B-07 | Một câu gặp 2 lần trong một bài (câu gần trùng) | Q-02 | |
| B-08 | Câu vừa làm sai gặp lại ngay bài sau | Q-03 | |
| B-09 | Làm tốt nhưng không lên mức (trần cũ ±1) | L-07 | |
| B-10 | Hiện "Đang làm dở" | H-04 | |

## 13. Kiểm tra tự động (chạy trước khi commit)

```text
dotnet test backend/tests/Helix.UnitTests -c Rehearsal          # toàn bộ test backend
dotnet run --project backend/tools/Helix.CatalogAcceptance -c Rehearsal -- --self-study      # cần cụm PostgreSQL tạm 127.0.0.1:55439
dotnet run --project backend/tools/Helix.CatalogAcceptance -c Rehearsal -- --self-study-ai
cd frontend
npm run typecheck && npm run lint && npm run test:i18n && npm run test:quality && npm run test:self-study
```

Phần tự động không thay cho test tay. Các ca về chất lượng câu AI, cảm nhận tốc độ, giao diện thật và dữ liệu thật trên DB chung
chỉ kiểm tra được bằng tay.

## Phụ lục A. Câu SQL chỉ đọc

Chạy trong `BEGIN TRANSACTION READ ONLY; … ROLLBACK;`. Thay `:student` bằng mã học sinh. Không chạy câu ghi trên DB chung khi chưa
được duyệt.

**A1. Mức đo được của từng kỹ năng**

```sql
SELECT x->>'skill' skill, x->'measured'->>'band' measured, x->'measured'->>'at' measured_at
FROM student_ai_memories m, jsonb_array_elements(m."SkillMasteryJson"->'skills') x
WHERE m."StudentId" = :student;
```

**A2. Các bài gần nhất**

```sql
SELECT s.id, s.skill, s.practice_level, s.status, s.question_count, s.created_at, s.ended_at,
       extract(epoch FROM s.ended_at - s.created_at)::int AS seconds,
       (SELECT count(*) FROM self_study_items i WHERE i.session_id = s.id AND i.answered_at IS NOT NULL) AS answered
FROM self_study_sessions s WHERE s.student_id = :student ORDER BY s.id DESC LIMIT 10;
```

**A3. Thành phần của một bài**

```sql
SELECT i.position, v.target_cefr, i.source, i.is_review, i.is_correct, left(i.snapshot_json::jsonb->>'prompt', 70) AS prompt
FROM self_study_items i JOIN question_content_versions v ON v.id = i.question_version_id
WHERE i.session_id = :session ORDER BY i.position;
```

**A4. Câu gần trùng trong một bài** (dùng `pg_trgm`, chỉ để soát nhanh)

```sql
WITH it AS (SELECT position, snapshot_json::jsonb->>'prompt' AS prompt FROM self_study_items WHERE session_id = :session)
SELECT a.position, b.position, round(similarity(a.prompt, b.prompt)::numeric, 2) AS sim, a.prompt, b.prompt
FROM it a JOIN it b ON a.position < b.position WHERE similarity(a.prompt, b.prompt) > 0.5 ORDER BY sim DESC;
```

**A5. Câu đã trả lời ở bài trước rồi xuất hiện lại**

```sql
WITH it AS (SELECT i.session_id, i.position, i.family_id, i.is_review, i.answered_at, s.created_at
            FROM self_study_items i JOIN self_study_sessions s ON s.id = i.session_id WHERE s.student_id = :student)
SELECT b.session_id AS later, b.position, b.is_review, a.session_id AS earlier
FROM it b JOIN it a ON a.family_id = b.family_id AND a.session_id < b.session_id AND a.answered_at < b.created_at
ORDER BY b.session_id DESC LIMIT 30;
```

Mọi dòng phải có `is_review = true`, và lần sai trước đó phải cách ít nhất 24 giờ.

**A6. Các câu được tính cho mức luyện của một kỹ năng**

```sql
SELECT s.id, s.practice_level, s.status, s.ended_at,
       count(*) FILTER (WHERE i.answered_at IS NOT NULL AND NOT i.is_review AND v.target_cefr = s.practice_level) AS counted,
       count(*) FILTER (WHERE i.answered_at IS NOT NULL AND NOT i.is_review AND v.target_cefr = s.practice_level AND i.is_correct) AS counted_ok
FROM self_study_sessions s JOIN self_study_items i ON i.session_id = s.id JOIN question_content_versions v ON v.id = i.question_version_id
WHERE s.student_id = :student AND s.skill = 'Vocabulary' AND s.status = 'Completed'
GROUP BY s.id ORDER BY s.id DESC LIMIT 8;
```

Cộng `counted` từ bài mới nhất ngược về, dừng ở 20 câu hoặc khi gặp bài khác mức. Lên mức khi `counted_ok` ≥ 16 và các câu đến
từ ≥ 2 bài.

**A7. Các job AI gần nhất**

```sql
SELECT id, status, created_at, finished_at, error_code, left(result_manifest_json::text, 300) AS manifest
FROM content_jobs WHERE kind = 'SelfStudyAi' ORDER BY id DESC LIMIT 10;
```
