# Tự học cá nhân hóa: kho tự học trước, AI bù khi thiếu

> Soạn ngày 2026-11-27. **Đã duyệt cùng ngày**, các quyết định ở mục 9 theo mặc định.
> **GĐ0, GĐ0b và GĐ1 xong ngày 2026-11-27, commit ngày 2026-11-30.** Migration `AddSelfStudy` đã áp vào DB chung và nằm trong `src`.
> **Cổng AI** đã đo cùng ngày, **chờ người soát 50 câu** rồi mới kết luận ngưỡng. GĐ2 trở đi chưa bắt đầu.
> Bảng ở mục 2 là hiện trạng **trước** GĐ0.
> **Sửa ngày 2026-11-27:** gộp mọi bài luyện Grammar, Vocabulary, Reading và ôn lỗi vào **một màn** (mục 4.5).
> Thay cho **bước 5 (WP5)** trong [`learning-companion-plan.md`](learning-companion-plan.md); phần sổ bằng chứng và bộ gợi ý của kế hoạch đó vẫn dùng.
> Số liệu hiện trạng lấy từ code và DB chung (chỉ đọc) lúc soạn. GĐ1 đã chạy thật cùng ngày (xem phần kết quả của GĐ1).

## 1. Tóm tắt

Học sinh bấm luyện tập, hệ thống xem hồ sơ rồi lấy câu trong **kho tự học**. Câu đã duyệt dùng trước. Không đủ thì dùng câu AI đã qua kiểm tra,
vẫn thiếu thì AI viết thêm. Câu AI đạt kiểm tra được **lưu thành bản nháp trong kho tự học**. Coordinator rảnh thì sửa, duyệt hoặc xóa;
**không bắt buộc** để học sinh được học. Kết quả làm bài được lưu lại.

```text
Hồ sơ (mức theo kỹ năng, điểm hay sai)
  -> 1. Câu đã duyệt, chưa làm
  -> 2. Câu AI nháp đã qua kiểm tra, chưa làm
  -> 3. AI viết thêm -> kiểm tra -> đạt thì lưu nháp
  -> 4. Vẫn thiếu: ôn lại câu đã duyệt làm lâu nhất
  -> Làm bài (server chấm) -> lưu kết quả -> cập nhật chuỗi ngày và hồ sơ
```

Phạm vi bản đầu: **Grammar, Vocabulary, Reading**. AI chỉ viết Grammar và Vocabulary; Reading dùng câu đã duyệt.

Học sinh chỉ có **một màn** để luyện chữ: được gợi ý bài hôm nay, tự đổi chủ đề nếu muốn, và ôn lỗi khi còn lỗi.

## 2. Hiện trạng đã kiểm tra (2026-11-27)

| Điều đã kiểm tra | Kết quả | Hệ quả cho thiết kế |
|---|---|---|
| Thẻ "Ngữ pháp & Từ vựng" | AI viết 5 câu, không kiểm tra, không lưu. Không dùng kho | Phải thay bằng luồng mới |
| Kho tự học (bank 5) | 455 câu đã duyệt dùng được: Grammar 173 nhóm, Vocabulary 158 nhóm, Reading 28 bài đọc (124 câu). Mỗi ô kỹ năng x mức có ít nhất 9 câu | Đủ để làm giai đoạn chỉ dùng kho. Reading ở PreA1 và B2 đến C2 chỉ có 10 câu mỗi mức (vài bài đọc), sẽ nhanh phải ôn lại |
| Nhãn điểm kiến thức | 399/455 câu có nhãn, 201 nhãn; 135 nhãn chỉ có 1 câu. Chỉ **15** nhãn trùng với nhãn của kho placement | Không suy được điểm yếu chi tiết từ placement ở bản đầu |
| Đường phát bài sẵn có (`study_sessions`, `delivery_blocks`) | Hàm `catalog_set_is_eligible` **chỉ nhận nhóm câu đã duyệt** | Câu nháp phải đi đường khác |
| Tạo câu nháp | Database cho tạo `Draft`. Code hiện chỉ cho coordinator lưu vào kho | Cần luồng lưu riêng cho hệ thống |
| Câu đi kèm trong bảng cũ `questions` | Được tạo với `IsActive = false`, `Private` | Câu nháp không lọt sang API tạo bài luyện cũ |
| Bộ kiểm tra AI của kho (`ICatalogAiReviewer`) | **Đã giải đề khi không thấy đáp án**, rồi mới phản biện lời giải thích; nhận nội dung chưa lưu | Dùng lại làm cổng kiểm tra, không viết mới |
| Bộ kiểm tra cấu trúc `PracticeQuestionValidator` | Chỉ test gọi; lời gọi mất khi gỡ DeepSeek (`d4e21962`) | Gắn lại ở giai đoạn 0 |
| Bản ghi kiểm tra `content_quality_checks` | Khi duyệt, kho chỉ dùng lại bản ghi có `policy_version = catalog-quality-v1` | Cổng tự học dùng `self-study-gate-v1` nên không lẫn |
| `content_jobs` | Màn lịch sử tài liệu chỉ lấy `Kind = CatalogDocument`; chưa thấy tiến trình nền nào đọc bảng này | Dùng được cho loại `SelfStudyAi` |
| Danh mục của coordinator | Hiện cả bản nháp; có lọc theo nguồn (`Manual`, `AI`, `Import`...) | Câu AI tự học sẽ **lẫn** với nháp AI của coordinator cho đến giai đoạn 4 |
| Bản nháp đang có trong kho tự học | 17 câu (16 nhập tài liệu, 1 AI), không thuộc luồng này | Không được phát mọi bản nháp |
| Sổ bằng chứng | Bằng chứng `Provisional` đổi điểm kỹ năng nhưng **không bao giờ đặt mức** | Tự học không làm đổi mức trong hồ sơ |
| Nhận xét năng lực AI | Dấu vân tay gồm `EvidenceCount` của kỹ năng | Mỗi buổi tự học sẽ làm AI viết lại nhận xét nếu không sửa |
| Bộ gợi ý (`GET api/student/self-study/recommendations`) | Có server, chưa có giao diện; `WeakDetails` đang để trống | Giai đoạn 1 làm giao diện và đổ điểm yếu vào |
| Chuỗi ngày học | Chỉ tính ở `GetStudentAiContextQuery` | Thêm buổi tự học vào một chỗ |
| Lối vào bài luyện chữ | 2 thẻ ở Learning Hub, vào cùng một màn có 2 tab, mỗi tab 3 nút con; tên thẻ và tên tab khác nhau | Gộp một màn (mục 4.5) |
| Ba cách ra đề từ lỗi | Chỉ khác một câu trong prompt; không có lỗi thì cả ba chuyển sang đề theo kỹ năng | Bỏ nút chọn, dùng kiểu kết hợp |
| Mở bài luyện lỗi, đổi cách ra đề | Đo trên trình duyệt (API giả): gửi **2** yêu cầu tạo đề; câu trả lời về sau thay đề đang làm | Sửa ở GĐ0b |
| Lỗi phát âm | Bị đưa vào bài trắc nghiệm chữ; trả lời đúng được tính tiến độ thuần thục | Sửa ở GĐ0b |

