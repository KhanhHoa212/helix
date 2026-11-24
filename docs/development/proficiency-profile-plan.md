# Hồ sơ năng lực: nhận xét tổng quan của AI và gộp Hồ sơ học tập

> Trạng thái (2026-11-24): **PP1–PP3 đã làm, chưa commit** (xem mục 8). PP4–PP7 chưa làm. Dữ liệu hiện trạng đọc từ code và DB chung (chỉ đọc) cùng ngày.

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
