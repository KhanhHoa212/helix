# Cải thiện màn tự học: số câu, giải thích, màn kết quả

Viết ngày 2026-11-30, đối chiếu với code chưa commit của GĐ2 và GĐ4 (`docs/development/self-study-stage2-plan.md`) và số liệu đọc từ DB chung
cùng ngày. Trạng thái (cập nhật 2026-12-08): **lát 0 đến 3, phần cảnh báo của lát 5, mục 6 (phương án A) và mục 7 (tốc độ) đã triển khai và commit** ngày 2026-12-02 (`84d6a44c` backend, `5a7210b8` giao diện, `b4ba48b4` công cụ), đã vào `develop`. **Lát 4** (viết giải thích tiếng Việt cho 29 câu) có công cụ `Helix.SelfStudyExplanations` nhưng chưa có ghi nhận đã chạy thật hay ghi vào kho chung. Đợt 2 của lát 5 chưa làm. Không cần migration.

Từ 2026-12-08 luồng tự học có bài kiểm tra chạy thật trên API và PostgreSQL thật, cả qua trình duyệt (`backend/tools/Helix.LearningAcceptance`, `npm run test:learning:live`; xem mục 3.2 của [student-learning-flow-plan.md](student-learning-flow-plan.md)). Bài đó cho thấy quy tắc "kho hết câu đã duyệt thì thêm câu AI đúng mức" của phương án A (mục 6) có thể cho buổi 5 câu với 4 câu AI chưa duyệt khi kho đã duyệt mỏng.

## 1. Bối cảnh

Người dùng nêu ba điểm và gửi 4 ảnh chụp màn làm bài và màn kết quả (Ngữ pháp A1):

1. Số câu mỗi buổi cố định là 5. Muốn học sinh chọn từ 5 đến 20, mặc định 5.
2. Một số giải thích ngắn và bằng tiếng Anh. Muốn chi tiết hơn và có tiếng Việt.
3. Màn kết quả còn đơn giản. Muốn có nút luyện tiếp (Từ vựng, combo Ngữ pháp và Từ vựng) và giao diện tốt hơn.

### Số liệu kho tự học (DB chung, chỉ đọc, 2026-11-30)

| | |
|---|---|
| Câu dùng được | 460 (Import 430, AI tạo từ tài liệu 30), mỗi câu một họ riêng |
| Nháp AI tự học | 0 (công tắc GĐ2 chưa bật) |
| Ngữ pháp | PreA1 9, A1 20, A2 40, B1 44, B2 23, C1 20, C2 18 |
| Từ vựng | PreA1 10, A1 20, A2 32, B1 29, B2 21, C1 30, C2 20 |
| Đọc hiểu (câu trong bài) | PreA1 10, A1 36, A2 28, B1 20, B2 10, C1 10, C2 10 |
| Giải thích không có tiếng Việt | 29 câu, **đúng bằng toàn bộ Ngữ pháp PreA1 (9) và A1 (20)** |
| Ghi chú "lỗi thường gặp" | Khóa có trong cả 460 câu nhưng không câu nào có nội dung |
| Độ dài giải thích | Trung bình 77 ký tự; khoảng một nửa dưới 60 ký tự |
| Sử dụng | 3 học sinh, 22 buổi, 110 câu đã giao, 26 câu ôn (24%), 0 câu AI |

**Rút ra:** kho mỏng nhất ở PreA1 và A1, đúng mức học sinh mới bắt đầu (chưa làm placement thì bắt đầu ở A1). Ngữ pháp A1 hết câu mới sau 4 buổi
5 câu, hoặc sau **một** buổi 20 câu. Các câu tiếng Anh cũng tập trung đúng ở mức này.

## 2. Đánh giá và hướng xử lý

### 2.1 Chọn số câu

Hiện là hằng số `SelfStudyPolicy.QuestionsPerSession = 5`. Database chỉ ràng buộc `question_count > 0`, nên không cần migration.

- Lệnh tạo buổi nhận thêm `QuestionCount`, chỉ cho **5, 10, 15, 20** (mặc định 5). Đọc hiểu bỏ qua tham số này, vẫn một bài đọc mỗi buổi.
- Màn chính: một ô chọn cạnh nút Bắt đầu. Lựa chọn được nhớ trong trình duyệt (`localStorage`, có `try/catch`); mất thì về 5.
- Khi số câu mới ít hơn số câu đã chọn, buổi vẫn được tạo và trả thông báo mới `FewNewQuestions` kèm số câu mới thực có, ví dụ
  "Chỉ còn 3 câu mới ở mức A1, phần còn lại là câu ôn". Thông báo này hiện **cả khi công tắc AI tắt**. Thông báo hiện có của GĐ2 chỉ hiện khi AI bật.