## 3. Quy tắc nghiệp vụ

### 3.1 Câu nào được phát

| Loại câu trong kho tự học | Phát? |
|---|---|
| Đã duyệt, đủ điều kiện (đúng bộ lọc `SelfStudyCatalog.UsableSets`) | Có, ưu tiên trước |
| Nháp AI thỏa **tất cả** điều kiện dưới đây | Có, gắn nhãn "AI tạo" |
| Mọi bản nháp khác | Không |

Nháp AI được phát khi: thuộc kho tự học; chưa bị xóa; `content_jobs.kind = SelfStudyAi`; có bản ghi `self-study-gate-v1` **đạt**
với dấu vân tay **trùng nội dung hiện tại**; chưa có báo lỗi đang mở. Hệ quả: coordinator **sửa** một câu thì câu đó tự ngừng được phát cho đến khi
được kiểm tra lại (giai đoạn 3) hoặc được duyệt. Coordinator **xóa** thì ngừng phát. Coordinator **duyệt** thì thành câu chính thức.

### 3.2 Mức luyện

- Lấy mức đã đo của kỹ năng (từ placement). Chưa đo: bắt đầu **A1**.
- Hai buổi gần nhất ở mức đang luyện đều đúng từ 80%: buổi sau lên một bậc. Đều đúng không quá 40%: xuống một bậc.
- Chỉ lệch tối đa **một bậc** so với mức đã đo (hoặc mức bắt đầu), và **không đổi mức trong hồ sơ**.
- Mức của một bài đọc lấy theo mức phổ biến nhất của các câu trong bài; bằng nhau thì lấy mức cao hơn.
- Các con số này là khởi điểm, chưa hiệu chuẩn; đặt chung một chỗ để sửa.

### 3.3 Chọn câu

- Grammar, Vocabulary: **5 câu** một buổi. Reading: **một bài đọc** cùng các câu của nó (3 hoặc 5).
- "Đã gặp" là đã từng được phát, tính theo nhóm gốc của câu (`family_id`), nên bản sửa của cùng một câu cũng là đã gặp.
- Thứ tự: đã duyệt đúng điểm yếu và đúng mức; đã duyệt đúng mức; nháp AI đúng điểm yếu rồi đúng mức; AI viết thêm.
- Khi chưa có AI (giai đoạn 1), AI lỗi, hoặc là Reading: dùng câu đã duyệt chưa gặp ở bậc thấp hơn liền kề; hết thì **ôn lại** câu đã duyệt làm lâu nhất, gắn nhãn "Ôn lại".
- Không có câu nào thì báo rõ là chưa có bài, không dùng dữ liệu giả.

**Điểm yếu** (bản đầu): nhãn mà học sinh đã trả lời từ 3 câu và đúng dưới 60% trong các buổi tự học (dùng lại ngưỡng của `RecommendationPolicy`).
Do nhiều nhãn chỉ có một câu, giai đoạn đầu phần lớn chỉ cá nhân hóa theo kỹ năng và mức. Lỗi từ luyện nói dùng bộ nhãn khác nên chưa ghép.

### 3.4 Tính kết quả

| Câu trả lời | Lưu lịch sử | Tính điểm vào sổ bằng chứng |
|---|---|---|
| Câu đã duyệt, gặp lần đầu | Có | Có |
| Câu đã duyệt, ôn lại | Có | Không (có thể đúng do nhớ) |
| Câu AI còn là nháp lúc phát (kể cả khi được duyệt sau đó) | Có | Không |

