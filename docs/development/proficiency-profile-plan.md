# Hồ sơ năng lực: nhận xét tổng quan của AI và gộp Hồ sơ học tập

> Trạng thái (2026-11-24): **PP1–PP6 đã làm, chưa commit** (mục 8–10). Migration `AddProficiencySummariesAndDropOldProfileFields` đã nằm trong `src` (mục 10). Dữ liệu hiện trạng đọc từ code và DB chung (chỉ đọc) cùng ngày.

## 0. Mục tiêu

1. Trang **Hồ sơ năng lực** (`/student/proficiency`) có thêm phần **Nhận xét tổng quan**: tóm tắt điểm mạnh, điểm cần cải thiện và bước tiếp theo của học sinh. Mỗi ý phải dẫn được căn cứ. Hiện trang chỉ hiện mức CEFR.
2. Bỏ trang **Hồ sơ học tập** (`/student/learning-profile`) và hộp thoại bắt điền mỗi lần đăng nhập. Phần còn dùng được chuyển vào Hồ sơ năng lực.
3. Sửa các trường AI đang đọc nhưng không có ai ghi, để AI dùng đúng dữ liệu của học sinh.

**Đã chốt** theo đề xuất:
- giữ một ô mục tiêu học tập ngắn, tùy chọn, và nối vào AI;
- phần kỹ năng ưu tiên đặt trên Hồ sơ năng lực;
- bỏ ô tự đánh giá trình độ.

**Chưa chốt:** nơi lưu nhận xét (mục 6).

## 1. Hiện trạng

### 1.1 Dữ liệu AI dùng làm căn cứ

Mọi tính năng AI đọc `GetStudentAiContextQuery`:

| Trường | Nguồn | Thực tế |
|---|---|---|
| Mức và trạng thái từng kỹ năng, kỹ năng mạnh/yếu nhất | sổ bằng chứng `student_learning_evidence` → `StudentAiMemory.SkillMasteryJson` | chỉ placement ghi vào sổ (33 dòng, một nguồn). `CompanionEvidencePolicy` đã có trọng số cho luyện nói, nghe, dictation, Fix-it, bài tập, điểm mentor, nhưng chưa nguồn nào ghi |
| Kết quả placement gần nhất, mức đã xác nhận | `result_estimates`, `CurrentLevels` | có |
| `ActiveWeaknesses` (lỗi hay lặp) | luyện nói, tối đa 12 nhãn ngữ pháp | có |
| Nhận xét mentor gần nhất | `grades.feedback` của bài đã trả | có, chỉ phần chữ |
| Chuỗi ngày học | luyện nói, nghe, dictation | có |
| `LearningGoals`, `DeviceAvailability` | `StudentAiMemory.CoreProfileJson` | **không có code nào ghi**: prompt nhận danh sách rỗng |
| `EffectiveCefrLevel` / `EffectiveCourseLevel` | `StudentAiMemory` | **không có code nào ghi**: luôn A1/Beginner. Chế độ luyện nói có hướng dẫn (`AiCallPlan.IsGuided`) đọc trường này; đó là phần của Đại, chỉ báo lại |

Có hai nguồn chưa được tổng hợp:
- **Nhãn chủ đề câu hỏi** (`question_detail_labels`): 708 câu có nhãn như "Phrasal verbs", "Inversion", "Past perfect and past simple".
- **Nhận xét AI của từng bài placement** (`placement_result_feedback`): chỉ hiện trên trang kết quả của bài đó.

### 1.2 Hồ sơ học tập (`learning_profiles`)

| Trường | Ai dùng |
|---|---|
| `SelfAssessedLevel` | không ai |
| `LearningGoals` | không ai (không được chuyển sang bộ nhớ AI) |
| `TargetSkills` | gợi ý bài ở Trung tâm học tập (`RecommendationInputReader`) |
| `PreferredSchedule`, `DeviceAvailability` | không ai, cũng không có trên giao diện |
| `IsCompleted` | chỉ để quyết định có bật hộp thoại `StudentLearningProfileGate` hay không |