- GĐ2: ngưỡng bắt đầu soạn đổi từ "dưới 10 câu" thành "dưới 2 buổi theo số câu học sinh vừa chọn". Lệnh kiểm tra nền nhận thêm số câu.
  Các giới hạn khác giữ nguyên (xem quyết định Q5).
- Mỗi buổi vẫn ghi đúng một dòng sổ với trọng số 0,4, dù dài hay ngắn (Q6).

### 2.2 Giải thích tiếng Việt và chi tiết hơn

Giải thích lấy từ câu trong kho. Câu đã duyệt bị khóa nội dung, nên muốn đổi phải tạo phiên bản kế tiếp rồi duyệt lại. Phiên bản kế tiếp giữ nguyên họ
câu, nên câu học sinh đã gặp vẫn được tính là đã gặp. Buổi cũ giữ bản chụp cũ.

Màn làm bài đã hiển thị cả trích dẫn và "lỗi thường gặp" nếu có (`SelfStudyPlayer`). Vấn đề hoàn toàn nằm ở nội dung kho.

**Hướng đề xuất: công cụ AI viết bản nháp, coordinator duyệt.**

- Công cụ mới trong `backend/tools` (không nằm trong `Helix.slnx`, giống công cụ thử cổng AI), chạy một lần, có chế độ chạy thử không ghi DB.
- Chọn câu: câu đã duyệt của kho tự học có giải thích không chứa chữ tiếng Việt. Đợt 1 chỉ gồm 29 câu.
- Mỗi câu gửi đề, các phương án, đáp án và giải thích cũ. Prompt có phiên bản riêng, yêu cầu:
  - `rationale` tiếng Việt, 2 đến 4 câu: vì sao đáp án đúng, và vì sao phương án dễ nhầm nhất sai, gọi phương án bằng từ, không bằng chữ cái;
  - `commonMistakeNote`: một câu tiếng Việt về lỗi học sinh hay mắc.
- Kết quả được kiểm tra trước khi lưu: có chữ tiếng Việt, không gọi phương án bằng chữ cái, không đổi đáp án.
- Lưu thành **phiên bản kế tiếp dạng nháp** qua `SaveCatalogQuestionHandler` với `SupersedesVersionId`, giữ nguyên nguồn và `ContentJobId`
  của bản gốc (câu Import và AI bắt buộc có job). Không tạo quyết định duyệt.
- Coordinator duyệt theo lô 20 câu bằng luồng hiện có, có chạy kiểm tra của kho. Bản duyệt mới thay bản cũ.
- Đợt 2 (tùy chọn): cùng công cụ, cho các câu có giải thích dưới 60 ký tự (khoảng 230 câu).
- Ghi vào kho chung, nên mỗi lần chạy thật cần người dùng đồng ý. Cần Gemini có tiền và `Ai__Provider=Gemini`.

**Cách khác:** người dùng tự sửa 29 câu trong màn kho (không cần AI). Không chọn nút "giải thích bằng AI" ngay trong lúc học sinh làm bài:
học sinh phải chờ, nội dung không ai duyệt, và cần bảng lưu cache (có migration).

**Phòng sau này:** thêm cảnh báo (không chặn) trong kiểm tra của kho cho câu thuộc kho tự học có giải thích không có tiếng Việt, để câu nhập mới
không lặp lại lỗi này (Q7).

### 2.3 Màn kết quả

**Combo Ngữ pháp và Từ vựng.** Mỗi buổi chỉ thuộc một kỹ năng: ràng buộc `ck_self_study_sessions_skill` chỉ cho Grammar, Vocabulary, Reading,
và sổ bằng chứng ghi một dòng cho một kỹ năng. Trộn câu trong một buổi cần migration và đổi cách ghi sổ. Đề xuất làm combo thành **hai buổi nối
tiếp**:

- Nút "Combo Ngữ pháp + Từ vựng" bắt đầu buổi Ngữ pháp, địa chỉ mang theo phần tiếp theo (`?session=ID&then=Vocabulary`).
- Kết quả phần 1 có nút chính "Tiếp: Từ vựng". Kết quả phần 2 hiện cả hai phần (địa chỉ mang theo id buổi trước).
- Mỗi phần là một buổi bình thường, nên điểm ghi đúng kỹ năng.

**Làm lại các câu sai** (chưa có):

- Lệnh tạo buổi nhận `RetryOfSessionId`. Buổi mới gồm các câu sai của buổi đó, chép nguyên bản chụp.
- Tất cả là câu ôn (`IsReview = true`), nên không tính điểm. `ReasonCode = "RetryMistakes"` (cột không có ràng buộc giá trị).
- Chỉ áp cho buổi đã xong của chính học sinh, có ít nhất một câu sai.
- Nếu đang có buổi dở cùng kỹ năng thì trả buổi đó, giống quy tắc hiện tại.

**Thông tin thêm (server tính, trả cùng buổi đã xong):**

- `Counted`: buổi có được tính vào hồ sơ không (từ 3 câu tính điểm trở lên), và số câu tính điểm. Thay câu chung chung hiện tại bằng
  "Buổi này đã được tính vào hồ sơ" hoặc "Buổi này chủ yếu là câu ôn nên không tính".
- `LevelProgress`: mức hiện tại, mức kế tiếp, và cần thêm mấy buổi. Ví dụ "Thêm 1 buổi đúng từ 80% ở A1 để lên A2". Dùng hàm thuần mới cạnh
  `SelfStudyLevels.Practice`, cùng quy tắc. **Không** gợi ý làm lại placement (người dùng bảo để sau).
- Tóm tắt theo điểm kiến thức, ví dụ "Danh từ số nhiều bất quy tắc 0/1". Tính từ các câu của buổi, không tốn truy vấn.

**Giao diện** (giữ token, font, các thành phần dùng chung và kiểu thẻ hiện tại):

- Câu sai lên đầu. Mỗi dòng hiện lựa chọn của học sinh, đáp án đúng, và nhãn "Câu ôn" hoặc "AI soạn" nếu có.
- Hàng nút: nút chính "Luyện tiếp <kỹ năng>"; nút phụ "<kỹ năng còn lại>", "Combo Ngữ pháp + Từ vựng", "Làm lại câu sai" (chỉ khi có câu sai),
  "Về trang tự học". Với buổi Đọc hiểu thì nút phụ là Ngữ pháp và Từ vựng, không có combo.
- Trên máy tính, đặt cột cá heo Phin bên phải như màn làm bài (chuỗi ngày, độ chính xác, tiến độ lên mức). Trên điện thoại, cột xuống dưới.

### 2.4 Vấn đề thấy thêm trong ảnh

| # | Vấn đề | Xử lý | Ở mục |
|---|---|---|---|
| a | Câu 1 đã là câu ôn: học sinh A1 đã gặp gần hết kho, nhưng màn hình không báo | Thông báo `FewNewQuestions` khi bắt đầu | 2.1 |
| b | Nhãn "Câu đã gặp: chỉ để ôn" không nói có tính điểm không | Đổi thành "Câu ôn · không tính điểm" | 5, lát 3 |
| c | "Đã làm x/5 · y câu đúng" ở đầu thẻ trùng với khung "Tiến trình làm bài" ở cột phải | Khung cột phải đổi thành "Tiến độ lên mức" | 5, lát 3 |
| d | "My brother ___ hard for every test." có thể đúng với nhiều động từ | Chỉ báo cho người dùng xem lại nội dung | 6 |
| e | Không làm lại được câu sai | "Làm lại câu sai" | 2.3 |
| f | Màn kết quả không có chuỗi ngày, không có tiến độ | Cột Phin trên màn kết quả | 2.3 |
| g | Chỉ nói đáp án đúng, không nói vì sao phương án đã chọn sai | Prompt giải thích mới bắt buộc nêu phương án dễ nhầm | 2.2 |

## 3. Không làm trong kế hoạch này

- Trộn câu hai kỹ năng trong cùng một buổi (cần migration).
- Gợi ý làm lại placement khi chạm trần mức luyện.
- Đổi trọng số sổ bằng chứng theo số câu.
- Làm dày kho PreA1 và A1. Việc này cần coordinator bổ sung câu hoặc bật AI soạn bù GĐ2, mà GĐ2 phải chờ Gemini. Kế hoạch này chỉ nói rõ với học sinh
  khi kho hết câu.