- Kết thúc buổi: nếu có từ **3** câu được tính, ghi một dòng `SelfStudy` / `Provisional` (trọng số 0,4 đã có sẵn); ít hơn nhưng có trả lời thì ghi `Engagement`.
  Khóa chống ghi trùng `selfstudy:{sessionId}`. Sau khi lưu mới gọi `LearningStateWriter.RefreshAsync`.
- Buổi bị bỏ dở không tính điểm.
- Mức trong hồ sơ **chỉ đổi qua placement** (và các nguồn `Final` khác như hiện nay).
- Buổi hoàn thành được tính là một ngày học. **Chưa** tính xu cá heo.
- Sửa dấu vân tay của nhận xét năng lực để riêng việc tăng số bằng chứng không gọi AI viết lại; đổi trạng thái kỹ năng thì vẫn viết lại.
  Nhận xét hiện chưa đọc bài tự học, nên viết lại chỉ vì số bằng chứng tăng không thêm thông tin. Cần có test cho trường hợp này.

### 3.5 Báo câu sai

- Học sinh báo được sau khi đã trả lời. Mỗi học sinh một lần cho mỗi câu, tối đa 10 lần một ngày.
- **Nháp AI:** ngừng phát ngay từ lần báo đầu. **Câu đã duyệt:** chỉ ghi nhận cho coordinator, không tự ẩn.

## 4. Thiết kế kỹ thuật

### 4.1 Một đường phát bài mới cho cả câu duyệt và câu nháp

Không dùng `study_sessions` / `delivery_blocks`: đường đó từ chối câu nháp, và giữ hai đường song song sẽ gấp đôi logic chấm và lịch sử.
Đổi lại, câu đã gặp được tính từ bảng mới, không ghi `student_content_exposures`. Placement dùng kho riêng nên không bị ảnh hưởng;
nếu **sau này** chuyển câu tự học sang placement thì phải tính cả lịch sử trong bảng mới để tránh lộ câu.

### 4.2 Bảng mới (một migration `AddSelfStudy`, gồm cả bảng báo lỗi để không phải migration lần hai)

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `self_study_sessions` | `student_id`, `skill`, `practice_level`, `focus_label_key`, `reason_code`, `passage_snapshot_json`, `status` (`InProgress`, `Completed`, `Abandoned`), `question_count`, `correct_count`, `created_at`, `updated_at`, `ended_at` | Một buổi `InProgress` cho mỗi học sinh và kỹ năng; `updated_at` chống ghi chồng |
| `self_study_items` | `session_id`, `position`, `question_version_id`, `family_id`, `source` (`Approved`, `AiDraft`), `is_review`, `detail_label`, `detail_label_key`, `snapshot_json` (câu, lựa chọn, đáp án, giải thích **đúng như lúc phát**), `selected_keys_json`, `is_correct`, `answered_at` | Duy nhất theo (`session_id`, `position`) và (`session_id`, `question_version_id`); khóa ngoại `RESTRICT` |
| `self_study_question_reports` | `item_id`, `student_id`, `question_version_id`, `reason`, `note`, `status` (`Open`, `Resolved`), `resolved_by`, `resolved_at` | Duy nhất theo (`student_id`, `question_version_id`) |

Phải lưu **bản chụp** vì bản nháp còn sửa tại chỗ được. Duyệt một nháp không đổi mã phiên bản của nó, nên lịch sử không đứt (cần test xác nhận).

### 4.3 API (`api/student/self-study`, chỉ vai trò Student, chỉ dữ liệu của chính mình)

| Endpoint | Việc |
|---|---|
| `GET recommendations` | Đã có. Thêm `openMistakeCount`: số lỗi chữ chưa thuần thục, không tính phát âm |
| `POST sessions` `{ skill?, detailLabel? }` | Tạo buổi, hoặc trả buổi đang dở của kỹ năng đó. Không trả đáp án |
| `GET sessions/{id}` | Xem lại buổi; đáp án chỉ có ở câu đã trả lời |
| `POST sessions/{id}/items/{itemId}/answer` | Server chấm **một lần**, trả đúng sai, đáp án, giải thích. Gửi lại cùng đáp án thì trả cùng kết quả |
| `POST sessions/{id}/complete` | Kết thúc (cũng tự kết thúc khi trả lời câu cuối) |
| `POST sessions/{id}/abandon` | Bỏ buổi dở, không tính điểm |
| `GET sessions?PageNumber&PageSize` | Lịch sử, phân trang theo hợp đồng chung |
| `POST items/{itemId}/report` | Báo câu sai |

Controller mỏng, handler CQRS qua `IApplicationDbContext`, validator FluentValidation. Có kiểm tra "bảng đã tồn tại chưa" như sổ bằng chứng:
code được gộp trước khi áp migration thì màn hình hiện trạng thái chưa khả dụng. Giữ số lượt gọi DB **cố định**, không tăng theo số câu.

### 4.4 AI viết và kiểm tra câu

**Đầu vào chỉ gồm:** kỹ năng, mức, nhãn (ưu tiên chọn trong danh sách nhãn đang có của kho để không sinh nhãn lung tung), số câu, danh sách câu cần tránh.