DB chung có 8 hồ sơ, cả 8 đã hoàn thành. Trang được liên kết từ menu (`AppShell`, 2 chỗ), `HomeRail`, `HomeTiles`, `MyCoursesPage` (2 chỗ), `ProfileSettingsPage`, và các kịch bản `browser-audit.mjs`, `render-previews.mjs`.

## 2. Gói việc

### PP1. Sửa nguồn dữ liệu AI (nhỏ, không migration)

- **Mục tiêu học tập:** `GetStudentAiContextQuery` đọc `LearningGoals` từ `learning_profiles`, tách thành các ý ngắn, thay cho `CoreProfileJson` đang rỗng.
- **Kỹ năng ưu tiên:** đưa vào ngữ cảnh AI dưới dạng tên kỹ năng (đọc như `RecommendationInputReader`).
- **Thiết bị:** bỏ `DeviceAvailability` khỏi ngữ cảnh, vì không có nguồn.
- **Không đụng** `EffectiveCefrLevel` (phần luyện nói); ghi vào mục rủi ro để báo Đại.
- **Kiểm tra:** unit test cho handler (mock DbSet), gồm ca có và không có hồ sơ.

### PP2. Gộp Hồ sơ học tập vào Hồ sơ năng lực

**Frontend**
- Thêm khối **"Mục tiêu của bạn"** trên `ProficiencyProfilePage`, nằm cạnh hoặc dưới thẻ mức hiện tại, gồm:
  - các ô chọn **kỹ năng ưu tiên**;
  - một ô **mục tiêu**, tối đa 300 ký tự, tùy chọn.
- Lưu qua `learningProfilesApi` (PUT `/LearningProfiles/me`) bằng `useMutation`, rồi làm mới dữ liệu gợi ý của Trung tâm học tập.
- Xóa `LearningProfilePage`, `LearningProfileDialog` và `StudentLearningProfileGate` (gỡ khỏi `AppShell`).
- Route `/student/learning-profile` chuyển hướng sang `/student/proficiency`, để liên kết cũ và dấu trang vẫn dùng được.
- Sửa 7 liên kết: menu, HomeRail, HomeTiles, MyCoursesPage, ProfileSettingsPage. Mục menu trỏ về Hồ sơ năng lực, hoặc bỏ nếu đã có mục đó.
- Xóa khóa i18n không còn dùng, thêm khóa mới (vi/en).
- Cập nhật `browser-audit.mjs` và `render-previews.mjs`.

**Backend**
- `UpdateProfileCommand` nhận `LearningGoals` và `TargetSkills`. Các trường cũ giữ nguyên trong hợp đồng nhưng không bắt buộc, để client cũ không lỗi.
- `IsCompleted` không còn chặn gì.
- Giữ nguyên các cột trong DB, không migration.

### PP3. Gói bằng chứng (hệ thống tự tính, không dùng AI)

Một lớp `ProficiencyEvidenceBuilder` (Application) tạo cho mỗi học sinh một gói bằng chứng có mã (E1, E2…):

| Nhóm | Nội dung | Ngưỡng |
|---|---|---|
| Kỹ năng | mức, độ chắc chắn, số bằng chứng, ngày gần nhất (từ `LearningStateReader`) | kỹ năng chưa có mức thì ghi "chưa đủ dữ liệu" |
| Chủ đề | tỷ lệ đúng theo nhãn chủ đề trên các câu trả lời placement của tối đa 3 bài gần nhất, tách theo kỹ năng | ít nhất 3 câu cho một chủ đề. Mạnh: từ 80% trở lên; yếu: từ 40% trở xuống. Các ngưỡng này cần thống nhất. Bỏ nhãn chung chung như "Detail" |
| Luyện nói | các nhãn `ActiveWeaknesses` (chỉ đọc) | tối đa 5 |
| Mentor | nhận xét gần nhất (cắt ngắn), ngày | trong 60 ngày |
| Hoạt động | số bài placement, số buổi luyện nói/nghe/dictation trong 30 ngày | — |