## 4. Thay đổi API (không migration)

| Chỗ | Thay đổi |
|---|---|
| `POST student/self-study/sessions` | Thêm `questionCount` (5, 10, 15, 20) và `retryOfSessionId` |
| `SelfStudySessionDto` | Thêm `notice = FewNewQuestions` kèm `newQuestionCount`; khi buổi đã xong thêm `counted`, `scoredCount`, `levelProgress` |
| `SelfStudyReasons` | Thêm `RetryMistakes` |
| `CheckSelfStudyAiCommand` (GĐ2) | Thêm số câu của buổi để tính ngưỡng |

Không đổi màn coordinator, trừ cảnh báo giải thích ở mục 2.2 nếu Q7 đồng ý.

## 5. Các lát triển khai

| Lát | Việc | Xong khi | Cần AI thật |
|---|---|---|---|
| 0 | Chạy test dồn của GĐ4 và D9 (đã hẹn tối nay), sửa lỗi nếu có | Toàn bộ backend, hai bộ native tự học, `--native` đầy đủ, kiểm tra giao diện đều qua | Không |
| 1 | Màn kết quả: `counted`, `levelProgress`, tóm tắt theo điểm kiến thức, câu sai lên đầu, hàng nút mới, combo nối tiếp, cột Phin | Unit (hàm tiến độ), kịch bản trình duyệt (combo, nút, bố cục điện thoại) | Không |
| 2 | "Làm lại câu sai" | Unit và native: buổi làm lại chỉ gồm câu sai, không ghi sổ điểm, không ảnh hưởng mức luyện | Không |
| 3 | Chọn số câu, thông báo `FewNewQuestions`, ngưỡng GĐ2 theo số câu; nhãn câu ôn mới; khung "Tiến độ lên mức" | Unit, native (buổi 20 câu khi kho chỉ còn ít câu mới), kịch bản trình duyệt | Không |
| 4 | Công cụ viết giải thích tiếng Việt: chạy thử 29 câu không ghi DB, người dùng xem mẫu, rồi ghi nháp kế tiếp | Đọc 29 bản nháp; coordinator duyệt được bằng luồng hiện có; buổi mới hiện giải thích tiếng Việt | Có |
| 5 | (Tùy chọn) Đợt 2 cho câu giải thích dưới 60 ký tự; cảnh báo trong kiểm tra của kho | Như lát 4 | Có |

**Kết quả (2026-11-30): lát 0 đến 3 và phần cảnh báo của lát 5 xong; công cụ lát 4 đã viết nhưng chưa chạy. Không migration.** (Đã commit ngày 2026-12-02, xem trạng thái ở đầu tài liệu.)

- **Lát 0:** chạy test dồn bắt được một lỗi: hành động audit mới chưa có tên hiển thị. Đã đổi thành `Catalog.StudentReportsResolved` (đối tượng `Question`,
  giống `Catalog.DetailLabelChanged`) và thêm tên ở backend, màn audit của admin, en/vi. Bộ `--native` đầy đủ qua, kể cả phần đếm lượt gọi DB khi duyệt.
- **Lát 1–3** đúng như mục 2 và 4, với hai khác biệt:
  - Khung cột Phin trong lúc làm bài đổi thành "Câu tính điểm" và độ chính xác, không phải "Tiến độ lên mức" (lúc đang làm chưa có số liệu đó).
    Tiến độ lên mức chỉ hiện ở màn kết quả.
  - Ô chọn số câu nằm cạnh tiêu đề "Chọn chủ đề"; nút gợi ý hôm nay cũng dùng số câu đã chọn.
- **Lát 4:** công cụ `backend/tools/Helix.SelfStudyExplanations` (ngoài `Helix.slnx`): chạy thử chỉ đọc DB và gọi Gemini, ghi `drafts.jsonl` và
  `review.html`; chế độ `--apply` lưu nháp kế tiếp qua `SaveCatalogQuestionHandler`. `--self-check` (không mạng, không DB) qua.
  Chưa chạy thật: cần Gemini có tiền và người dùng đồng ý.