> **Không gửi** tên, mục tiêu học, lỗi riêng hay nhận xét của mentor. Câu tạo ra được **dùng chung** cho người khác và coordinator xem được.
> **Không gửi** nội dung kho placement làm ví dụ.
> Cá nhân hóa nằm ở việc **chọn** kỹ năng, mức, điểm yếu. Câu viết từ lỗi riêng vẫn thuộc "Luyện lỗi" và không lưu vào kho.

**Cổng kiểm tra** (viết nhiều hơn số cần để bù câu bị loại; hỏng bước nào thì loại):

1. Đủ cấu trúc: 4 lựa chọn khác nhau, đúng một đáp án, có giải thích tiếng Việt, đúng kỹ năng và mức yêu cầu; qua `PublicationErrors`.
2. Không trùng dấu vân tay với bất kỳ câu nào của **cả hai kho**, kể cả nháp; câu gần giống câu placement cũng loại.
3. `ICatalogAiReviewer`: loại nếu `AI_AMBIGUOUS_QUESTION`, `AI_ANSWER_DISAGREEMENT`, `AI_EXPLANATION_UNSUPPORTED`, `AI_CLASSIFICATION_MISMATCH`;
   `AI_LEVEL_DIFFERENCE` lệch từ **2 bậc** trở lên thì loại; mã lạ cũng loại.
4. Bộ kiểm tra không chạy được thì **không câu nào đạt**.

Giới hạn: người viết và người kiểm cùng là Gemini nên **có thể cùng sai**; cổng này không chứng minh đáp án đúng kiến thức.

**Lưu câu đạt** trong một transaction: câu đi kèm (`IsActive = false`), `question_families` (`None`), phiên bản `Draft` nguồn `AI`, lựa chọn,
nhóm một câu `Draft`, nhãn, `content_jobs` loại `SelfStudyAi` (ghi model và phiên bản prompt), bản ghi `self-study-gate-v1`.
**Không** tạo quyết định duyệt, **không** tắt trigger. Cột người tạo bắt buộc: ghi học sinh làm phát sinh lượt tạo, và giao diện phải hiện là
"Hệ thống tạo (tự học)", không như một người soạn.

**Chặn phình kho và chi phí:** tối đa 30 nháp AI chưa duyệt cho mỗi ô kỹ năng x mức; giới hạn số lượt tạo mỗi học sinh mỗi ngày (mặc định 5);
`POST sessions` dùng chính sách `AiGeneration`. Chạm giới hạn thì chuyển sang ôn lại.

### 4.5 Frontend

Feature mới `features/student/self-study`, route `/student/self-study` (đăng ký lazy trong `App.tsx`). Học sinh chỉ cần trả lời "hôm nay tôi luyện gì":

```text
Luyện ngữ pháp, từ vựng & đọc

  Gợi ý cho bạn: <kỹ năng>
  Vì: <lý do lấy từ hồ sơ>
  [ Bắt đầu ]

  Chọn chủ đề khác:  Ngữ pháp · Từ vựng · Đọc hiểu

  Bạn có <n> lỗi cần ôn  [ Ôn lỗi ]     (ẩn khi n = 0)
```

- Trang gồm thêm: màn làm bài, kết quả, lịch sử, nút báo câu sai. Có trạng thái tải, rỗng, lỗi, chưa khả dụng; i18n en/vi.
- **Learning Hub:** gộp hai thẻ "Luyện điểm yếu" và "Ngữ pháp & Từ vựng" thành **một** thẻ dẫn sang trang này. Nút gợi ý cũng dẫn vào đây.
- **Bỏ:** thanh hai tab, ba cách ra đề, mục "Grammar & Vocabulary", `AiSkillDrillView`. Địa chỉ cũ `?category=skill-drill` và `?category=workout` chuyển sang trang mới.
- **Ôn lỗi** vẫn do AI viết từ lỗi của riêng học sinh (API `workout/mistakes`, luôn kiểu kết hợp, gọi qua `useMistakeWorkout`). Không lưu vào kho,
  không vào bảng `self_study_*`, không tính điểm vào hồ sơ; tiến độ thuần thục của lỗi tính như hiện nay. Nút trong báo cáo luyện nói mở phần ôn của buổi đó.
- Khi không còn lỗi để ôn, API ôn lỗi **không** chuyển sang đề theo kỹ năng nữa mà màn hình báo đã hết lỗi. Sau đó bỏ API và bộ tạo đề theo kỹ năng cũ nếu không còn nơi gọi.
- **Phát âm** không vào trắc nghiệm; vẫn luyện ở phần sửa lỗi nói. Phần luyện nói không đổi.
- Liên kết luyện của Grammar, Vocabulary, Reading ở trang Hồ sơ năng lực trỏ sang trang này.
- Nghe, Nói, Từ vựng TOEIC, trò chơi: **giữ nguyên**.

## 5. Các giai đoạn

Cỡ việc là so sánh tương đối, **không phải ước lượng thời gian**.

### GĐ0. Chặn lỗi ở bản đang chạy (nhỏ, không migration)

- Gắn `PracticeQuestionValidator` cho cả đề theo kỹ năng và đề theo lỗi; hỏng thì tạo lại một lần, vẫn hỏng thì báo lỗi.
- Bỏ dòng "nhận xu và thức ăn" ở màn luyện; thêm giới hạn tần suất cho hai endpoint tạo đề.
- Hai lỗi giao diện (đề cũ còn khi đổi kỹ năng, nhãn lệch đề) chỉ sửa **nếu GĐ1 bị lùi**, vì màn đó sẽ được thay.