- **Dấu vân tay:** SHA-256 của gói đã chuẩn hóa, dùng để biết khi nào cần tạo lại nhận xét.
- **Quyền riêng tư:** không gửi tên, email hay id cho AI; chỉ gửi số liệu đã tổng hợp và nhãn.
- **Đủ bằng chứng:** ít nhất một bài placement có kết quả. Chưa đủ thì không gọi AI.
- **Kiểm tra:** unit test cho ngưỡng, nhãn bị bỏ, thứ tự ổn định và dấu vân tay.

### PP4. AI viết nhận xét

- Thêm `IProficiencySummaryGenerator` (Application), phần thực thi ở Infrastructure, dùng Gemini như `IPlacementFeedbackGenerator`. Prompt có phiên bản.
- **Đầu ra JSON:** `summary` (2–3 câu); `strengths`, `improvements` (mỗi loại tối đa 3, mỗi ý có `evidenceIds`); `nextSteps` (tối đa 3).
- **Chặn lỗi:**
  - ý không có mã bằng chứng hợp lệ thì bị loại;
  - con số trong câu phải có trong gói bằng chứng;
  - lọc từ ngữ nội bộ, dùng chung `PlacementFeedbackText.Clean`.
  - Kết quả hỏng thì hỏi lại một lần; vẫn hỏng thì dùng **bản dự phòng do hệ thống tự viết** từ gói (ví dụ "Bạn làm tốt nhất ở Đọc hiểu (B1); cần luyện thêm Phrasal verbs (1/4 câu đúng)").
- **Ngôn ngữ:** vi và en, tạo riêng theo yêu cầu.

### PP5. Lưu trữ và API

- **Lưu:** mỗi học sinh, mỗi ngôn ngữ một bản ghi gồm dấu vân tay, phiên bản prompt, trạng thái (`Generating`/`Completed`/`Failed`), nội dung JSON, model, mã lỗi và hạn giữ chỗ (lease). Dùng cách giữ chỗ giống `placement_result_feedback`, để hai yêu cầu cùng lúc không gọi AI hai lần. Chọn nơi lưu: mục 6.
- **API:**
  - `GET /api/students/me/proficiency-summary?language=vi`: trả bản đã có nếu dấu vân tay còn khớp; nếu không, trả trạng thái "cũ" kèm bản dự phòng.
  - `POST` cùng đường dẫn: tạo bản mới. Chỉ tạo khi dấu vân tay đổi, nên không tốn lượt AI khi học sinh tải lại trang.
  - Chỉ học sinh xem được của mình. Coordinator xem ở trang học sinh: ngoài phạm vi.
- **Kiểm tra:** test handler (giữ chỗ, cache theo dấu vân tay, lỗi AI); kịch bản native nếu dùng bảng mới.

### PP6. Giao diện thẻ "Nhận xét tổng quan"

- **Vị trí:** ngay dưới thẻ "Mức hiện tại", trên phần "Kỹ năng".
- **Nội dung:** một đoạn tóm tắt, hai cột "Điểm mạnh" và "Cần cải thiện", rồi "Bước tiếp theo". Mỗi ý có nhãn nguồn, ví dụ "Bài kiểm tra 24/11" hoặc "Luyện nói".
- **Trạng thái:**
  - đang tạo: khung chờ, bản dự phòng hiện ngay;
  - sẵn sàng;
  - chưa đủ bằng chứng: lời mời làm bài kiểm tra;
  - lỗi: bản dự phòng kèm nút thử lại.
- **Ghi chú:** dòng nhỏ "Nhận xét do AI viết từ X bài kiểm tra và Y buổi luyện; cập nhật khi có kết quả mới".
- **Responsive:** EN/VI trên mobile và desktop, theo mẫu trong `frontend.md`.
- **Kiểm tra:** kịch bản trình duyệt mới `proficiency.browser.mjs` với API giả lập, gồm 4 trạng thái và khối Mục tiêu.