- **Lát 5:** cảnh báo `EXPLANATION_NOT_VIETNAMESE` (không chặn) trong kiểm tra phía trình duyệt của kho tự học. Đợt 2 chưa làm.
- **Kiểm tra:** 4599/4599 test backend; native `--self-study` (thêm bước làm lại câu sai: không ghi điểm, mức giữ A1; tạo buổi vẫn 12 câu lệnh) và
  `--self-study-ai` qua; giao diện: lint, typecheck, build, `test:i18n`, `test:audit-labels`, `test:quality`, `test:routes`, `test:self-study`
  (13 bước, có chọn số câu, màn kết quả, combo, ảnh trên điện thoại), `test:learning-hub`, `test:proficiency`, ba bộ unit của kho câu hỏi.
- **Đang đỏ nhưng không do thay đổi này:** `test:security` (`braces-security.test.mjs`) và `test:coordinator` (chờ ô chọn Course trong hộp thoại lớp).
  Hai kịch bản này và các file chúng dùng không bị sửa; chưa kiểm tra trên bản sạch.

Lát 1 đến 3 làm được ngay, theo thứ tự nào cũng được. Lát 4 chờ nạp Gemini và cần người dùng đồng ý trước khi ghi vào kho chung.
Lát 0 nên chạy trước khi bắt đầu lát 1, để các lỗi không dồn chung với phần mới.

## 6. Kiểm thử

| Loại | Trường hợp |
|---|---|
| Unit | Kiểm tra `questionCount`; chọn 20 câu khi kho thiếu; thông báo `FewNewQuestions`; hàm tiến độ lên mức (lên, xuống, chạm trần, mới có 1 buổi); buổi làm lại câu sai (chỉ câu sai, toàn câu ôn, buổi của người khác, buổi chưa xong, không có câu sai); ngưỡng GĐ2 theo số câu |
| Native | Buổi 20 câu trên kho thật dựng trong test; làm lại câu sai không ghi dòng điểm và không đổi mức luyện; số câu lệnh tạo buổi không tăng với 5 câu |
| Frontend | typecheck, lint, build, `test:quality`, `test:i18n`; `test:self-study` thêm các bước chọn số câu, thông báo, combo, làm lại câu sai, màn kết quả trên điện thoại |
| Nội dung (lát 4) | Kiểm tra tự động (có tiếng Việt, không gọi chữ cái, không đổi đáp án), người dùng đọc toàn bộ 29 bản nháp trước khi duyệt |

## 7. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Buổi 15 đến 20 câu ở PreA1 và A1 gần như toàn câu ôn | Thông báo rõ khi bắt đầu; Q2 có thể chỉ mở 15 và 20 câu từ A2 |
| Buổi dài đến nhanh giới hạn soạn AI hằng ngày khi GĐ2 bật | Ngưỡng theo số câu; xem lại giới hạn sau khi chạy thật |
| Giải thích AI sai kiến thức | Kiểm tra tự động, người đọc toàn bộ, coordinator duyệt; đợt 1 chỉ 29 câu |
| Combo bỏ dở giữa chừng | Mỗi phần là một buổi độc lập; bỏ ở phần 2 vẫn giữ kết quả phần 1 |
| Nhiều thay đổi chưa commit dồn lại | Commit theo từng lát sau khi lát đó qua test, nếu người dùng đồng ý |

## 8. Quyết định cần chốt

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Combo làm thành hai buổi nối tiếp (không migration) | Có |
| Q2 | Cho chọn 15 và 20 câu ở mọi mức, hay chỉ từ A2 trở lên | Mọi mức, kèm thông báo khi thiếu câu mới |
| Q3 | Các lựa chọn số câu | 5, 10, 15, 20 |
| Q4 | Giải thích tiếng Việt: công cụ AI viết nháp và coordinator duyệt, hay người dùng tự sửa | Công cụ AI, đợt 1 chỉ 29 câu |
| Q5 | Giới hạn GĐ2 khi buổi dài hơn | Ngưỡng theo số câu, giữ 5 lượt soạn mỗi ngày và 30 nháp mỗi ô |
| Q6 | Buổi dài có nặng hơn trong hồ sơ không | Không, giữ như cũ |
| Q7 | Cảnh báo trong kiểm tra của kho khi giải thích không có tiếng Việt | Có, chỉ cảnh báo, chỉ cho kho tự học |
| Q8 | "Làm lại câu sai" có giới hạn số lần không | Không giới hạn, vì không tính điểm |

## 6. Sau lần chạy thật 2026-12-01: sửa cách tính mức và phương án A