**Xong khi:** test chứng minh đề sai cấu trúc không tới học sinh.

**Kết quả (2026-11-27):** đã gắn kiểm tra và thử lại một lần cho cả hai loại đề; chữ "null" ở `mistakeId` được hiểu là không gắn lỗi;
hai endpoint tạo đề dùng chính sách `AiGeneration` (mặc định 15 lượt mỗi phút mỗi người dùng); bỏ khung hứa thưởng ở cả màn luyện kỹ năng và màn luyện lỗi
(khóa i18n `practice.sessionRewardDesc` còn trong `en.json`, `vi.json` vì hai file đang có thay đổi chưa commit khác).
4367/4367 test backend qua; typecheck, ESLint và Prettier của hai file đã sửa, `test:quality`, `test:learning-hub` qua.
Gọi Gemini thật 14 đề (dữ liệu học sinh giả): 14 đề được chấp nhận ngay lần đầu, mỗi đề 2,5 đến 3,7 giây.
Mẫu nhỏ này không đo tỷ lệ đề bị loại về lâu dài và **không** kiểm tra đáp án đúng kiến thức.
Hai lỗi giao diện chưa sửa, đúng như phạm vi trên.

### GĐ0b. Sửa hai lỗi tìm thấy khi phân tích màn luyện (nhỏ, không migration)

- Mỗi bộ đề chỉ gọi AI **một lần**; đề đang làm không bị thay; câu trả lời không chuyển sang đề khác.
- Lỗi phát âm không vào trắc nghiệm chữ, kể cả qua dòng điểm yếu trong prompt; câu trả lời trắc nghiệm không đổi tiến độ của lỗi phát âm.

**Kết quả (2026-11-27):** việc tạo đề từ lỗi chuyển về một chỗ (`hooks/useMistakeWorkout.ts`); mỗi bộ đề dùng một khóa React Query, đổi đề thì màn làm bài bắt đầu sạch.
Server lọc lỗi phát âm khi tạo đề, bỏ qua kết quả trắc nghiệm của lỗi phát âm, và bỏ dòng phát âm khỏi hai prompt tạo đề. Nút gợi ý ở Learning Hub chỉ dẫn vào
bài trắc nghiệm khi có lỗi chữ; chỉ còn lỗi phát âm thì dẫn sang luyện nói (dùng lại chuỗi dịch có sẵn).
Trước khi sửa, 5 test backend mới thất bại và kịch bản trình duyệt đếm được 2 yêu cầu. Sau khi sửa: 4373/4373 test backend qua; `test:learning-hub` qua với 6 bước mới
(chạy thêm một lượt trong React StrictMode cũng qua); typecheck, ESLint và Prettier của các file đã sửa, `test:quality`, build qua.
Chưa bấm thử bằng tài khoản học sinh với Gemini thật. Dữ liệu lỗi đã lưu trên DB chung không bị sửa.

### GĐ1. Tự học bằng câu đã duyệt, có lưu kết quả (lớn, có migration)

| Lát | Nội dung |
|---|---|
| 1.1 | Entity, cấu hình, migration `AddSelfStudy`, kiểm tra schema |
| 1.2 | Hàm thuần: mức luyện, chọn câu, tính điểm |
| 1.3 | Handler và API mục 4.3 (chưa có AI) |
| 1.4 | Sổ bằng chứng, chuỗi ngày, điểm yếu cho bộ gợi ý, dấu vân tay nhận xét năng lực |
| 1.5 | Màn gộp mục 4.5 (gồm ôn lỗi và `openMistakeCount`) và nút báo câu sai (với câu duyệt chỉ ghi nhận) |
| 1.6 | Test mục 6 |

**Xong khi:** học sinh nhận đúng câu theo kỹ năng và mức, đáp án không lộ trước, mỗi câu chấm một lần, xem lại được lịch sử, hồ sơ và chuỗi ngày cập nhật đúng mục 3.4.
GĐ1 tự nó đã dùng được; hạn chế là hết câu mới thì chỉ ôn lại.

**Kết quả (2026-11-27):**

- Đã làm đủ các lát 1.1 đến 1.6: 3 bảng, API mục 4.3, ghi sổ bằng chứng, chuỗi ngày, điểm yếu cho bộ gợi ý, màn gộp `/student/self-study`.
- Đã bỏ đề theo kỹ năng cũ ở cả giao diện lẫn server (`POST api/student/ai-practice/workout`, bộ tạo đề, prompt và `PracticeSkills`).
  Test của phần dùng chung được chuyển sang đề ôn lỗi; prompt ôn lỗi vẫn khớp nguyên văn bản đã ghim.
- Khác kế hoạch ban đầu:
  - `self_study_items` có thêm `detail_label`, `detail_label_key` để tính điểm yếu mà không phải đọc bản chụp.
  - Nhãn điểm kiến thức chỉ gửi về **sau khi** trả lời, vì gửi trước là gợi ý đáp án. Trọng tâm của buổi thì hiện ngay từ đầu.
  - Migration bật row level security và thu hồi quyền của các role công khai (`anon`, `authenticated`, `service_role`) trên 3 bảng mới,
    vì bảng câu có chứa đáp án.
  - API `abandon` có nhưng màn hình không có nút riêng: "Kết thúc phiên" gọi `complete`, chưa trả lời câu nào thì buổi tự đóng không tính.
  - Rời phần ôn lỗi rồi quay lại sẽ soạn **bộ mới** (thêm một lượt AI). Giữ bộ cũ thì có thể làm lại và tính tiến độ hai lần.