### PP7. Tài liệu và dọn dẹp

- Cập nhật `docs/architecture/current-state.md` và tài liệu hướng dẫn người dùng (Report 6, mục Hồ sơ năng lực, nếu thuộc phần của bạn).
- Ghi kết quả kiểm tra vào tài liệu này.

## 3. Thứ tự và phụ thuộc

| Bước | Gói | Phụ thuộc | Ước lượng |
|---|---|---|---|
| 1 | PP1 | — | nhỏ |
| 2 | PP2 | PP1 (cùng nguồn mục tiêu) | vừa |
| 3 | PP3 | — (song song với PP2) | vừa |
| 4 | PP5 lưu trữ | quyết định mục 6; nếu dùng bảng mới thì cần migration trên DB chung | vừa |
| 5 | PP4 | PP3 | vừa |
| 6 | PP6 | PP4, PP5 | vừa |
| 7 | PP7, kiểm tra toàn bộ | tất cả | nhỏ |

Mỗi bước dừng để chạy kiểm tra. Theo quy ước hiện tại, chỉ commit khi bạn đồng ý.

## 4. Kiểm tra

- **Backend:**
  - unit test cho PP1, PP3, PP4 (chặn lỗi, bản dự phòng), PP5;
  - chạy lại `dotnet test` toàn bộ;
  - nếu thêm bảng thì chạy kịch bản native trên PostgreSQL tạm và kiểm tra migration bằng `has-pending-model-changes`.
- **Frontend:** `typecheck`, `lint`, `build`, test i18n, `test:routes` (chuyển hướng route cũ), kịch bản trình duyệt mới và các kịch bản `learning-hub`, `adaptive-placement`.
- **Thử thật:** với một tài khoản học sinh đã có bài placement: xem nhận xét vi/en, tải lại trang không tạo lại, làm bài mới thì nhận xét đổi.

## 5. Rủi ro

- **Bằng chứng còn mỏng:** sổ bằng chứng mới có placement, nên nhận xét sẽ dựa chủ yếu vào bài kiểm tra và lỗi luyện nói. Ghi thêm nguồn vào sổ là việc tiếp theo (mục 7).
- **Phần của đồng đội:** luyện nói và `EffectiveCefrLevel` (Đại) chỉ đọc, không sửa.
- **Chi phí AI:** chỉ tạo khi bằng chứng đổi; mỗi học sinh chỉ tạo lại sau một bài kiểm tra hoặc khi lỗi luyện nói thay đổi.
- **Độ đúng của nhận xét:** con số và chủ đề lấy từ gói bằng chứng, AI chỉ diễn đạt. Ý không có căn cứ bị loại.
- **Migration** (nếu chọn bảng mới): theo quy trình DB chung (sao lưu, chạy thử, một giao dịch có kiểm tra) và cần bạn cho phép.

## 6. Quyết định còn mở: lưu nhận xét ở đâu

| Cách | Ưu | Nhược |
|---|---|---|
| **Bảng mới `student_proficiency_summaries` (khuyên dùng)** | rõ ràng, giữ chỗ an toàn như `placement_result_feedback`, có thể lưu lịch sử | cần migration trên DB chung; API khởi động lại sẽ chặn cho đến khi migration được áp dụng |
| `StudentAiMemory.CoreProfileJson` (sau PP1 không còn ai đọc) | không cần migration | khối JSON dùng chung, khó giữ chỗ khi hai yêu cầu chạy cùng lúc, tên trường gây hiểu nhầm |
| ~~`LearningMemoryJson`~~ (đề xuất trước đây, **đã bỏ**) | — | code luyện nói đọc và ghi lại nguyên khối (`LearningMemoryPayload`), nên có thể xóa mất nhận xét |

## 7. Ngoài phạm vi (việc tiếp theo)