**Lỗi đã sửa:** câu mức dưới (lấp chỗ khi mức hiện tại hết câu) từng được tính vào tiến độ lên mức và điểm hồ sơ. Nay một câu chỉ tính khi
mức của chính câu đó trùng mức của buổi (`SelfStudyScoring.Scores`, câu truy vấn trong `SelfStudyHistory.OverviewAsync`). Màn làm bài gắn
nhãn "Câu mức X · không tính điểm" cho câu như vậy. Lưu ý: mức luyện chỉ lệch tối đa một mức so với mức đã đo.

**Phương án A (người dùng chọn):**

| Quy tắc | Giá trị |
|---|---|
| Câu AI mỗi buổi Grammar/Vocabulary | khoảng 30% (5→2, 10→3, 15→5, 20→6), điểm yếu trước, kể cả khi kho còn câu |
| Kho hết câu đã duyệt ở mức này | thêm câu AI đúng mức, không lấy câu dễ hơn |
| Câu ôn | chỉ câu làm sai ở lần gần nhất, tối đa 10% (buổi 5 câu: không có); câu ôn cũ hơn chỉ khi không còn gì mới |
| Câu mức dưới | chỉ khi mức hiện tại không còn câu mới nào |
| Câu mức trên (thêm sau buổi 29) | khi mức hiện tại và mức dưới đều hết câu mới: tối đa 30% câu mới mức trên, rồi mới đến câu ôn cũ; không tính điểm |
| Câu AI đã qua cổng | tính vào tiến độ lên mức; không ghi điểm hồ sơ (chỉ câu đã duyệt) |
| Soạn trước | giữ sẵn câu AI cho hai buổi (`DraftBuffer` = 2 × phần AI); xong một việc thì tự kiểm tra và soạn tiếp nếu còn thiếu |
| Trần an toàn | 12 việc mỗi học sinh mỗi ngày (khoảng 68.000 token), 100 nháp chưa duyệt mỗi ô kỹ năng × mức |

Thứ tự hiển thị: câu điểm yếu, rồi câu đúng mức (AI và đã duyệt trộn lẫn), rồi câu mức dưới, câu ôn sau cùng.
Màn kết quả phân biệt "tính vào tiến độ lên mức và hồ sơ" với "chỉ tính vào tiến độ lên mức".

**Kiểm tra:** 4615/4615 unit test (thêm test cho từng quy tắc trên), native `--self-study` và `--self-study-ai` trên PostgreSQL 17 qua
(số câu lệnh không đổi: tạo buổi 12); giao diện typecheck, lint, build, i18n (46), quality, routes, `test:self-study` (13 bước) qua.
Đã commit trong `84d6a44c`; chưa chạy lại với Gemini thật sau thay đổi.

## 7. Tốc độ (2026-12-01)

Đo trên DB chung (`pg_stat_statements`): câu đọc kho tự học đã duyệt (`SelfStudyBank.QuestionsAsync`) mất trung bình 1,1 giây, tối đa
2,1 giây. Nó chạy mỗi lần tạo buổi và mỗi lần AI kiểm tra kho đệm; khi AI soạn nối tiếp liên tục, các lần trả lời của học sinh có lúc
chậm 2–5 giây (bình thường khoảng 0,6 giây).

- **Bản chép kho** (`SelfStudyBankCache`, đăng ký một lần cho mỗi tiến trình API): danh mục câu (mã, mức, nhãn; không có nội dung hay
  đáp án, không gửi xuống trình duyệt) giữ 60 giây. Tạo buổi kiểm tra lại các câu đã chọn bằng một truy vấn nhỏ theo mã
  (`SelfStudyBank.StillUsableAsync`); có câu đã bị gỡ hoặc thay thì bỏ bản chép, đọc lại và chọn lại. Câu mới duyệt xuất hiện chậm tối đa một phút.
- **AI soạn từ từ:** sau một việc có lưu câu, nghỉ 30 giây rồi mới kiểm tra lại (`FollowUpPause`), tối đa 3 việc nối tiếp
  (`MaxFollowUps`) sau mỗi lần học sinh bắt đầu hoặc kết thúc buổi.

Kiểm tra: 4622/4622 unit test; native `--self-study` (thêm bước kiểm tra truy vấn mới và bản chép trên PostgreSQL 17) và
`--self-study-ai` qua. Chưa đo lại thời gian trên DB chung sau thay đổi.