- Dấu vân tay nhận xét năng lực không còn gồm số bằng chứng. Hệ quả một lần: nhận xét đã lưu sẽ được AI viết lại một lượt.
- Migration `AddSelfStudy` (`20261127081333`) chỉ tạo 3 bảng mới. Được người dùng đồng ý, ngày 2026-11-27 đã áp vào DB chung:
  backup (`C:\Users\ASUS\helix-db-backups\helix-shared-20261127-before-self-study.dump`), diễn tập trên bản khôi phục khớp số dòng,
  thử một lần chạy phải bị từ chối, rồi chạy đúng file đó trong một transaction có kiểm tra trước và sau. Lịch sử 94 → 95, số bảng
  111 → 114, không bảng cũ nào đổi số dòng; `anon`, `authenticated`, `service_role` không có quyền nào trên 3 bảng mới.
- Số lượt gọi DB đo trên PostgreSQL 17 cục bộ: tạo buổi 12 câu lệnh, một câu trả lời 5, câu cuối 11, gợi ý hôm nay 9 (ngân sách 10).
- Kiểm tra backend sau khi đưa migration vào `src`: 4423/4423 qua. Bộ native đầy đủ đã chạy qua trên bản sao giống hệt.
- Kiểm tra giao diện: typecheck, lint, build, `test:quality`, `test:i18n`, `test:proficiency`, `test:routes`,
  `test:learning-hub` (19 bước) và `test:self-study` mới (11 bước, API giả) đều qua.
- Giao diện dựng lại theo thiết kế của màn luyện cũ (yêu cầu ngày 2026-11-27): thẻ câu hỏi bên trái, cột cá heo Phin bên phải
  (chuỗi ngày, điểm số, độ chính xác, mẹo). **Không** khôi phục hai tab, ba chế độ và ô hứa thưởng xu. Bài Reading để đoạn đọc
  cạnh câu hỏi; cột Phin chỉ nằm bên phải từ bề ngang 1536px, hẹp hơn thì nằm dưới. Sau thay đổi này typecheck, lint, build,
  `test:quality`, `test:i18n`, `test:proficiency`, `test:routes`, `test:learning-hub` (19 bước) và `test:self-study` (11 bước) đều qua.
- **Sau đó trong ngày, giao diện được làm thêm ngoài phiên soạn kế hoạch này** (file đổi trong khoảng 18:01 đến 20:54): màn chính
  tự học có thêm nhịp học tuần, số phiên đã làm, độ chính xác gần đây và mức từng kỹ năng; màn làm bài và ôn lỗi có thanh nút dính
  cuối thẻ và phím tắt; thanh mức CEFR ở trang hồ sơ năng lực được viết lại. Chạy lại lúc 20:57 đến 21:01 trên code đó: typecheck,
  lint, build, `test:quality`, `test:i18n`, `test:routes`, `test:proficiency` (11 bước), `test:learning-hub` (19 bước) và
  `test:self-study` (11 bước) đều qua.
- **Chạy thật (2026-11-27, 16:48 đến 16:53, một tài khoản học sinh, server của người dùng và DB chung):** 2 phiên Đọc hiểu,
  3 phiên Ngữ pháp (phiên thứ ba còn dở) và 2 bộ ôn lỗi bằng Gemini thật. Đối chiếu trên DB (chỉ đọc):
  - 25/25 câu đã duyệt, trùng kho về câu hỏi, đáp án và số lựa chọn, đều có giải thích; chấm lại từ lựa chọn đã lưu: 0 câu lệch.
  - Một câu ôn lại ở phiên Ngữ pháp thứ hai là đúng quy tắc: PreA1 chỉ có 9 câu, còn 4 câu chưa gặp. Nhãn "ôn lại" đúng cả 25 câu.
  - 4 phiên xong ghi đúng 4 dòng sổ `Provisional` (phiên có câu ôn lại chỉ tính 4 câu); trạng thái kỹ năng đã gồm đủ 37 dòng sổ.
    Mức đo từ placement không đổi; mức luyện Ngữ pháp tự lên A1 ở phiên thứ ba.
  - Log API từ lúc khởi động lại: mọi request tự học trả 200, không có lỗi; 5 cảnh báo, cảnh báo EF về tách truy vấn đã có từ bản trước.
  - Thời gian trên server (DB ở xa): tạo phiên trung vị 2,4 giây (tối đa 2,6), một câu trả lời 0,6 giây (tối đa 1,5), gợi ý 1,0 giây;
    một bộ ôn lỗi 4,6 và 5,0 giây.
  - Chưa thử: phiên Từ vựng, nút báo lỗi câu hỏi, kết thúc phiên sớm.
- **Chưa làm:** coordinator chưa có màn xem báo lỗi (GĐ4).

### Cổng AI. Đo trước khi làm GĐ2 (nhỏ, không ghi DB)

Chạy bộ viết thử và cổng kiểm tra bằng Gemini thật cho khoảng 100 câu Grammar và Vocabulary ở nhiều mức. Đo: **tỷ lệ đạt**, **thời gian chờ** từng bước, lượng gọi.
Bạn (nên có thêm một giáo viên) soát **50 câu đã đạt**.