- Ghi kết quả luyện nghe, dictation, điểm mentor (và luyện nói, nếu Đại đồng ý) vào sổ bằng chứng, để mức từng kỹ năng và nhận xét không chỉ dựa vào placement.
- Coordinator xem nhận xét của học sinh.
- Lịch sử nhận xét theo thời gian.

## 8. Kết quả PP1–PP3 (2026-11-24, chưa commit)

**PP1: dữ liệu AI**
- `GetStudentAiContextQuery` đọc mục tiêu từ `learning_profiles.LearningGoals`: mỗi dòng một ý, bỏ trùng, tối đa 5 ý, mỗi ý tối đa 150 ký tự (`StudentProfile/LearningProfileText.cs`).
- Không có mục tiêu thì vẫn dùng `CoreProfileJson` như trước.
- Thêm trường `TargetSkills` vào ngữ cảnh (tên kỹ năng). Chưa prompt nào đọc trường này.
- Prompt luyện nói (`GeminiPersonalizationService`) vốn đã đọc `LearningGoals`, nên từ giờ sẽ nhận mục tiêu thật thay cho danh sách rỗng. Code luyện nói không sửa.
- `DeviceAvailability` giữ nguyên trong hợp đồng: frontend và khoảng 10 test đang dùng, prompt không đọc.

**PP2: gộp vào Hồ sơ năng lực**
- Thêm `LearningGoalsCard` trên `ProficiencyProfilePage`, gồm:
  - kỹ năng ưu tiên: chỉ 7 kỹ năng đơn, không có khu vực gộp;
  - mục tiêu: các mẫu gợi ý có sẵn (phần chọn kịch bản luyện nói vẫn dựa vào chúng) cùng ô tự do 1000 ký tự.
- Đã xóa `LearningProfilePage`, `LearningProfileDialog` và `StudentLearningProfileGate`.
- `/student/learning-profile` chuyển hướng sang `/student/proficiency`. Các liên kết trong menu, Home, MyCourses, Sessions, AiContextPopover và trang Tài khoản đã trỏ sang trang mới, nhãn đổi thành "Hồ sơ năng lực".
- Backend:
  - `TargetSkills` không còn bắt buộc (0–10 mục);
  - yêu cầu không gửi `SelfAssessedLevel`/`DeviceAvailability` thì giữ giá trị cũ;
  - `IsCompleted` = true khi đã lưu.
- Không có migration.

**PP3: gói bằng chứng** (`Features/ProficiencySummary`)
- `ProficiencyEvidenceRules.Build` là hàm thuần, không đọc DB; `ProficiencyEvidenceReader.ReadAsync` đọc DB.
- Mã bằng chứng ổn định: `skill:`, `band:`, `topic:`, `speaking:n`, `mentor`.
- **Ngưỡng đã chốt sau khi xem dữ liệu thật:**
  - chỉ khoảng 1/3 câu trả lời có nhãn chủ đề, và mỗi học sinh chỉ có 2–4 chủ đề đạt từ 3 câu trở lên;
  - vì vậy thêm nhóm "tỷ lệ đúng theo mức câu hỏi của từng kỹ năng" (từ 2 câu), là căn cứ chắc hơn;
  - chủ đề lấy phần nhãn trước dấu ":", cần ít nhất 3 câu;
  - **giữ** nhãn "Detail" ở Reading, vì đó là gần như toàn bộ nhãn của kỹ năng này (161 câu) và vẫn là một dạng câu có nghĩa.
- Dấu vân tay không tính số buổi luyện trong 30 ngày (con số này đổi mỗi ngày) và không tính độ tin cậy (được tính lại khi dựng lại trạng thái).

**Kiểm tra**
- **Backend:**
  - `dotnet test`: 4270/4270 qua;
  - test mới: gói bằng chứng (7), lưu hồ sơ (2), ngữ cảnh AI (2), validator (2);
  - kịch bản native PostgreSQL qua: lớp đọc bằng chứng chạy đúng SQL thật (28 câu trả lời, 10 mức câu hỏi, 3 chủ đề với học sinh giỏi).
- **Frontend:**
  - `typecheck` và ESLint qua;
  - Prettier sạch cho các file vốn sạch; `ProficiencyProfilePage` và `SessionsPage` đã không sạch từ HEAD nên không định dạng lại;
  - `proficiency.browser.mjs`: 9/9 qua, có bước mới cho khối mục tiêu và chuyển hướng route cũ;
  - test i18n: 45/46 (ca `ClassEditorDialog` đã lỗi từ trước). Có lúc chạy ra 18 ca lỗi "useContext null", nhưng chạy lại không gặp nữa.

## 9. Kết quả PP4–PP6 (2026-11-24, chưa commit)

**Lưu trữ:** chọn bảng mới `student_proficiency_summaries` theo hướng ban đầu.
- Cột: `student_id` (FK users, cascade), `language` (en/vi), `status` (Generating/Completed/Failed), `prompt_version`, `evidence_fingerprint`, `summary_json` (jsonb), `model`, `error_code`, `lease_until`, `finished_at`, `created_at`, `updated_at` (token chống ghi đè).
- Unique `(student_id, language)`; check constraint cho language và status.
- Mỗi học sinh, mỗi ngôn ngữ một dòng; viết lại thì ghi đè, không giữ lịch sử.

**Migration `AddStudentProficiencySummaries`:**
- Chỉ tạo đúng bảng này.
- **Chưa đưa vào `src`**, vì `dotnet watch` đang chạy: API sẽ không khởi động (`DATABASE_SHARED_UPGRADE_REQUIRED`) cho đến khi DB chung được nâng cấp.
- Ba file (migration, Designer, snapshot) nằm trong scratchpad của phiên, thư mục `proficiency-migration/`.
- Khi chưa có migration trong `src`, 6 unit test kiểm tra model khớp snapshot sẽ lỗi. Đó là trạng thái tạm thời.

**Khi bảng chưa có:** `HasProficiencySummarySchemaAsync` trả false, API trả `Unavailable`, thẻ hiện "chưa được bật trên máy chủ". Không có gì hỏng.

**AI (PP4):**
- `ProficiencySummaryPrompt` (Application) dùng chung cho DeepSeek và Gemini, theo `Ai:Provider` như nhận xét placement.
- `Accept` (chạy trong handler):
  - bỏ ý không có mã bằng chứng hợp lệ, trừ bước tiếp theo;
  - bỏ "điểm mạnh" dựa vào chủ đề phần lớn sai, và ngược lại;
  - xóa mã bằng chứng lọt vào câu;
  - từ chối cả câu trả lời nếu có số "a/b" không có trong bằng chứng, có phần trăm, hoặc có từ nội bộ.
- Sai thì hỏi lại một lần; vẫn sai thì lưu Failed.

**API (PP5):**
- `GET /api/student/proficiency-summary?language=vi|en`: không gọi AI. Trạng thái: Unavailable, NotEnoughEvidence, Missing, Stale, Generating, Ready hoặc Failed.
- `POST` cùng đường dẫn (giới hạn tần suất `AiGeneration`): chỉ viết khi Missing, Stale hoặc Failed.
- Kèm theo luôn có `fallback` (điểm mạnh/yếu hệ thống tự chọn) và `basis` (số bài kiểm tra, số lượt luyện tập 30 ngày).

**Giao diện (PP6):** `ProficiencySummaryCard` nằm dưới thẻ mức hiện tại.
- Khi thiếu hoặc cũ thì tự gọi POST một lần mỗi lượt vào trang.
- Khi đang có yêu cầu khác viết thì hỏi lại mỗi 4 giây.
- Mỗi ý có nhãn nguồn: Bài kiểm tra, Luyện nói hoặc Nhận xét của giáo viên.
- Khi Failed thì hiện phần hệ thống tự chọn cùng nút "Thử viết lại".
- Khi chưa có bài kiểm tra thì ẩn thẻ.