**Ngưỡng đề xuất để đi tiếp:** không quá 2 trên 50 câu sai đáp án hoặc mơ hồ. Mẫu 50 câu chỉ cho biết sơ bộ.
Thời gian chờ chưa đo nên chưa đặt ngưỡng: bạn quyết khi có số. Không đạt thì chỉnh prompt rồi đo lại, hoặc dừng ở GĐ1.
Việc này tốn hạn mức Gemini, cần bạn đồng ý trước khi chạy. Có thể chạy song song với GĐ1.

**Kết quả đo (2026-11-27, gemini-3.1-flash-lite, 100 câu mỗi lượt, không ghi DB).** Công cụ: `backend/tools/Helix.SelfStudyAiGate`
(không nằm trong `Helix.slnx`). Dữ liệu và trang soát: `C:\Users\ASUS\helix-ai-gate\2026-11-27`.

| Lượt | Đạt | Ngữ pháp | Từ vựng |
|---|---|---|---|
| Prompt soạn v1, bộ kiểm tra như code hiện tại | 53/100 (40 câu không được chấm) | 20/50 | 33/50 |
| Prompt soạn v1, bọc lại mảng trần trong công cụ thử | 87/100 | 48/50 | 39/50 |
| Prompt soạn v2, bọc lại mảng trần | 96/100 | 47/50 | 49/50 |

- **Lỗi ở bộ kiểm tra AI của kho** (dùng cả khi coordinator duyệt câu; **đã sửa** ngày 2026-11-27, chưa thử lại với Gemini thật): gemini-3.1-flash-lite đôi khi trả mảng trần thay vì
  `{"solutions":[...]}`, nên cả lô báo `CATALOG_AI_INVALID_REVIEW`. Thử lại ở temperature 0 vẫn y hệt (8/8 lô lặp lại). `backend/.env`
  không có model dự phòng. Lượt v1 hỏng 8/20 lô; lượt v2 có 3 câu trả lời là mảng trần.
- **v1 → v2:** v1 dùng chung một hướng dẫn mức cho hai kỹ năng, dòng B1 chỉ toàn chủ điểm ngữ pháp, nên Từ vựng B1 chỉ đạt 3/10. v2 tách theo kỹ năng.
- **Thời gian mỗi lô 5 câu (v2):** soạn trung vị 2,8 s; kiểm tra 2,8 s; cả hai 5,8 s (p90 6,2 s; tối đa 6,6 s).
- **Lượng gọi (v2):** 60 request (20 soạn, 40 kiểm tra), 68.825 token vào, 28.581 token ra; không gặp giới hạn.
- Writer đặt đáp án đúng ở vị trí đầu 69/100 lần và không lần nào ở vị trí cuối, nên GĐ2 **phải xáo phương án**.
- 25 câu đạt bị bộ kiểm tra đề xuất lệch một mức; 2 câu gần trùng câu tự học đã có.
- **Chưa kết luận ngưỡng:** chờ người soát 50 câu (`soat-50-cau.html`). Claude đọc cả 96 câu và thấy khoảng 6 câu mơ hồ bị lọt
  (danh sách ở file riêng, mở sau khi soát), nên có khả năng chưa đạt ngưỡng 2/50.
- **2026-11-30:** trang soát đã được thử (chọn đáp án 48 câu, 42 trùng AI; 6 câu chọn khác là chọn để thử trang, người dùng xác nhận
  đáp án AI của 6 câu đó đúng). Chưa câu nào được ghi kết luận.

### GĐ2. AI bù khi thiếu, lưu nháp (lớn, dự kiến không thêm migration)

**Kế hoạch chi tiết (2026-11-30):** [self-study-stage2-plan.md](self-study-stage2-plan.md). Chỗ nào khác tóm tắt dưới đây thì theo file đó;
các điểm khác biệt đang chờ chốt ở mục 8 của file đó. **Đã đổi:** học sinh không chờ AI; câu được soạn trước khi hết, chạy nền (phần soạn sẵn
của GĐ3 chuyển lên GĐ2). Hai dòng "tạo ngay khi thiếu" và "màn chờ" dưới đây không còn áp dụng.

- Bộ viết câu mới (giao diện riêng và prompt có phiên bản; không sửa prompt đang có test so khớp), cổng kiểm tra, luồng lưu nháp, bộ lọc "nháp được phát".
- Giới hạn chi phí; báo lỗi thì ẩn nháp ngay; màn chờ nói rõ đang soạn câu, lỗi thì chuyển sang ôn lại.
- Bản đầu tạo **ngay khi thiếu** (học sinh chờ).
- **Lưu ý:** nháp mới sẽ xuất hiện trong danh mục coordinator và có thể bị duyệt hoặc xóa hàng loạt cùng các nháp khác.
- Có công tắc cấu hình để tắt phần AI; tắt thì còn đúng GĐ1.

**Xong khi:** test native chứng minh luồng lưu nháp qua được trigger thật, và một coordinator **duyệt được** một nháp AI bằng luồng duyệt hiện có.

### GĐ3. Soạn sẵn chạy nền (vừa; làm khi thời gian chờ gây khó chịu)

- Sau mỗi buổi, ô sắp hết câu chưa gặp thì xếp việc soạn thêm vào `content_jobs` (`Queued`, `lease_until`, khóa chống trùng) và thêm một tiến trình nền theo mẫu đang có.
- Kiểm tra lại nháp đã bị sửa.
- **Rủi ro:** nhiều máy phát triển cùng nối DB chung thì máy nào cũng có thể nhận việc, kể cả máy chạy code cũ; pool kết nối cũng nhỏ. Cần công tắc, mặc định tắt trên máy phát triển.

### GĐ4. Màn cho coordinator (vừa)

Bộ lọc "Câu AI tự học chờ duyệt" (lọc theo loại công việc, vì lọc nguồn `AI` hiện gộp cả nháp của coordinator), số lượt báo lỗi, đóng báo lỗi, hiện "Hệ thống tạo".
Duyệt vẫn dùng luồng hiện có, tức coordinator chạy kiểm tra của kho hoặc bỏ qua như hiện nay. Có thể làm song song với GĐ2.

### Thứ tự

```text
GĐ0 -> GĐ0b -> GĐ1 -> (Cổng AI đạt) -> GĐ2 -> GĐ3 (khi cần)

Cổng AI chạy song song với GĐ1 được.
GĐ4 làm từ khi có GĐ2.
```

## 6. Kiểm thử

| Loại | Nội dung |
|---|---|
| Unit (xUnit + Moq) | Mức luyện, thứ tự chọn câu, ôn lại, điểm yếu, mục 3.4, cổng kiểm tra (từng mã loại, bộ kiểm tra lỗi), điều kiện "nháp được phát", báo lỗi, quyền sở hữu buổi |
| Native PostgreSQL | Cả vòng đời; hai yêu cầu cùng tạo buổi; trả lời hai lần; ghi sổ đúng một lần; **lưu nháp qua trigger thật**; sửa nháp thì ngừng phát; coordinator duyệt nháp; đếm số lượt gọi DB |
| Hồi quy | Placement không lấy câu tự học; API luyện cũ không thấy nháp; xóa chương trình, lớp và dọn tài khoản nhập không vướng bảng mới |
| Frontend | typecheck, lint, quality, i18n, build; kịch bản trình duyệt mới `self-study.browser.mjs` (API giả lập) |

## 7. Migration, rủi ro, phối hợp

**Migration** (một lần, ở GĐ1): chỉ **viết** trong lúc làm; **áp** lên DB chung là một lần bạn duyệt riêng (sao lưu, diễn tập, một transaction có kiểm tra).
Tạo file migration trong `src` khi `dotnet watch` đang chạy sẽ làm API từ chối khởi động cho đến khi migration được áp; tôi sẽ báo trước.

| Rủi ro | Cách giảm |
|---|---|
| Câu AI sai đến tay học sinh | Cổng kiểm tra, Cổng AI, nhãn "AI tạo", báo lỗi ẩn ngay, không tính điểm |
| Mức của câu AI lệch | Không tính vào hồ sơ; loại khi bộ kiểm tra lệch từ 2 bậc |
| Chờ lâu hoặc hết hạn mức Gemini | Đo ở Cổng AI; dùng lại câu đã lưu; chuyển sang ôn lại; GĐ3 |
| Nháp AI làm rối danh mục coordinator | Giới hạn 30 mỗi ô, GĐ4 |
| Lộ câu placement | Không dùng làm đầu vào; chống trùng với cả hai kho |
| Điểm yếu chi tiết ít kích hoạt | Chấp nhận ở bản đầu; dày dần khi có thêm câu cùng nhãn |

| Phối hợp với | Việc |
|---|---|
| Người phụ trách luyện nói và sổ dùng chung (Đại) | Dòng `SelfStudy` trong sổ, chuỗi ngày, thay đổi ở Learning Hub |
## 8. Không nằm trong kế hoạch này

Thẻ lý thuyết "đọc rồi làm" (làm sau, dựa trên luồng này); Listening, Speaking, Writing, Pronunciation; AI viết bài đọc; xu cá heo;
chuyển câu tự học sang placement; lưu câu ôn lỗi vào kho hay tính chúng vào hồ sơ.

## 9. Quyết định đã chốt

**Chốt ngày 2026-11-27:** dùng toàn bộ mặc định dưới đây.

| # | Câu hỏi | Mặc định |
|---|---|---|
| Q1 | Câu AI đạt kiểm tra có phát ngay khi chưa ai duyệt không | Có, gắn nhãn (theo hướng đã trao đổi) |
| Q2 | Câu AI có tính điểm vào hồ sơ không | Không, chỉ lưu lịch sử và tính ngày học |
| Q3 | Báo lỗi một lần có ẩn nháp AI ngay không | Có |
| Q4 | Học sinh chưa làm placement bắt đầu ở mức nào | A1 |
| Q5 | Tự học có thưởng xu cá heo không | Chưa |
| Q6 | Giới hạn | 30 nháp mỗi ô; 5 lượt tạo mỗi học sinh mỗi ngày |
| Q7 | Cột người tạo của nháp AI | Học sinh làm phát sinh lượt tạo, hiển thị "Hệ thống tạo" |
| Q8 | Ngưỡng Cổng AI | Không quá 2 trên 50 câu lỗi |
| Q9 | Một hay hai chỗ luyện chữ | Một màn, gồm cả ôn lỗi (chốt sau khi phân tích màn hiện tại) |