**Kiểm tra:**
- **Bản sao backend có migration:** `dotnet test` 4286/4286. Kịch bản native PostgreSQL qua: nhận xét lưu một lần, yêu cầu lặp lại không gọi AI, hai yêu cầu cùng lúc chỉ gọi AI 1 lần, DB từ chối dòng trùng và trạng thái lạ.
- **`src` (chưa có migration):** 4280/4286, 6 ca lỗi đều là kiểm tra snapshot.
- **Frontend:**
  - typecheck và ESLint qua; test i18n 46/46;
  - `proficiency.browser.mjs` 11/11, gồm hai bước mới: tự viết rồi hiển thị nguồn, không gọi lại khi đã có; lỗi thì hiện phần hệ thống tự chọn và nút thử lại.

**Chưa thử:** gọi AI thật (DeepSeek/Gemini). Việc này cần migration trên DB chung và tài khoản học sinh thật.

**Còn lại (PP7):**
1. Đưa migration vào `src` (khi dừng `dotnet watch` hoặc chấp nhận API dừng đến lúc DB được nâng cấp).
2. Áp dụng lên DB chung theo quy trình sao lưu, chạy thử, một giao dịch có kiểm tra (cần bạn đồng ý).
3. Thử thật trên trình duyệt.
4. Cập nhật `docs/architecture/current-state.md`.

## 10. Migration cuối cùng và dọn schema (2026-11-24)

Theo quyết định của người dùng, migration `20261124073612_AddProficiencySummariesAndDropOldProfileFields` làm các việc sau.
- **Tạo** bảng `student_proficiency_summaries`.
- **Xóa** 4 cột của `learning_profiles`: `SelfAssessedLevel`, `DeviceAvailability`, `PreferredSchedule`, `IsCompleted`.
  - Kèm theo, xóa 3 API tra cứu `GET /api/lookups/learning-levels|device-options|schedule-options` và `LearningProfileLookups`.
  - `UpdateProfileCommand` chỉ còn `(LearningGoals, TargetSkills)`; `LearningProfileDto` chỉ còn Id, StudentId, LearningGoals, TargetSkills.
- **Xóa** bảng `monitoring_reports`, viết tay vì entity đã bị gỡ khỏi model từ trước nên EF không tự sinh. `Down` tạo lại bảng nhưng không khôi phục dữ liệu. Ba khóa tệp của 2 dòng cũ trên R2 không bị xóa.
- **Giữ** cột `student_ai_memories.CoreProfileJson` (ngừng đọc). Lý do: cột nằm trong hợp đồng tương thích `RetainedMigrationHistory.SchemaGuard` và bảng dùng chung với luyện nói. Chỉ xóa sau khi mọi nhánh đã merge.
- **Không đụng** 6 bảng lịch sử AI được giữ lại có chủ đích, cũng như `google_calendar_connections` và 2 migration Google Calendar của đồng đội.

**Hệ quả với các nhánh khác:** nhánh nào chưa merge thì vẫn ánh xạ 4 cột đã xóa, nên truy vấn `learning_profiles` sẽ lỗi cho tới khi merge. Người dùng đã chấp nhận.

## 11. Nhận xét kiểu người hướng dẫn, chạy bằng Gemini (2026-11-24, chưa commit)

**Vấn đề của bản đầu:**
- AI chỉ nhận bảng đếm số câu đúng, nên câu văn thường kiểu "đúng 4/4", nghe như chấm bài thay vì đánh giá năng lực.
- Ba danh sách phẳng trộn lẫn các kỹ năng với nhau.
- Nhãn "Bài kiểm tra" lặp lại ở mọi ý.

**Thay đổi:**
- **Gói bằng chứng:**
  - Thêm `Items`: với mỗi kỹ năng, tối đa 6 câu sai và 3 câu đúng của các bài gần nhất, gồm câu hỏi, đáp án học sinh chọn, đáp án đúng và chủ đề. Lấy từ `delivery_responses.response_payload_json` và `question_version_options`.
  - Thêm `Verdict` cho từng kỹ năng, **do hệ thống tự quyết**: Strong (mức cao nhất), NeedsWork (mức thấp nhất, khi các kỹ năng lệch nhau từ 1 mức trở lên), OnTrack, NotEnoughEvidence.
- **Prompt v2** (`proficiency-summary-v2`): AI đóng vai người hướng dẫn, nhận xét năng lực chứ không nhận xét bài làm. Từ câu sai, nó suy ra điểm ngôn ngữ cụ thể (ví dụ thì quá khứ hoàn thành, collocation "make a decision").
- **Đầu ra mới:** `headline`, `overview`, `skills[]` (mỗi kỹ năng có `canDo`, `workOn`, `nextGoal`, `evidenceIds`), `nextSteps[]` (kèm kỹ năng), `encouragement`.
- **`Accept`:**
  - bỏ phần đánh giá kỹ năng không trích bằng chứng của đúng kỹ năng đó;
  - từ chối cả câu trả lời nếu có điểm số dưới mọi dạng ("3/4", "3 trên 4", "3 out of 4"), phần trăm, số thứ tự câu hỏi, hoặc từ nội bộ.
- **Trả về cho trang:** mức và nhận định lấy từ bằng chứng hiện tại, không lấy từ AI. Kèm `skillBasis` để hiện dòng "căn cứ": số câu theo mức và chủ đề, nơi duy nhất còn hiện con số.
- **Gemini:**
  - Khóa cấu hình mới `Ai:ProficiencyProvider`, mặc định Gemini; `Ai:Provider` của ngân hàng câu hỏi giữ nguyên.
  - `GeminiOptions`: `ProficiencyModel=gemini-3.8-flash`, `ProficiencyFallbackModel=gemini-3.5-flash`, `ProficiencyThinkingLevel=low`, `ProficiencyTimeoutSeconds=45`.
  - Dùng `responseSchema` của Gemini, giới hạn tên kỹ năng trong số kỹ năng được đánh giá.
- **Giao diện:**
  - Thẻ tổng quan chỉ còn headline, đoạn tổng quan, nhãn "Thế mạnh" và "Ưu tiên", bước tiếp theo (có nút luyện tập) và lời động viên.
  - Đánh giá từng kỹ năng nằm trong thẻ kỹ năng: nhãn nhận định, "Bạn làm được", "Cần cải thiện", "Mục tiêu tiếp theo", và phần "Căn cứ đánh giá" có thể mở ra.
- **Nhận xét đã lưu theo prompt v1** sẽ không hiện nữa và được viết lại tự động khi học sinh mở trang.

**Đo model** (cùng một prompt dựng từ học sinh giả lập, câu hỏi do người viết tự đặt, không có dữ liệu thật; mỗi model chạy 2 lần, cả 8 lần đều đúng cấu trúc JSON):

| Model | Thời gian | Nhận xét |
|---|---|---|
| gemini-3.1-flash-lite | 3,7–4,6 s | chung chung |
| gemini-3.5-flash-lite | 3,3 s | chép lại nguyên câu |
| gemini-3.5-flash, thinking mặc định / thấp | 18–20 s / 7 s | cụ thể |
| **gemini-3.8-flash, thinking thấp** | **11–12 s** | **cụ thể nhất, nhận ra cả thói quen đọc lướt** |
| gemini-3.8-flash, thinking mặc định | 25–31 s | không hơn bản thấp |

**Kiểm tra:**
- **Backend:** `dotnet test` 4291/4291; kịch bản native PostgreSQL qua, gồm truy vấn đọc câu hỏi và đáp án.
- **Frontend:** typecheck, ESLint, build qua; `proficiency.browser.mjs` qua hết, có kiểm tra đánh giá nằm trong thẻ kỹ năng; test i18n 46/46. Có những lần chạy ra 18 ca lỗi "useContext null", chạy lại với cùng file thì hết.
