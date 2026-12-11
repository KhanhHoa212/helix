# Trợ lý AI học vụ (tạo chương trình, khóa học và lớp): thiết kế

> **Mở rộng tra cứu (2026-12-10):** tra cứu thông tin một lớp và lịch dạy, giờ rảnh của một mentor nằm trong
> `docs/development/academic-assistant-lookup-design.md`.

> **Gộp tài liệu (2026-11-28):** Tài liệu này hợp nhất hai bản thiết kế:
> - **Phần I — Trợ lý tạo lớp (Đợt 1, soạn 2026-11-25, cập nhật 2026-11-26):** đã có kế hoạch triển khai ở `docs/development/academic-assistant-plan-part1.md` và code đang ở working tree (chờ duyệt/kiểm tay/commit).
> - **Phần II — Mở rộng tạo chương trình và khóa học (Đợt 2, soạn 2026-11-28):** trạng thái **chủ sản phẩm đã duyệt (2026-11-30)**, chưa có code; kế hoạch ở `docs/development/academic-assistant-plan-part2.md`; thực hiện **sau khi** Đợt 1 được duyệt và commit.
>
> Tài liệu viết để người làm đọc là lên kế hoạch được, không cần xem lại cuộc trao đổi gốc. Mọi quy tắc Phần I đã chốt vẫn giữ nguyên, trừ chỗ Phần II ghi rõ là mở rộng hoặc thay đổi.
> Mục nào ghi **(đề xuất)** là do người soạn tự chọn, chủ sản phẩm chưa xác nhận riêng (xem mục 19 của Phần I và mục II.15 của Phần II).
> Mọi con số ước lượng (thời gian, dung lượng) trong tài liệu chưa được đo.
>
> **Nhật ký cập nhật Phần I:**
> - **2026-11-25 (lần 1):** ca học đọc cấu hình trước; trường chưa cấu hình ca thì nhận giờ tự do; evaluator tự kiểm mọi quy tắc của `CreateClassCommandValidator`; xóa bằng EF trong một lần lưu để dòng audit không mất; ✎ khóa học và mentor không gọi AI; thêm rủi ro trùng lịch tuần ở mục 17; các quyết định mới ở mục 19 (từ số 19).
> - **2026-11-25 (lần 2):** chỉ gửi Gemini tin do coordinator gõ; ghi đúng việc lưu họ tên mentor (mục 9.3); trạng thái khung chat đặt ở provider gốc (mục 15); các quyết định 26–29.
> - **2026-11-25 (lần 3):** xem trước số buổi không dùng `ClassSessionPlan.Build`; gợi ý mentor lọc như `EnsureAsync`; không gán dữ liệu `AsNoTracking` vào lớp vừa tạo; kiểm lại bên trong khóa (mục 8); lỗi hai ngôn ngữ (mục 15); quyết định 30–33.
> - **2026-11-25 (lần 4):** model riêng và tắt "thinking" cho trợ lý (mục 6); chỉ kiểm mentor khi đã có khóa học (mục 7.1); quyết định 34–36.
> - **2026-11-25 (lần 5):** việc kiểm lại bên trong khóa dùng truy vấn `AsNoTracking` (mục 8); cuộc đang mở trả 404 thì chuyển sang cuộc mới (mục 15).
> - **2026-11-30 (sau test tay Đợt 2):** câu ngoài phạm vi và hộp xác nhận xóa (mục 5 và mục 9) đổi sang phạm vi mới (chương trình, khóa học, lớp); câu "AI lỗi" không còn nói riêng về lớp.
> - **2026-11-26 (lần 6):** ca gợi ý khi giờ lệch có nút chọn, do server áp (mục 7.1); index chống trùng tin unique trên toàn bảng (mục 9.1); quyết định 37–39.

---

## 0. Tóm tắt tổng thể

### Đợt 1 — Trợ lý tạo lớp (nền tảng)

Thêm một **trợ lý AI dạng chat** cho Coordinator (và Admin). Coordinator gõ một câu tự nhiên, ví dụ `"tạo lớp AI cơ bản, 2 4 6 19h-21h, mentor cô Lan"`. Trợ lý hỏi lại phần còn thiếu, soạn một **bản nháp lớp**. Coordinator bấm **Tạo lớp** thì hệ thống tạo lớp, lưu lịch tuần, gán mentor và **sinh toàn bộ buổi học trong một giao dịch**.

Lịch sử chat được lưu **12 tháng**, coordinator có **nút xóa**, mỗi câu trả lời có **👍/👎**, Admin có **thống kê tổng hợp**. AI là **Gemini** qua tích hợp dự án đang dùng. Gemini **chỉ đọc hiểu câu gõ**; mọi quy tắc nghiệp vụ do code kiểm soát và con người bấm xác nhận.

### Đợt 2 — Mở rộng tạo chương trình và khóa học (theo từng bước trong một cuộc)

Mở rộng trợ lý để tạo được cả **chương trình** và **khóa học** theo kiểu **từng bước trong cùng một cuộc trò chuyện**:

```text
Bạn:    tạo chương trình Hope 2027 từ 1/1 đến 30/6/2027
Trợ lý: (thẻ nháp chương trình)                                   [Tạo chương trình]
Trợ lý: Đã tạo chương trình Hope 2027.
        Bạn có muốn tạo khóa học cho chương trình này không?      [Có] [Không]
Bạn:    (bấm Có) → (thẻ nháp khóa học, chương trình đã điền sẵn)    [Tạo khóa học]
Trợ lý: Đã tạo khóa AI nhập môn.
        Bạn có muốn tiếp tục tạo lớp cho khóa này không?         [Có] [Không]
Bạn:    (bấm Có) → (thẻ nháp lớp như Đợt 1)                       [Tạo lớp]
```

Mỗi cuộc trò chuyện vẫn chỉ có **một bản nháp đang soạn**, nhưng bản nháp có thêm **loại** (`target`: chương trình, khóa học hoặc lớp). Mỗi nút xác nhận tạo **đúng một thứ**. AI vẫn chỉ đọc hiểu câu gõ; mọi việc ghi dữ liệu do người bấm.

---

# Phần I — Trợ lý tạo lớp (Đợt 1 · Thiết kế gốc 2026-11-25/26)

## 1. Mục đích và lý do

1. **Điểm nhấn khi demo trước hội đồng bảo vệ đồ án.**
2. **Coordinator tạo lớp nhanh hơn.** Hôm nay một lớp "dùng được" cần ba bước ở ba chỗ khác nhau:
   hộp thoại tạo lớp (`ClassEditorDialog.tsx`) → đặt lịch tuần (`ClassScheduleDialog.tsx`) → sinh buổi học.
3. **Luồng gọn hơn, dễ trình bày khi báo cáo.** Ba bước còn một lần xác nhận.

---

## 2. Mục tiêu, không làm, điều phải tránh

### 2.1 Mục tiêu

- Một câu chat (cộng vài câu trả lời bổ sung) ra một lớp sẵn sàng dạy, có đủ buổi học.
- Thiếu thông tin **bắt buộc** thì trợ lý hỏi lại. Thông tin **không bắt buộc** thì coordinator nói "để sau" là bỏ qua.
- Lưu lịch sử. Truy vết được lớp nào tạo từ cuộc trò chuyện nào, bản nháp nào, ai bấm xác nhận.
- Đo được hiệu quả: thống kê tổng hợp cho Admin, đánh giá 👍/👎.

### 2.2 Không làm trong đợt này

- Nút "Tạo lớp nhanh" không dùng AI (chủ sản phẩm đã bỏ). Luồng thủ công hiện có là đường dự phòng.
- Trợ lý đa năng (hỏi đáp số liệu, sửa/xóa lớp, ghi danh…). **Chỉ tạo lớp** ở Đợt 1 *(tạo chương trình/khóa học được bổ sung ở Phần II — Đợt 2)*.
- Tạo nhiều lớp trong một bản nháp.
- Trả lời dạng streaming từng chữ.
- Bỏ qua ngày lễ khi sinh buổi học (bộ sinh hiện có không hỗ trợ, xem mục 17).
- Admin đọc nội dung chat của người khác.
- Gọi công cụ (function calling) hay vòng lặp agent.
- Hiển thị "tạo qua trợ lý" trên trang chi tiết lớp.

### 2.3 Điều phải tránh (làm vậy là hỏng, dù tính năng vẫn chạy)

- AI tự ghi dữ liệu, hoặc có bất kỳ đường ghi nào ngoài nút **Tạo lớp**.
- Lớp đã tạo nhưng sinh buổi học lỗi, để lại lớp "nửa chừng".
- Bỏ qua bất kỳ quy tắc nào mà luồng tạo lớp thủ công đang kiểm tra.
- Gửi tên, email, số điện thoại mentor hoặc dữ liệu học viên cho Gemini.
- Giữ kết nối hay giao dịch database trong lúc chờ Gemini.
- Đưa khóa Gemini ra frontend (biến `VITE_*`) hoặc ra log.

---

## 3. Ràng buộc từ hệ thống hiện tại

| Chủ đề | Sự thật trong code | File |
|---|---|---|
| Tạo lớp | Bắt buộc tên (≤200), khóa còn mở, sĩ số 1–200, **ngày bắt đầu và kết thúc** nằm trong thời gian chương trình (chương trình phải có ngày). Lịch tuần hợp lệ và khớp ca của trường. Mentor (nếu có) phải là Mentor đang hoạt động, không trùng lịch. Chạy dưới `ExecuteProgramConfigurationAsync` | `Features/Classes/Commands/CreateClass/*`, `Common/AcademicPeriodPolicy.cs`, `Common/AcademicDeliveryPolicy.cs`, `Common/ScheduleFormatter.cs` |
| Sinh buổi học | Lớp phải Upcoming, **có mentor đang hoạt động**, có lịch tuần. Mọi buổi sinh ra phải ở tương lai (giờ Việt Nam). Không chồng buổi của lớp hay của mentor. Chạy dưới `ExecuteClassScheduleAsync` | `Commands/GenerateSessions/GenerateSessionsCommandHandler.cs`, `Common/ClassSessionPlan.cs`, `Common/MentorScheduleConflictChecker.cs` |
| Khóa và giao dịch | Hai đường trên **mỗi đường tự mở một giao dịch có khóa** (`ExecuteLockedAsync`: khóa cấu hình ca học, dòng chương trình, dòng lớp/khóa/mentor/buổi). Không gọi nối tiếp hai lệnh MediatR trong một giao dịch được | `Helix.Infrastructure/Persistence/ApplicationDbContext.cs` |
| Ca học | `TimetableConfiguration`: nếu đã cấu hình thì giờ phải **khớp chính xác** một ca. Nếu chưa có, `TimetableDefaults` suy ra ca từ dữ liệu hiện có (mặc định 07:00–23:00, mỗi ca 2 giờ) | `Features/Sessions/Timetable/*` |
| Mentor rảnh | `GetAvailableMentorsQueryHandler` chỉ tính trùng lịch cho **lớp đã lưu**. `MentorScheduleConflictChecker.FindReason` nhận một đối tượng `Class`, nên dùng được cho lớp ứng viên chưa lưu | `Queries/GetAvailableMentors/*` |
| Tên | Tên khóa và tên lớp **không bắt buộc khác nhau** (không có unique index) | `Configurations/CourseConfiguration.cs`, `ClassConfiguration.cs` |
| Gemini | Mọi dịch vụ AI dạng "gửi văn bản, nhận JSON theo `responseSchema`" đăng ký trong `AiTextProviderRegistration`. Cấu hình `GeminiOptions` (`Model` mặc định `gemini-2.5-flash`, `FastModel`, `FallbackModels`, timeout). Lỗi được bắt và trả mã lỗi thay vì ném ra (mẫu `GeminiPlacementFeedbackGenerator`). **Chưa có function calling** | `Helix.Infrastructure/Services/*`, `Options/GeminiOptions.cs` |
| Giới hạn tần suất | Đếm trong bộ nhớ, giả định **một instance**. Mẫu `CreateAiSpeakingPartition`: mỗi phút + mỗi ngày theo người dùng | `Helix.API/Extensions/RateLimitingExtensions.cs`, `Helix.Shared/Constants/RateLimitingPolicies.cs` |
| Job nền | Mẫu `RefreshTokenCleanupWorker`: vòng lặp theo giờ, xóa theo lô | `Helix.Infrastructure/Services/RefreshTokenCleanupWorker.cs` |
| Lưu hội thoại AI | Mẫu sẵn có: `AiPracticeSession` (phiên) + `AiPracticeTurn` (lượt) | `Helix.Domain/Entities/AiPracticeSession.cs` |
| Deploy | Một App Service Linux chứa React + API + SignalR + worker; DB Supabase; file R2. **Production không tự chạy migration** | `docs/deployment/azure-app-service.md` |
| Quy tắc dự án | Không xóa cứng dữ liệu nghiệp vụ (BR-41; ngoại lệ mới ở mục 9.5). Danh sách dùng `PagedResponse<T>`. Bảng snake_case số nhiều. Thời gian UTC. Enum lưu chuỗi chữ thường | `AGENTS.md`, `.agents/skills/backend/SKILL.md` |
| Giao diện | Coordinator dùng `AppShell`, Admin dùng `AdminLayout`. Admin có `AdminDashboardPage` | `frontend/src/layouts/*`, `frontend/src/app/App.tsx` |

---

## 4. Các cách đã cân nhắc

| Cách | Mô tả | Được | Mất |
|---|---|---|---|
| **1. AI chỉ đọc hiểu, server điều khiển hội thoại** ✅ | Mỗi lượt gọi Gemini **một lần**, nhận JSON theo khuôn cố định. Code C# ghép bản nháp, phân giải, kiểm tra, quyết định còn thiếu gì và viết câu trả lời theo mẫu | Nhanh, rẻ. Đúng kiểu mọi dịch vụ AI hiện có. AI không "bịa" được. Không gửi tên mentor cho Google. Dễ unit test. Câu lệnh lạ cũng vô hại | Câu trả lời theo mẫu nên kém tự nhiên hơn. Câu hỏi ngoài lề chỉ nhận một câu cố định |
| 2. AI tự điều khiển bằng gọi công cụ | Gemini gọi các công cụ chỉ đọc (tìm khóa, tìm mentor rảnh, kiểm tra lịch), lặp tới khi tự viết trả lời và bản nháp | Hội thoại tự nhiên nhất | Nhiều lần gọi mỗi lượt (chậm, tốn, dễ đứng giữa demo). Khó đoán. Phải gửi tên mentor cho Google. Phải xây hạ tầng mới, khó test |
| Loại: tách câu bằng quy tắc, không AI | | Rẻ | Dễ sai với tiếng Việt gõ tự do, mất ý nghĩa "chat box AI" |
| Loại: chuyển sang Azure OpenAI | | Cùng hệ sinh thái Azure | Duy trì hai nhà cung cấp AI song song. Gemini gọi từ Azure vẫn chạy bình thường |

**Chủ sản phẩm chọn Cách 1** (2026-11-25). Nếu sau này muốn hội thoại tự nhiên hơn, có thể nâng lên Cách 2 mà gần như không đổi database hay giao diện.

---

## 5. Người dùng, vị trí, phạm vi

- **Ai dùng:** Coordinator và Admin, tức đúng những vai trò được gọi `POST /api/classes` hôm nay. Trợ lý không cho thêm quyền nào. **(đề xuất)**
- **Vị trí:** nút tròn 💬 ở góc dưới bên phải, có trên mọi trang dùng `AppShell` của Coordinator và `AdminLayout` của Admin. Bấm vào mở khung chat bên phải; trang đang mở vẫn dùng bình thường. Chuyển trang vẫn giữ khung chat và cuộc trò chuyện. **(đề xuất)**
- **Mỗi bản nháp một lớp.** Tạo xong có thể bắt đầu cuộc mới.
- **Ngoài phạm vi:** nếu coordinator hỏi việc khác, trợ lý trả một câu cố định: hiện chỉ hỗ trợ tạo chương trình, khóa học và lớp học.
- **Ngôn ngữ:** trợ lý trả lời theo ngôn ngữ giao diện đang chọn (vi/en). AI hiểu được cả hai. **(đề xuất)**

```text
┌─ Trang bất kỳ của coordinator ───────┬─ Trợ lý tạo lớp ──── [Lịch sử] [+ Mới] ✕ ┐
│                                       │ Bạn: tạo lớp AI cơ bản, 2 4 6 19h-21h     │
│  (trang đang mở vẫn dùng bình thường) │ Trợ lý: Mình đã ghi nhận …  Còn thiếu:    │
│                                       │   1. Khóa học: [AI Foundation · Hope 2026]│
│                                       │                [IELTS B1 · Hope 2026] [Xem thêm…]
│                                       │   2. Học từ ngày nào đến ngày nào?        │
│                                       │   3. Mentor: [Lan Nguyễn] [Minh Trần] [Để sau]
│                                       │ ┌ Bản nháp ───────────────────────────┐   │
│                                       │ │ Tên lớp    Lớp học AI cơ bản     ✎  │   │
│                                       │ │ Lịch tuần  T2, T4, T6 · 19:00–21:00 ✎│  │
│                                       │ │ …                     [Tạo lớp]     │   │
│                                       │ └─────────────────────────────────────┘   │
│                                       │ [Nhập yêu cầu…            0/1000]   [➤]   │
└───────────────────────────────────────┴───────────────────────────────────────────┘
       Khi đóng khung chat: chỉ còn nút tròn 💬 ở góc dưới bên phải
```

---

## 6. Xử lý một lượt chat (Cách 1)

1. **Client gửi:** `conversationId` (trống nếu là cuộc mới), `clientMessageId` (GUID do trình duyệt tạo), nội dung (≤1.000 ký tự), ngôn ngữ giao diện.
2. **Server, giao dịch ngắn 1:** kiểm tra quyền, giới hạn tần suất, quyền sở hữu cuộc trò chuyện. Tạo cuộc nếu chưa có. **Lưu ngay tin của coordinator**, không lưu trùng nhờ `clientMessageId`. Đóng kết nối.
3. **Server đọc ngữ cảnh** (chỉ đọc, `AsNoTracking`):
   - bản nháp hiện tại;
   - tối đa 6 tin gần nhất **do coordinator gõ**. Không gửi câu trả lời của trợ lý, vì câu trả lời có thể chứa họ tên mentor lấy từ database;
   - danh sách khóa đang mở: id, tên khóa, tên chương trình, thời gian chương trình;
   - danh sách ca học;
   - ngày hôm nay theo giờ Việt Nam.
4. **Gọi Gemini một lần** với `responseSchema` cố định (mục 6.1). Dùng model riêng của trợ lý `Assistant:Model` (để trống thì dùng `Gemini:Model`), **không** dùng `FastModel` vốn dành cho luyện nói. Model dự phòng lấy từ `Assistant:FallbackModels` (để trống thì dùng `Gemini:FallbackModels`). Tắt chế độ "thinking" (`Assistant:ThinkingBudget` = 0) cho model `gemini-2.5-flash`, giống phần trích xuất câu hỏi, vì dự án đã đo được "thinking" chiếm phần lớn thời gian một request. Timeout riêng (đề xuất 20 giây). **Không giữ kết nối database trong lúc chờ.**
5. **Server (C# thuần, unit test được):** ghép kết quả vào bản nháp → phân giải → kiểm tra → liệt kê còn thiếu (mục 7).
6. **Server, giao dịch ngắn 2:** dựng câu trả lời theo mẫu, kèm lựa chọn bấm được và bản nháp. Lưu tin trợ lý (kèm model, phiên bản prompt, token, thời gian phản hồi). Cập nhật cuộc trò chuyện (bản nháp mới nhất, thời điểm tin cuối, các bộ đếm). Có kiểm tra đồng thời bằng `updated_at`: một cuộc chỉ xử lý một lượt tại một thời điểm, lượt chồng nhau trả 409.
7. Trả kết quả về client.

**Gemini lỗi hoặc quá giờ (sau cả model dự phòng):** lưu một tin trợ lý loại `error`. Client hiện "AI chưa trả lời được"
kèm nút **[Thử lại]**, và gợi ý tạo lớp thủ công. Thử lại gửi lại đúng `clientMessageId`, nên không tạo tin trùng mà
chỉ gọi lại Gemini. Nút [Thử lại] chỉ hiện trên tin lỗi **cuối cùng**, khi cuộc trò chuyện còn đang soạn.

**Tin đã lưu mà chưa có câu trả lời** (ví dụ server khởi động lại giữa lúc chờ Gemini): gửi lại cùng `clientMessageId`
cũng được xử lý như thử lại. Hai yêu cầu trùng gửi cùng lúc thì một yêu cầu nhận 409 (lỗi trùng
`uq_assistant_messages_client_message_id`, hoặc khóa phiên bản `updated_at`), nên chỉ một câu trả lời được lưu.

### 6.1 Khuôn JSON Gemini trả về (gợi ý; người làm chốt chi tiết)

```jsonc
{
  "intent": "provide_info",        // provide_info | confirm | cancel | off_topic
  "courseId": 12,                  // chỉ được chọn id trong danh sách đã gửi; null nếu không chắc
  "courseText": null,              // cụm từ coordinator dùng để gọi khóa học, khi không chắc id
  "className": "Lớp học AI cơ bản",
  "nameDeferred": false,           // coordinator nói "đặt tên sau"
  "startDate": null,               // ISO yyyy-MM-dd
  "endDate": null,
  "slots": [                       // mỗi thứ một dòng, nên mỗi thứ có thể học giờ khác nhau
    { "day": "Monday",    "start": "19:00", "end": "21:00", "partOfDay": null },
    { "day": "Wednesday", "start": "19:00", "end": "21:00", "partOfDay": null },
    { "day": "Friday",    "start": "19:00", "end": "21:00", "partOfDay": null }
  ],                               // partOfDay = morning | afternoon | evening khi chỉ nói "buổi tối"
  "mentorText": "cô Lan",          // nguyên văn; server tự tìm
  "mentorDeferred": false,         // coordinator nói "gán mentor sau"
  "capacity": null
}
```

Những gì prompt phải nói rõ:
- Cách đọc thứ kiểu Việt Nam: "thứ 2" là Monday … "thứ 7" là Saturday, "CN"/"chủ nhật" là Sunday. "2 4 6" là Mon/Wed/Fri, "3 5 7" là Tue/Thu/Sat.
- Ngày tương đối tính theo **ngày hôm nay đã gửi kèm**.
- Chỉ điền các ô, không bịa id, không viết câu trả lời cho người dùng.

**Cách ghép vào bản nháp (đề xuất):**
- AI chỉ trả những gì **tin mới nhất** nhắc tới.
- Ô `null` nghĩa là "không nhắc tới", nên giữ nguyên giá trị cũ.
- `slots` khác `null` thì thay toàn bộ lịch tuần.
- Muốn bỏ một giá trị đã có thì dùng các cờ (`nameDeferred`, `mentorDeferred`) hoặc `intent = cancel`.

Quy tắc an toàn:
- Khuôn JSON **không có ô nào dẫn tới việc lưu**.
- `intent = confirm` (ví dụ "ok tạo đi") chỉ khiến trợ lý nhắc bấm nút **Tạo lớp**.
- `intent = cancel` làm trống bản nháp; cuộc trò chuyện vẫn giữ.
- `courseId` không có trong danh sách đã gửi thì bị bỏ qua.
- JSON hỏng thì xử lý như lỗi AI. Không bao giờ để lỗi 500 lọt ra.

---

## 7. Quy tắc thông tin

| Thông tin | Loại | Thiếu thì sao | Coordinator nói "để sau" |
|---|---|---|---|
| Khóa học | Bắt buộc | Trợ lý hỏi, kèm danh sách khóa đang mở để bấm chọn | Không cho bỏ qua |
| Chương trình | Suy ra từ khóa học | Chỉ hiện tên chương trình khi có nhiều khóa trùng tên | Không áp dụng |
| Lịch tuần (thứ + giờ) | Bắt buộc | Trợ lý hỏi | Không cho bỏ qua **(đề xuất)** |
| Ngày bắt đầu, kết thúc | Bắt buộc | **Trợ lý hỏi lại**, kèm thời gian chương trình để tham khảo (chủ sản phẩm chốt: không tự điền) | Không cho bỏ qua |
| Tên lớp | Bắt buộc ở DB, có tên mẫu | Không hỏi. Dùng tên mẫu, sửa được | Dùng tên mẫu |
| Mentor | Không bắt buộc | Hỏi **một lần**, khi đã có khóa học, lịch và ngày, kèm tối đa 5 mentor rảnh đúng khung giờ đó | Tạo lớp và lịch tuần, **không sinh buổi học**. Trợ lý báo trước khi tạo |
| Sĩ số | Mặc định 30 | Không hỏi | Không áp dụng |

Mọi câu hỏi còn thiếu được **gom vào một tin nhắn**, không hỏi lần lượt. Coordinator sửa bằng cách nhắn tiếp
("đổi sang ca chiều") hoặc bấm ✎ trên bản nháp. ✎ ở **Khóa học** và **Mentor** không gọi AI: server trả ngay các nút
lựa chọn (tối đa 8 khóa, hoặc tối đa 5 mentor rảnh kèm [Để sau]), không tính vào giới hạn 20 tin.

**Nút Tạo lớp chỉ bật** khi khóa học, lịch tuần, ngày bắt đầu và ngày kết thúc đều có và hợp lệ (tên và sĩ số đã có
mặc định). Nếu lúc bấm mà mentor vẫn trống thì coi như "để sau". Thẻ bản nháp luôn ghi rõ
"Mentor: để sau · chưa sinh buổi học" trước khi bấm **(đề xuất)**.

**Không hỏi link phòng học hay ghi chú buổi học.** Các buổi được sinh với hai ô này để trống; coordinator bổ sung sau
trong trang lớp **(đề xuất)**.

### 7.1 Phân giải và kiểm tra ở server

- **Khóa học:**
  - "Khóa đang mở" dùng đúng điều kiện của `AcademicDeliveryPolicy.RequireOpenCourse` (khóa chưa lưu trữ, chương trình chưa kết thúc hay lưu trữ). Lấy ở mọi chương trình, không lọc theo người phụ trách, giống luồng thủ công **(đề xuất)**.
  - `courseId` phải thuộc danh sách khóa đang mở. Nếu AI chỉ trả `courseText`, server tìm gần đúng theo tên (không dấu).
  - Một kết quả thì nhận. Nhiều kết quả thì đưa nút chọn, kèm tên chương trình khi trùng tên. Không có kết quả thì hỏi lại kèm danh sách.
  - Nếu chương trình của khóa được chọn chưa có ngày bắt đầu/kết thúc, trợ lý báo phải đặt ngày cho chương trình trước, vì chưa tạo được lớp.
  - Đổi khóa học thì tên mẫu được tính lại (trừ khi coordinator đã tự đặt tên), còn ngày và mentor được kiểm tra lại.
- **Ngày:**
  - Phải nằm trong thời gian chương trình, và ngày kết thúc không trước ngày bắt đầu.
  - Mọi buổi sẽ sinh ra phải ở tương lai (quy tắc hiện có). Nếu ngày bắt đầu khiến có buổi đã qua, trợ lý báo và đề nghị dời ngày.
- **Lịch tuần:**
  - Danh sách ca đọc đúng thứ tự của `GetTimetableConfigurationHandler`: bảng `TimetableConfigurations` trước; chỉ khi trường **chưa cấu hình** mới dùng ca suy ra từ `TimetableDefaults`.
  - Trường **đã cấu hình** ca: giờ phải khớp chính xác một ca. Giờ lệch thì trợ lý báo và gợi ý ca gần nhất, không tự làm tròn, kèm **một nút chọn** ca gợi ý đó. Bấm nút thì server điền ca này cho mọi thứ đang thiếu giờ hoặc lệch ca.
  - Trường **chưa cấu hình** ca: nhận mọi giờ hợp lệ, giống `TimetableSlotPolicy` của luồng thủ công. Ca suy ra chỉ dùng để gợi ý **(đề xuất)**.
  - Chỉ nói buổi (sáng/chiều/tối) thì đưa các ca thuộc buổi đó để bấm chọn. Cách chia buổi theo giờ bắt đầu: sáng < 12:00, chiều 12:00–16:59, tối ≥ 17:00 **(đề xuất)**.
  - Kiểm tra bằng `ScheduleFormatter.ValidateSlots`; tối đa 28 ca mỗi tuần; phần tóm tắt lịch (`ScheduleFormatter.FormatSchedulePattern`) không quá 255 ký tự.
- **Mentor:**
  - Tìm trong mentor đang hoạt động, theo tên (không dấu, chứa cụm từ).
  - Chỉ gợi ý mentor và kiểm trùng lịch khi đã có **cả** khóa học, lịch tuần và ngày học. Lớp ứng viên cần có khóa học, vì `AcademicDeliveryPolicy.HasReservationConfiguration` đọc thẳng `Course.Program.Status`; thiếu khóa học sẽ ném NullReference.
  - Kiểm tra trùng lịch bằng `MentorScheduleConflictChecker.FindReason` trên **lớp ứng viên chưa lưu** (dựng theo mẫu `ReservationCandidate`). Dữ liệu đưa vào phải lọc **đúng như `EnsureAsync`** (lớp `Upcoming`/`InProgress` thuộc khóa và chương trình `Active`, có ngày và lịch; buổi chưa hủy), nếu không trợ lý có thể gợi ý một mentor mà lúc bấm Tạo lớp lại bị chặn. Chỉ tải buổi học nằm trong khoảng ngày của bản nháp.
  - Nếu bị trùng, trợ lý nói rõ (bằng câu theo ngôn ngữ giao diện, không chèn lý do tiếng Anh của `FindReason`) và đưa mentor rảnh hoặc nút [Để sau].
  - Nhiều người trùng tên thì đưa nút chọn.
  - Đổi lịch tuần hoặc ngày học khi chưa có mentor (và chưa chọn "để sau") thì trợ lý gợi ý lại mentor rảnh cho khung giờ mới.
- **Tên lớp:**
  - Coordinator không nói tên, hoặc nói "đặt tên sau", thì dùng **tên mẫu** `<Tên khóa> - Lớp <NN>` (en: `<Course> - Class <NN>`). `NN` là số kế tiếp chưa dùng trong khóa đó **(đề xuất)**.
  - Nếu coordinator tự đặt một tên trùng tên lớp khác trong cùng khóa, trợ lý **cảnh báo, không chặn**, giống luồng thủ công **(đề xuất)**.
  - Tên mẫu luôn dài tối đa 200 ký tự; tên khóa quá dài thì cắt bớt phần tên khóa.
  - Xóa trắng tên khi sửa ✎ thì quay về tên mẫu. Tên tự đặt dài quá 200 ký tự thì trợ lý báo **(đề xuất)**.
- **Sĩ số:** 30 nếu không nói; phải từ 1 đến 200. AI đọc ra một số ngoài khoảng này (kể cả số rất lớn) thì trợ lý báo, các ô khác của lượt đó vẫn giữ.
- **Xem trước:** khi bản nháp đủ thông tin, trợ lý tính sẵn số buổi sẽ sinh, ví dụ "→ Sẽ sinh 38 buổi học". Cách tính: đếm các ngày trong khoảng ngày học khớp lịch tuần (`ClassAssistantSchedule.CountSessions`). Không dùng `ClassSessionPlan.Build`, vì hàm đó cần có mentor và sẽ ném lỗi khi bản nháp chưa có mentor.

---

## 8. Bấm "Tạo lớp"

- **Đầu vào:** `conversationId` và phiên bản cuộc trò chuyện (`updated_at`). Server dùng **bản nháp đang lưu trong database**, không nhận bản nháp từ client.
- **Kiểm tra lại toàn bộ** như mục 7.1 và như luồng thủ công, vì bản nháp có thể đã cũ (ngày đã qua, mentor vừa bận).
  Lệnh này gọi thẳng phần lõi tạo lớp, không đi qua MediatR, nên `CreateClassCommandValidator` **không chạy**. Vì vậy
  evaluator phải tự kiểm mọi quy tắc của validator đó: tên 1–200 ký tự, sĩ số 1–200, đủ ngày và ngày kết thúc không
  trước ngày bắt đầu, giờ kết thúc sau giờ bắt đầu, tóm tắt lịch ≤ 255 ký tự, cộng thêm giới hạn 28 ca.
- **Một giao dịch duy nhất,** giữ đủ các khóa mà hai đường hiện tại đang lấy: khóa cấu hình ca học, khóa dòng chương trình, khóa mentor. Trong giao dịch đó:
  1. tạo lớp, kèm lịch tuần và mentor;
  2. nếu có mentor thì sinh buổi học;
  3. đánh dấu cuộc trò chuyện `completed`, ghi `created_class_id`;
  4. thêm tin hệ thống loại `class_created` ("Đã tạo lớp X với N buổi học", kèm nút **Mở lớp**).
- **Lỗi ở bất kỳ bước nào thì không lưu gì cả.** Server trả 409 kèm lý do; trợ lý hiển thị lý do và cho sửa bản nháp.
- **Cách tổ chức code:** tách phần lõi của `CreateClassCommandHandler` và `GenerateSessionsCommandHandler` thành hàm dùng chung. **Không** gọi nối tiếp hai lệnh MediatR, vì mỗi lệnh tự mở giao dịch riêng.
  Khóa học, chương trình và mentor được đọc bằng `AsNoTracking`, nên **không** được gán vào navigation của lớp vừa tạo (EF sẽ tìm cách INSERT lại chúng); các bước kiểm tra dùng một bản sao không được theo dõi, đúng như comment cảnh báo trong `CreateClassCommandHandler`.
- **Kiểm lại bên trong khóa:** khi đã vào khóa, đọc lại trạng thái và phiên bản của cuộc trò chuyện (để hai lần bấm Tạo lớp gần như cùng lúc nhận lỗi rõ ràng), và nếu tên lớp là tên mẫu thì tính lại tên mẫu (để hai lần xác nhận cùng lúc trong một khóa học không ra hai lớp trùng tên).
  Việc đọc lại phải dùng truy vấn `AsNoTracking`: cuộc trò chuyện đã được EF theo dõi từ đầu request, nên một truy vấn có theo dõi sẽ trả lại object cũ trong bộ nhớ và không thấy thay đổi của request khác.
- **Giống luồng thủ công:** gửi thông báo `MentorAssigned` cho mentor; ghi nhật ký `Class.Created` (chi tiết thêm "qua trợ lý AI, cuộc trò chuyện #id, N buổi học") **(đề xuất)**.
  Dòng nhật ký do `AuditBehavior` thêm vào trước khi handler chạy và chỉ được ghi khi có một lần `SaveChangesAsync` sau đó.
  Vì vậy phải gọi `Enrich` (mã lớp, số buổi) **bên trong** giao dịch, trước lần lưu cuối, chứ không gọi sau khi giao dịch xong.
- **Lỗi trùng giờ từ database:** trigger `session_schedule_overlap` là chốt chặn cuối cho buổi học trùng giờ. Lỗi 409 này
  được gắn mã `SESSION_SCHEDULE_OVERLAP`, và trợ lý đổi nó thành một câu tiếng Việt dễ hiểu.
- **Chống bấm hai lần:** nút bị khóa khi đang gửi. Server từ chối (409) nếu cuộc đã ở trạng thái `completed`.

---

## 9. Lưu trữ

### 9.1 Bảng

```text
users ──< assistant_conversations ──< assistant_messages
                  │
                  └── created_class_id ──> classes   (ON DELETE SET NULL)
```

**`assistant_conversations`**: mỗi dòng là một cuộc trò chuyện. Dòng này giữ lại vĩnh viễn ở dạng tóm tắt, không có nội dung.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `conversation_id` | bigint identity | PK |
| `user_id` | bigint, FK `users` | chủ cuộc trò chuyện |
| `title` | varchar(200), null | tên lớp đã tạo, hoặc 80 ký tự đầu của tin đầu tiên. Bị xóa khi xóa nội dung |
| `status` | varchar(30) | `drafting` \| `completed` |
| `current_draft` | jsonb, null | bản nháp mới nhất. Mentor chỉ lưu bằng id |
| `created_class_id` | bigint, null, FK `classes` **ON DELETE SET NULL** | không được chặn hay tính là "đang dùng" trong các luồng xóa lớp hiện có |
| `user_message_count`, `assistant_message_count`, `ai_error_count` | int | bộ đếm cho thống kê |
| `input_tokens_total`, `output_tokens_total`, `latency_ms_total` | bigint | bộ đếm cho thống kê |
| `thumbs_up_count`, `thumbs_down_count` | int | bộ đếm cho thống kê |
| `created_at`, `updated_at`, `last_message_at` | timestamptz | `updated_at` dùng làm khóa đồng thời |
| `deleted_at` | timestamptz, null | người dùng đã xóa (ẩn khỏi lịch sử) |
| `content_purged_at` | timestamptz, null | đã xóa nội dung (do người dùng xóa hoặc hết hạn) |

**`assistant_messages`**: mỗi dòng là một tin nhắn. **Nội dung chỉ ghi thêm, không bao giờ sửa**; chỉ hai cột đánh giá được cập nhật.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `message_id` | bigint identity | PK |
| `conversation_id` | bigint, FK, ON DELETE CASCADE | |
| `client_message_id` | uuid, null | unique trên **toàn bảng** (không chỉ trong một cuộc), chống lưu trùng; nhờ vậy thử lại khi chưa biết `conversationId` vẫn tìm được tin cũ |
| `role` | varchar(20) | `user` \| `assistant` \| `system` |
| `kind` | varchar(30) | `text` \| `draft_edit` \| `error` \| `class_created` |
| `content` | text | nội dung hiển thị |
| `payload` | jsonb, null | bản nháp sau lượt, các lựa chọn, danh sách còn thiếu, kết quả tạo lớp |
| `model`, `prompt_version` | varchar, null | |
| `input_tokens`, `output_tokens`, `latency_ms` | int, null | |
| `error_code` | varchar, null | |
| `feedback` | smallint, null | `1` = 👍, `-1` = 👎 |
| `feedback_at` | timestamptz, null | |
| `created_at` | timestamptz | |

**Index (đề xuất):**
- `idx_assistant_conversations_user_last` trên (`user_id`, `last_message_at` DESC), chỉ các dòng `deleted_at IS NULL`;
- `idx_assistant_conversations_last_message` trên (`last_message_at`), cho job hết hạn;
- `idx_assistant_conversations_created_class`;
- `idx_assistant_messages_conversation` trên (`conversation_id`, `message_id`);
- `uq_assistant_messages_client_message_id` trên (`client_message_id`), unique có điều kiện `client_message_id IS NOT NULL`.

### 9.2 Lưu lúc nào: ngay từng lượt

| Sự kiện | Lưu gì |
|---|---|
| Coordinator gửi tin | Lưu ngay tin đó. Tin đầu tiên thì tạo luôn cuộc trò chuyện. Mở khung chat mà chưa gõ gì thì **không** tạo cuộc |
| Gemini trả lời | Lưu tin trợ lý, bản nháp, số đo. Cập nhật cuộc và các bộ đếm |
| Gemini lỗi | Lưu tin loại `error`. Thử lại không tạo tin trùng |
| Sửa bản nháp bằng ✎ | Lưu một dòng `draft_edit` ("đã sửa: tên lớp → …") và cập nhật `current_draft` |
| Bấm Tạo lớp | Một giao dịch như mục 8 |

Lý do không đợi chat xong mới lưu: đóng tab, mất mạng hay hết pin là mất cả cuộc; trình duyệt không báo chắc chắn lúc
đóng tab; mất luôn tính năng mở lại cuộc đang soạn.

### 9.3 Không lưu

- Toàn bộ prompt gửi cho Gemini; chỉ lưu `prompt_version`.
- Khóa API, token đăng nhập.
- Email và số điện thoại của mentor.

**Có lưu** họ tên mentor ở những chỗ hiển thị cho coordinator: câu trả lời của trợ lý, nhãn các nút chọn và phần bản nháp
hiển thị trong payload. Chỉ chủ cuộc trò chuyện xem được những dữ liệu này, và chúng bị xóa theo thời hạn 12 tháng hoặc
khi người dùng xóa. Bản nháp dùng để tạo lớp (`current_draft`) chỉ giữ id mentor.

### 9.4 Ai xem được

- **Chỉ chủ cuộc trò chuyện.** Server kiểm tra ở **mọi** endpoint. Không phải chủ thì trả **404** (không trả 403, để không lộ việc cuộc trò chuyện tồn tại).
- Coordinator khác không xem được.
- Admin không đọc được nội dung chat của người khác; chỉ thấy thống kê tổng hợp (mục 10) và nhật ký hệ thống.

### 9.5 Xóa và thời hạn lưu: ngoại lệ mới với BR-41

Chủ sản phẩm chốt: **giữ nội dung 12 tháng**, và coordinator có **nút xóa**.

- **Coordinator xóa:**
  - Hiện hộp xác nhận: "Xóa vĩnh viễn nội dung cuộc trò chuyện này? Chương trình, khóa học và lớp đã tạo không bị ảnh hưởng."
  - Đồng ý thì, trong **một lần `SaveChangesAsync`** qua EF (mỗi cuộc có ít tin nên tải về được): xóa mọi dòng `assistant_messages` của cuộc; đặt `title` và `current_draft` thành null; ghi `deleted_at` và `content_purged_at`.
  - Dòng nhật ký do `AuditBehavior` thêm vào cũng được lưu trong lần đó, nên việc xóa và nhật ký cùng thành công hoặc cùng thất bại. Không dùng SQL thô chạy riêng, vì như vậy dòng nhật ký sẽ không bao giờ được ghi.
  - Dòng tóm tắt giữ lại: người dùng, các mốc thời gian, `created_class_id`, các bộ đếm.
  - Ghi nhật ký hệ thống "đã xóa cuộc trò chuyện #id", không kèm nội dung **(đề xuất)**.
- **Hết hạn:** worker mới (ví dụ `AssistantConversationRetentionWorker`, theo mẫu `RefreshTokenCleanupWorker`):
  - chạy mỗi giờ, xử lý theo lô nhỏ bằng EF (đề xuất 100 cuộc mỗi lô);
  - chọn các cuộc có `last_message_at` cũ hơn `Assistant:RetentionDays` (mặc định 365) và chưa xóa nội dung, rồi làm **đúng thao tác xóa nội dung ở trên**;
  - đăng ký cùng chỗ với các worker hiện có, để tuân theo `BackgroundJobs__Enabled`.
- **Một hàm xóa nội dung dùng chung** cho cả hai trường hợp.
- Sau khi được duyệt, ghi vào `AGENTS.md` mục 7 thành **ngoại lệ quyết định thứ tư**: nội dung chat với trợ lý tạo lớp bị xóa cứng khi người dùng xóa hoặc sau 12 tháng; dòng tóm tắt và nhật ký thì giữ.
- **Bản sao lưu:** nội dung đã xóa có thể còn trong các bản sao lưu cũ cho tới khi chúng hết hạn.

### 9.6 Giới hạn và dung lượng

- Mỗi cuộc tối đa **20 tin của coordinator**, mỗi tin tối đa **1.000 ký tự**. Hết lượt thì trợ lý đề nghị mở cuộc mới **(đề xuất)**.
- Một cuộc nặng tối đa khoảng 100 KB, thường khoảng 20 KB. Vài trăm cuộc mỗi kỳ chỉ vài MB (ước lượng, chưa đo).
- Tin nhắn của một cuộc là tập con có giới hạn, nên không phân trang. Danh sách cuộc trò chuyện thì phân trang.

### 9.7 Lịch sử trên giao diện

```text
┌─ Trợ lý tạo lớp ─────────────── [Lịch sử] [+ Mới]  ✕ ┐
│ ● IELTS B1 - Lớp 03        Đã tạo lớp   25/11 14:02 🗑│
│ ○ "tạo lớp AI cơ bản…"     Đang soạn    24/11 09:15 🗑│
│ ○ "lớp TOEIC buổi tối…"    Đang soạn    20/11 16:40 🗑│
│                      ‹ 1  2  3 ›                     │
└──────────────────────────────────────────────────────┘
```

- Phân trang theo quy ước dự án: `PageNumber`, `PageSize`, mặc định 10, tối đa 100, sắp xếp `last_message_at` giảm dần rồi `conversation_id`. Dùng component `Pagination` sẵn có.
- Mở một cuộc "Đang soạn" là làm tiếp từ bản nháp cũ.
- Mở một cuộc "Đã tạo lớp" chỉ để xem lại, kèm nút **Mở lớp**.
- Sau khi xóa, làm mới danh sách và lùi trang nếu trang hiện tại không còn hợp lệ.

---

## 10. Thống kê cho Admin

- **Vị trí:** một thẻ trên `AdminDashboardPage` **(đề xuất)**. Chỉ Admin xem được.
- **Khoảng thời gian:** 30 ngày gần nhất **(đề xuất)**.
- **Chỉ số, chỉ là số tổng hợp, không có nội dung:**
  - số cuộc trò chuyện, số lớp tạo qua trợ lý;
  - tỷ lệ cuộc kết thúc bằng một lớp được tạo;
  - thời gian phản hồi trung bình của AI (**chỉ tính lượt thành công**), số lượt AI lỗi (đếm riêng, để một lần quá giờ 20 giây không kéo lệch số trung bình);
  - tổng token vào/ra (ước tính chi phí nếu có cấu hình đơn giá; không bắt buộc);
  - tỷ lệ 👍 / (👍 + 👎).
- **Nguồn dữ liệu:** các bộ đếm trên `assistant_conversations`. Các bộ đếm này **vẫn còn sau khi xóa nội dung**, nên thống kê không bị sai khi người dùng xóa chat.

---

## 11. Đánh giá 👍/👎

- Có trên mỗi tin trợ lý loại `text`. Không có trên tin lỗi hay tin hệ thống.
- Chỉ chủ cuộc trò chuyện bấm được. Bấm lại để đổi hoặc bỏ chọn.
- Cập nhật `feedback`, `feedback_at` của tin và hai bộ đếm trên cuộc trò chuyện trong cùng giao dịch.
- Không có ô ghi chú trong đợt này **(đề xuất)**.

---

## 12. Bảo mật

1. **AI không có quyền ghi.** Đường ghi duy nhất là nút **Tạo lớp** (mục 8), và lúc đó server kiểm tra lại toàn bộ như luồng thủ công.
2. **Quyền lấy từ JWT ở server (BR-06).** Mọi endpoint yêu cầu vai trò Coordinator hoặc Admin, và kiểm tra quyền sở hữu cuộc trò chuyện. Riêng thống kê chỉ dành cho Admin. Ngoài `[Authorize]` ở controller, mọi handler cũng tự kiểm vai trò qua một hàm dùng chung, giống cách các handler khác trong `Helix.Application` đang làm.
3. **Gửi Gemini ít dữ liệu nhất có thể:**
   - **Gửi:** câu coordinator gõ, vài tin gần nhất **của chính coordinator** (không gồm câu trả lời của trợ lý), bản nháp (mentor chỉ ghi "đã chọn / chưa / để sau"), tên khóa và chương trình đang mở, ca học, ngày hôm nay.
   - **Không gửi:** tên, email, số điện thoại mentor; dữ liệu học viên.
   - Riêng câu coordinator tự gõ (ví dụ có chữ "cô Lan") thì không lọc được. Đây là lý do nên dùng key trả phí (mục 13).
4. **Khóa API chỉ ở server:** App Settings hoặc Key Vault. Không đưa vào biến `VITE_*`, không ghi ra log.
5. **Giới hạn tần suất:** chính sách mới `AiAssistant` theo mẫu `CreateAiSpeakingPartition`, theo người dùng, gồm giới hạn mỗi phút (đề xuất 10) và mỗi ngày (đề xuất 200). Có thông báo 429 tiếng Việt riêng. Kèm giới hạn 20 tin mỗi cuộc và 1.000 ký tự mỗi tin.
6. **Câu lệnh lạ (prompt injection):** khuôn JSON chỉ có các ô điền bản nháp; mọi ô đều được server kiểm tra lại. Bị "lừa" thì cùng lắm ra một bản nháp sai mà coordinator thấy trước khi bấm.
7. **Hiển thị:** câu trả lời hiện dạng chữ thường. Không render HTML, không dùng `dangerouslySetInnerHTML`.
8. **Mã hóa:** đường truyền dùng TLS (kết nối DB khuyến nghị `VerifyFull`). Khi lưu, Supabase mã hóa toàn bộ dữ liệu bằng AES-256. Không cần mã hóa thêm từng cột, vì chat không chứa mật khẩu hay token.
9. **Truy vết:** lớp nối với cuộc trò chuyện, bản nháp đã xác nhận và người bấm xác nhận (nhật ký hệ thống).
10. **Chưa cấu hình Gemini** (`Gemini:ApiKey` trống): endpoint gửi tin trả 503 kèm câu "Trợ lý AI chưa được bật trên máy chủ này". Khung chat hiện câu đó; các phần khác của hệ thống không bị ảnh hưởng **(đề xuất)**.

---

## 13. Deploy trên Azure

- **Không cần thêm dịch vụ Azure nào.** Chat box chạy trong App Service hiện có (API mới + phần giao diện trong bản build React) và gọi Gemini qua HTTPS như các tính năng AI khác.
- **Áp migration lên Supabase trước khi deploy.** Production không tự chạy migration; theo quy trình ở `docs/deployment/azure-app-service.md` mục 4.
- **App Settings:**
  - nhóm `Gemini__*` (tối thiểu `Gemini__ApiKey`; nên dùng tham chiếu Key Vault). Tài liệu deploy hiện **chưa liệt kê** nhóm này, cần bổ sung vào bảng mục 3;
  - nhóm mới `Assistant__*` (model, model dự phòng, ngân sách thinking, thời hạn lưu, timeout);
  - `RateLimiting__AiAssistant__*`.
- **Không cần WebSocket hay streaming.** Mỗi lượt là một request thường, xong trong vài giây, xa giới hạn 230 giây của App Service.
- **Trạng thái nằm trong database,** nên sau này tăng số instance chat vẫn đúng. Riêng giới hạn tần suất vẫn đếm trong bộ nhớ, đúng với ghi chú "chưa tăng instance" của tài liệu deploy.
- **Key Gemini:**
  - key **miễn phí**: Google được dùng nội dung gửi lên để cải thiện sản phẩm, và người duyệt có thể đọc;
  - key **đã bật thanh toán**: Google không dùng prompt và câu trả lời để cải thiện sản phẩm.

  **Khi chạy với dữ liệu thật của trường, dùng key trả phí.**
- **Gói Supabase:** gói Free giới hạn 500 MB, không có sao lưu tự động, và tạm dừng project sau một tuần ít hoạt động. Chat chỉ thêm vài MB mỗi kỳ, nhưng nên biết các giới hạn này trước buổi demo.

---

## 14. API (gợi ý; người làm chốt tên)

Theo quy ước `/api/[controller]`, controller mỏng, mọi thứ qua MediatR, có FluentValidation.

| Phương thức | Đường dẫn (ví dụ) | Việc |
|---|---|---|
| POST | `.../messages` | Gửi tin (tạo cuộc nếu chưa có) → trả lượt trợ lý. Gửi lại cùng `clientMessageId` là thử lại |
| PUT | `.../conversations/{id}/draft` | Lưu sửa trực tiếp trên bản nháp (✎), kèm phiên bản |
| POST | `.../conversations/{id}/confirm` | Tạo lớp (mục 8) |
| GET | `.../conversations?pageNumber=&pageSize=` | Lịch sử, `PagedResponse<T>` |
| GET | `.../conversations/{id}` | Mở lại một cuộc kèm tin nhắn |
| DELETE | `.../conversations/{id}` | Xóa nội dung (mục 9.5) |
| PUT | `.../messages/{id}/feedback` | 👍 / 👎 / bỏ chọn |
| GET | `.../stats` | Thống kê, chỉ Admin |

Gắn `[EnableRateLimiting(RateLimitingPolicies.AiAssistant)]` cho các endpoint gọi Gemini (gửi tin).

---

## 15. Frontend (gợi ý)

- Theo `docs/development/frontend/frontend.md` và `.agents/skills/frontend/SKILL.md`. Đây là một thành phần dùng chung cho hai vai trò, được gắn vào `AppShell` (Coordinator) và `AdminLayout` (Admin), không phải trang có route riêng. Người làm chọn thư mục feature cho đúng quy ước, ví dụ một feature `class-assistant` chứa api, types, components, hooks.
- **Thành phần:**
  - nút nổi; khung chat (tiêu đề với [Lịch sử] [+ Mới] ✕);
  - danh sách tin; thẻ bản nháp có ✎ từng ô; nút lựa chọn; ô nhập có bộ đếm 0/1000;
  - trạng thái đang trả lời; trạng thái lỗi có [Thử lại];
  - danh sách lịch sử có `Pagination`, nút xóa kèm hộp xác nhận; nút 👍/👎;
  - thẻ thống kê trên `AdminDashboardPage`.
- **Dữ liệu:**
  - TanStack Query cho lịch sử và cuộc trò chuyện; gửi tin, xác nhận, xóa, đánh giá là mutation rồi invalidate đúng query;
  - sau khi tạo lớp, gọi `invalidateAcademicOperations` để các danh sách lớp tự làm mới.
- **i18n:** toàn bộ chữ trong `vi.json` / `en.json`.
- **Câu báo lỗi hai ngôn ngữ:** giao diện mặc định là tiếng Anh (tiếng Việt bật lúc build). Lỗi có câu cố định thì gắn mã (`ASSISTANT_…`) và được dịch ở frontend qua `shared/i18n/errorMessages.ts`, theo cách dự án đang làm. Lỗi có nội dung thay đổi theo từng trường hợp (vì sao bản nháp chưa tạo được, trùng giờ) thì server viết theo ngôn ngữ của request.
- **Cuộc đang mở không còn nữa:** nếu cuộc đang mở trả 404 (đã bị xóa ở tab khác, hoặc đã hết hạn lưu), khung chat báo lỗi và chuyển sang cuộc mới.
- **Trạng thái khung chat** (đóng/mở, đang xem chat hay lịch sử, id cuộc đang mở) nằm trong một provider đặt **một lần** ở gốc ứng dụng, không nằm trong layout. Lý do: mỗi route tự dựng layout của nó, và khi đổi giữa các kiểu trang khác nhau (ví dụ trang học vụ của Admin có thêm lớp bọc `AcademicRoutesProvider`), layout bị tạo lại từ đầu. Tin nhắn của cuộc đang mở nằm trong cache TanStack Query.
- **Hiển thị chữ thường:** không render HTML.

---

## 16. Kiểm thử

**Backend** (xUnit + Moq, không dùng DB thật, Gemini được giả lập; tên test theo `Method_Scenario_ExpectedResult`):

- **Ghép và kiểm tra bản nháp:**
  - từng trường; "để sau" cho tên và mentor;
  - thiếu thông tin bắt buộc thì ra đúng danh sách câu hỏi;
  - khóa trùng tên thì ra lựa chọn;
  - giờ không khớp ca thì ra gợi ý;
  - mentor trùng lịch thì bị loại khỏi gợi ý;
  - tên mẫu không trùng; ngày ngoài chương trình bị từ chối; buổi ở quá khứ bị báo.
- **Đầu ra AI xấu:** JSON hỏng, `courseId` ngoài danh sách, ngày sai định dạng. Kết quả bị bỏ qua hoặc xử lý như lỗi AI, không ra lỗi 500.
- **Ý định:** `intent = confirm` không tạo lớp; `cancel` làm trống bản nháp.
- **Xác nhận:**
  - thành công thì tạo lớp, sinh buổi và cập nhật cuộc;
  - không có mentor thì tạo lớp và lịch, không sinh buổi;
  - lỗi khi sinh buổi thì không còn lớp nào;
  - bấm hai lần thì 409; bản nháp cũ không còn hợp lệ thì 409 kèm lý do;
  - không phải chủ cuộc thì 404.
- **Lưu và xóa:**
  - `clientMessageId` trùng thì không lưu thêm;
  - xóa thì mất nội dung, còn tóm tắt và bộ đếm;
  - job hết hạn dùng cùng hàm xóa và chạy đúng theo lô.
- **Đánh giá, thống kê:** cập nhật đúng bộ đếm; thống kê chỉ Admin gọi được, số tổng hợp đúng.

**Frontend:** `npm run typecheck`, `lint`, `build`, `test:quality`, `test:routes`. Thêm kiểm tra trình duyệt cho khung chat nếu bộ Playwright hiện có cho phép.

**Thủ công:** chạy thật với Gemini bằng tài khoản thử, giống cách các tính năng AI khác đã được thử.

---

## 17. Rủi ro và giới hạn đã biết

- **Ngày lễ và Tết không được bỏ qua** khi sinh buổi học. Khi demo, chọn khoảng ngày tránh Tết; ghi việc này vào "hướng phát triển".
- **Key Gemini miễn phí** cho phép Google dùng dữ liệu để cải thiện sản phẩm (mục 13).
- **Supabase gói Free:** 500 MB, không sao lưu tự động, tạm dừng sau một tuần ít hoạt động.
- **Giới hạn tần suất đếm trong bộ nhớ:** khởi động lại là bắt đầu ngày mới, và chỉ đúng khi chạy một instance (giống các chính sách hiện có).
- **Bản nháp cũ mở lại có thể không còn hợp lệ:** server kiểm tra lại khi xác nhận.
- **Hai lớp có thể có lịch tuần chồng nhau cho cùng một mentor** nếu được tạo cùng lúc ở hai chương trình khác nhau, khi một lớp chưa sinh buổi học. Rủi ro này đã có sẵn ở luồng tạo lớp thủ công, vốn không khóa mentor. Buổi học thật thì không bao giờ trùng, vì trigger `session_schedule_overlap` chặn ở database. Đợt này không thêm khóa riêng theo mentor: chỉ thêm ở đường của trợ lý thì không đủ, còn thêm vào mọi đường là đổi cơ chế khóa đang chạy.
- **Một lượt có thể chậm** khi phải chuyển sang model dự phòng; timeout tổng phải đủ ngắn để giao diện không treo.

---

## 18. Phần để người làm quyết định

- Chi tiết khuôn JSON, nội dung prompt và cách đánh số `prompt_version`.
- Cách tìm gần đúng tên khóa và mentor: không dấu + chứa cụm từ, hay dùng `pg_trgm` có sẵn.
- Câu trả lời dựng ở server bằng mẫu vi/en (đề xuất), hay trả cấu trúc để frontend dịch bằng i18n.
- Số tin gần nhất gửi kèm cho Gemini; cách xử lý khi có quá nhiều khóa đang mở (ví dụ lọc trước theo độ giống).
- Tên controller, tên endpoint, thư mục feature frontend.
- Cách hiển thị ô sửa ✎ cho tên lớp, ngày học, sĩ số và lịch tuần. Nên dùng lại các ô nhập sẵn có, ví dụ bộ chọn ca lấy danh sách qua `timetableApi`. Không import component riêng của `features/coordinator`. ✎ ở khóa học và mentor đã chốt là lệnh "hỏi lại" (mục 7).
- Con số cụ thể của các giới hạn và timeout.

---

## 19. Các quyết định người soạn tự chọn (chủ sản phẩm cần kiểm tra)

1. Admin cũng dùng được trợ lý (cùng quyền với API tạo lớp).
2. Nút nổi có trên mọi trang của Coordinator và Admin; giữ cuộc trò chuyện khi chuyển trang.
3. Lịch tuần không cho "để sau".
4. Tên mẫu `<Tên khóa> - Lớp <NN>`. Tên tự đặt trùng thì chỉ cảnh báo.
5. Mentor được hỏi một lần, kèm tối đa 5 người rảnh.
6. Ngôn ngữ trả lời theo ngôn ngữ giao diện.
7. Mỗi cuộc tối đa 20 tin của coordinator, 1.000 ký tự mỗi tin. Giới hạn tần suất 10/phút và 200/ngày mỗi người.
8. Xóa là xóa cứng nội dung ngay (không có thùng rác hay hoàn tác), giữ dòng tóm tắt. Có ghi nhật ký việc xóa.
9. Thống kê là một thẻ trên trang tổng quan Admin, tính trong 30 ngày gần nhất.
10. 👍/👎 không có ô ghi chú.
11. Nhật ký tạo lớp dùng hành động `Class.Created`, chi tiết ghi rõ "qua trợ lý AI".
12. **Đổi so với điều đã nói trong trao đổi:** giới hạn mỗi ngày **đếm trong bộ nhớ** (giống AI luyện nói), **không** đếm từ database. Lý do: nếu đếm từ tin nhắn đã lưu, người dùng xóa cuộc trò chuyện là lách được giới hạn.
13. AI chỉ trả những gì tin mới nhất nhắc tới; ô `null` giữ nguyên giá trị cũ.
14. Lịch tuần cho phép mỗi thứ một giờ khác nhau, giống mô hình lịch hiện có.
15. Bấm Tạo lớp khi mentor còn trống thì coi như "để sau".
16. Không hỏi link phòng học và ghi chú buổi học.
17. Danh sách khóa gồm mọi khóa đang mở, không lọc theo người phụ trách chương trình.
18. Chưa cấu hình Gemini thì trả 503 kèm thông báo rõ.

Thêm sau lượt review (2026-11-25):

19. Trường chưa cấu hình ca thì trợ lý nhận giờ tự do, giống luồng thủ công.
20. ✎ Khóa học và Mentor trả nút lựa chọn ngay, không gọi AI, không tính vào giới hạn 20 tin.
21. Xóa trắng tên lớp thì quay về tên mẫu.
22. Đổi lịch tuần hoặc ngày khi chưa có mentor thì gợi ý lại mentor.
23. Thời gian phản hồi trung bình chỉ tính lượt thành công.
24. Không thêm khóa riêng theo mentor; trigger `session_schedule_overlap` là chốt chặn cuối (xem mục 17).
25. Xóa hội thoại và job hết hạn dùng EF, không dùng SQL thô, để dòng nhật ký của việc xóa được lưu cùng lần.

Thêm sau lượt rà soát thứ hai (2026-11-25):

26. Lịch sử gửi kèm cho Gemini chỉ gồm tin do coordinator gõ.
27. Họ tên mentor có được lưu trong nội dung chat; email và số điện thoại thì không (mục 9.3).
28. Trạng thái khung chat đặt ở provider gốc của ứng dụng, không đặt trong layout (mục 15).
29. Gửi tin vào cuộc trò chuyện đã tạo lớp thì bị từ chối (409).

Thêm sau lượt rà soát thứ ba (2026-11-25):

30. Xem trước số buổi bằng cách đếm ngày (`CountSessions`), không dùng `ClassSessionPlan.Build`.
31. Gợi ý mentor dùng đúng bộ lọc của `MentorScheduleConflictChecker.EnsureAsync`.
32. Lệnh xác nhận kiểm lại trạng thái cuộc trò chuyện và tính lại tên mẫu bên trong khóa.
33. Câu lỗi cố định có mã và được dịch ở frontend; câu lỗi thay đổi theo trường hợp do server viết theo ngôn ngữ của request.

Thêm sau lượt rà soát thứ tư (2026-11-25):

34. Trợ lý có model riêng (`Assistant:Model`, mặc định theo `Gemini:Model`), không dùng chung `FastModel` của luyện nói.
35. Tắt "thinking" của Gemini cho trợ lý (`Assistant:ThinkingBudget` = 0) để mỗi lượt chat nhanh.
36. Chỉ gợi ý và kiểm trùng lịch mentor khi đã có khóa học, lịch tuần và ngày học.

Thêm sau lượt rà soát thứ sáu (2026-11-26):

37. Bản nháp gửi về giao diện cho phép một thứ chưa có giờ, để thẻ nháp hiện được "chưa có giờ".
38. Nút chọn ca do server áp (lệnh `ApplySlot`): điền giờ cho mọi thứ đang thiếu giờ hoặc lệch ca. Ca gợi ý khi giờ lệch cũng có nút chọn.
39. Chỉ kiểm tên lớp khi đã có tên (tự đặt, hoặc tên mẫu đã tính được).

---

# Phần II — Mở rộng: tạo chương trình và khóa học (Đợt 2 · Thiết kế 2026-11-28, đã duyệt 2026-11-30)

> Mọi thứ Phần I (và `docs/development/academic-assistant-plan-part1.md`) đã chốt vẫn giữ nguyên, trừ chỗ Phần II ghi rõ là mở rộng hoặc thay đổi.

## II.1. Mục đích và lý do

1. **Điểm nhấn demo** trước hội đồng: dựng trọn một lớp từ con số 0 (chương trình → khóa → lớp) chỉ bằng chat.
2. **Nhanh hơn cho Coordinator:** khi muốn tạo lớp cho một khóa chưa có, hôm nay phải rời khung chat sang trang
   Programs, tạo chương trình, tạo khóa, rồi quay lại chat.
3. Lý do 1 và 2 là **người soạn suy ra** từ Phần I; chủ sản phẩm chỉ nói "chatbox AI hỗ trợ tạo toàn bộ".

---

## II.2. Mục tiêu, không làm, điều phải tránh

### II.2.1 Mục tiêu

- Trong **một** cuộc trò chuyện, tạo được: chỉ một chương trình; chỉ một khóa học; chỉ một lớp; hoặc cả chuỗi
  chương trình → khóa → lớp.
- Sau khi tạo chương trình hoặc khóa học, trợ lý **hỏi xác nhận** có làm bước tiếp không (không tự đi tiếp, không chỉ "gợi ý").
- Chỉ hỏi những ô **bắt buộc** (mục II.5.3). Ô không bắt buộc: người dùng tự nói thì ghi nhận.
- Thông tin người dùng gõ sớm cho bước sau (ví dụ lịch "2 4 6 19h-21h" khi đang tạo chương trình) được **giữ lại** và
  điền vào bước sau.
- Thống kê cho Admin có thêm số chương trình và số khóa học tạo qua trợ lý.

### II.2.2 Không làm trong đợt này

- Sửa, xóa, lưu trữ, kích hoạt chương trình hay khóa học qua chat. Kích hoạt chương trình vẫn làm ở trang Programs.
- Tạo **nhiều** khóa học hay **nhiều** lớp trong một cuộc trò chuyện. Tối đa mỗi cuộc: 1 chương trình, 1 khóa, 1 lớp.
- Hỏi mô tả, mục tiêu đầu ra, link Hope School.
- Mở lại một cuộc đã bấm [Không] để làm tiếp. Muốn làm tiếp thì mở cuộc mới; bước khóa/lớp chọn được chương trình
  hoặc khóa đã có.
- Mọi điều Phần I mục 2.2 đã loại (streaming, function calling, ngày lễ…).

### II.2.3 Điều phải tránh (làm vậy là hỏng, dù tính năng vẫn chạy)

- AI tự ghi dữ liệu, hoặc có đường ghi nào ngoài ba nút xác nhận.
- Tạo chương trình thiếu ngày, khóa học thiếu trình độ, hay bỏ qua bất kỳ quy tắc nào form thủ công đang kiểm.
- **Để AI tự đoán trình độ** khi người dùng không nói rõ một trong ba tên trình độ.
- Đi tiếp sang bước sau mà không hỏi người dùng.
- Một lần bấm tạo ra nhiều hơn một thứ.
- Làm hỏng bản nháp lớp đang lưu của các cuộc trò chuyện cũ.
- Thống kê bị giảm khi chương trình/khóa/lớp tạo qua trợ lý sau đó bị xóa.

---

## II.3. Ràng buộc từ hệ thống hiện tại

| Chủ đề | Sự thật trong code | File |
|---|---|---|
| Tạo chương trình | Tên bắt buộc (≤200), **ngày bắt đầu và kết thúc bắt buộc**, kết thúc ≥ bắt đầu; mô tả ≤2000, link Hope School ≤255 không bắt buộc. Luôn tạo ở trạng thái **Draft**. Người tạo là Coordinator đang hoạt động thì thành coordinator phụ trách; Admin tạo thì để trống. Không có ràng buộc trùng tên | `Features/Programs/Commands/CreateProgram/*` |
| Tạo khóa học | Chương trình phải tồn tại và chưa Completed/Archived (`AcademicDeliveryPolicy.RequireOpenProgram`). Tên bắt buộc (≤200), **trình độ bắt buộc** (`CourseLevel`: Beginner, Elementary, Intermediate); mục tiêu ≤500, mô tả ≤2000 không bắt buộc. Luôn tạo ở trạng thái **Active**. Không có ràng buộc trùng tên | `Features/Courses/Commands/CreateCourse/*`, `Helix.Domain/Enums/CourseLevel.cs` |
| Nhãn trình độ (vi) | Nhập môn = Beginner, Sơ cấp = Elementary, Trung cấp = Intermediate (`academic.level.*` trong `vi.json`) | `frontend/src/shared/i18n/locales/vi.json` |
| Quyền | Admin và Coordinator gọi được `POST /api/programs` và `POST /api/courses` | `ProgramsController.cs`, `CoursesController.cs` |
| Nhãn audit | `Program.Created` và `Course.Created` đã có nhãn. `audit-labels.unit.test.mjs` tìm `AuditAction => "…";` bằng biểu thức chính quy, nên **mỗi command phải khai báo một chuỗi cố định** | `AuditActionLabels.cs`, `frontend/scripts/audit-labels.unit.test.mjs` |
| Lớp trong chương trình Draft | Được phép (chỉ chặn Completed/Archived). Kiểm mentor trùng lịch cho lớp Draft đã xử lý bằng buổi học dự kiến | `ClassCreationCore.cs`, `ClassAssistantDraftEvaluator.cs` |
| Trợ lý hiện tại | Một bản nháp lớp (`ClassAssistantDraft`, lưu JSON ở `assistant_conversations.current_draft`). Lệnh xác nhận `ConfirmClassAssistantDraftCommand` (`AuditAction => "Class.Created"`). Trạng thái cuộc: `drafting`/`completed`; `completed` hôm nay đồng nghĩa "đã tạo lớp". Loại tin: `text`, `draft_edit`, `error`, `class_created` (check constraint) | `Features/ClassAssistant/*`, `AssistantConversationConfiguration.cs` |
| Thống kê hiện tại | "Lớp tạo qua trợ lý" và "Tỷ lệ tạo lớp thành công" đếm theo `status = completed` | `GetClassAssistantStatsQueryHandler.cs` |
| Route chi tiết | Coordinator: `/coordinator/programs/:programId`, `/coordinator/courses/:courseId`. Admin: `/admin/academic/programs/:programId`, `/admin/academic/courses/:courseId` | `frontend/src/app/App.tsx` |
| Thời điểm làm | Toàn bộ trợ lý tạo lớp **chưa commit** và chưa test tay xong. Phần II làm **sau khi** phần tạo lớp đã được duyệt và commit | |

---

## II.4. Các cách đã cân nhắc

### II.4.1 Trải nghiệm (chủ sản phẩm chọn **B**, 2026-11-28)

| Cách | Mô tả | Được | Mất |
|---|---|---|---|
| A. Một câu, một nút | Một bản nháp 3 tầng, một nút [Tạo tất cả] trong một giao dịch | Ấn tượng nhất | Thay đổi lớn nhất; một lỗi nhỏ ở phần lớp chặn luôn chương trình; tạo riêng chương trình phải thêm nhánh |
| **B. Từng bước trong một cuộc** ✅ | Tạo lần lượt, mỗi bước một nút; sau mỗi bước hỏi có làm tiếp không | Tự nhiên; mỗi nút tạo đúng một thứ; tạo riêng từng thứ được | Một cuộc tạo được nhiều thứ, phải đổi cách tính "đã xong" và thống kê |
| C. Mỗi cuộc một thứ | Tạo chương trình, khóa, lớp ở ba cuộc khác nhau | Đơn giản nhất | Dựng từ đầu cần ba cuộc, kém ấn tượng |

### II.4.2 Cách xây (chủ sản phẩm chọn **H1**, 2026-11-28)

| Cách | Mô tả | Được | Mất |
|---|---|---|---|
| **H1. Một bản nháp, đổi loại theo bước** ✅ | Bản nháp có thêm `target` (chương trình / khóa / lớp). Chỉ phần đang soạn được kiểm và hiện thẻ; phần cho bước sau được giữ lại | Giữ khung hiện có (một thẻ, một nút, một việc); mỗi bước kiểm như form thủ công; dễ test | Gemini phải đọc thêm ô của chương trình và khóa; cần migration nhỏ |
| H2. Ba bản nháp song song | Hiện tới 3 thẻ cùng lúc, bấm tạo từ trên xuống | Thấy toàn cảnh ngay | Bản nháp khóa trỏ tới chương trình chưa tồn tại; sửa tầng trên phải kiểm lại tầng dưới; chật trong khung 420px |
| Loại: trợ lý riêng cho chương trình/khóa | Mở cuộc khác cho mỗi loại | Không đụng luồng lớp | Trái với "từng bước trong **một** cuộc" |

---

## II.5. Trải nghiệm chi tiết

### II.5.1 Ba cách bắt đầu

| Câu gõ (ví dụ) | Bản nháp mở ra |
|---|---|
| "tạo chương trình Hope 2027 từ 1/1 đến 30/6/2027" | chương trình |
| "tạo khóa AI nhập môn trong Hope 2027" | khóa học |
| "tạo lớp AI cơ bản, 2 4 6 19h-21h" | lớp (như hiện nay) |

Câu không nói rõ loại thì mặc định là **lớp**, giữ đúng hành vi hiện tại.

### II.5.2 Đi lên khi thứ cần dùng chưa có

- Đang soạn **lớp**, tên khóa gõ vào không khớp khóa nào (hoặc khớp nhiều khóa): ngoài các nút khóa gần giống như hôm nay,
  có thêm nút **[Tạo khóa mới "AI cơ bản"]**. Bấm thì bản nháp chuyển sang loại **khóa học**, tên khóa điền sẵn;
  mọi thông tin của lớp (lịch, ngày, mentor, sĩ số) được giữ lại.
- Đang soạn **khóa học**, tên chương trình không khớp: có nút **[Tạo chương trình mới "Hope 2027"]**, tương tự.
- Đang soạn **khóa học** mà chưa nói chương trình: trợ lý hỏi "Khóa này thuộc chương trình nào?" kèm nút của tối đa 5
  chương trình còn mở, mới tạo gần nhất trước, và nút **[Tạo chương trình mới]** (tên để trống, hỏi sau). **(đề xuất)**
- Người dùng gõ thẳng "tạo chương trình mới trước đã" giữa chừng: chuyển loại như trên, giữ thông tin.

### II.5.3 Phần bắt buộc và cách hỏi

| Loại | Trợ lý hỏi (bắt buộc) | Ghi nhận nếu người dùng tự nói | Hệ thống tự đặt |
|---|---|---|---|
| Chương trình | tên; ngày bắt đầu; ngày kết thúc | mô tả; link Hope School | trạng thái Active (coordinator đã duyệt bảng tổng hợp trước khi bấm Tạo; form thủ công vẫn tạo Draft); coordinator phụ trách như form thủ công |
| Khóa học | chương trình; tên; **trình độ** | mục tiêu đầu ra; mô tả | trạng thái Active |
| Lớp | như Phần I | như Phần I | như Phần I |

**Trình độ:** chỉ nhận khi câu gõ chứa đúng một trong các tên sau (không phân biệt hoa thường, có dấu hay không):
"nhập môn"/"beginner" → Beginner; "sơ cấp"/"elementary" → Elementary; "trung cấp"/"intermediate" → Intermediate.
Từ khác (ví dụ "cơ bản") hoặc không nói: trợ lý hỏi kèm ba nút **[Nhập môn] [Sơ cấp] [Trung cấp]** (nhãn theo ngôn ngữ
giao diện; bản tiếng Anh dùng Beginner/Elementary/Intermediate). Việc so khớp này do **server** làm (mục II.7.2), không để AI đoán.

### II.5.4 Câu hỏi xác nhận sau mỗi bước

- Tạo xong **chương trình**: "Đã tạo chương trình {tên}. Bạn có muốn tạo khóa học cho chương trình này không?" **[Có] [Không]**
- Tạo xong **khóa học**: "Đã tạo khóa {tên}. Bạn có muốn tiếp tục tạo lớp cho khóa này không?" **[Có] [Không]**
- Tạo xong **lớp**: như hiện nay; cuộc trò chuyện kết thúc, không hỏi.
- **[Có]:** bản nháp chuyển xuống loại kế tiếp, điền sẵn chương trình/khóa vừa tạo và mọi thông tin đã giữ lại; trợ lý trả
  lời theo mẫu như một lượt bình thường (hỏi phần còn thiếu). Không gọi AI.
- **[Không]:** cuộc trò chuyện kết thúc (ô nhập khóa, như cuộc đã tạo lớp hôm nay). Không gọi AI.
- Gõ "có"/"ok" hay "không" thay cho bấm nút cũng được: AI đọc ra ý định xác nhận/hủy như hôm nay (mục II.7.1).
  Gõ luôn thông tin của bước sau ("có, khóa AI nhập môn") thì tính là **[Có]** cộng thông tin đó. **(đề xuất)**
- Bấm [Có]/[Không] và mọi nút lựa chọn **không tính** vào giới hạn 20 tin. **(đề xuất)**
- Đang chờ câu trả lời Có/Không thì **không có thẻ nháp** và không có nút tạo.
- Đang chờ mà người dùng gõ việc khác (ví dụ muốn tạo thêm một chương trình nữa): trợ lý nhắc lại câu hỏi Có/Không;
  muốn tạo thứ khác thì mở cuộc mới (mục II.2.2). **(đề xuất)**

### II.5.5 Trùng tên (cảnh báo, không chặn)

- Chương trình: đã có chương trình **cùng tên** (so khớp không phân biệt hoa thường và dấu, bỏ khoảng trắng thừa) chưa
  Completed/Archived → cảnh báo không chặn, kèm nút **[Dùng chương trình đã có]**. Bấm thì bỏ qua bước tạo chương trình
  và sang thẳng bản nháp khóa học với chương trình đó (không hỏi Có/Không, vì người dùng vừa chọn).
- Khóa học: đã có khóa **cùng tên trong cùng chương trình**, chưa Archived → cảnh báo kèm **[Dùng khóa đã có]**, bấm thì
  sang thẳng bản nháp lớp.

### II.5.6 Kết thúc cuộc trò chuyện

Cuộc trò chuyện chuyển `completed` khi: tạo xong lớp; hoặc người dùng trả lời **Không** ở câu hỏi xác nhận. Giới hạn 20 tin
do người dùng gõ mỗi cuộc giữ nguyên.

---

## II.6. Bản nháp (H1)

- Bản nháp lưu JSON ở `current_draft` như hôm nay, nhưng có thêm:
  - `target`: `program` | `course` | `class` — phần đang soạn;
  - `awaiting`: `null` | `course` | `class` — đang chờ câu trả lời Có/Không cho bước kế tiếp;
  - phần **chương trình**: `programId` (chương trình có sẵn được chọn cho khóa), `programText`, `newProgramName`,
    `programStartDate`, `programEndDate`, `programDescription`, `hopeSchoolLink`;
  - phần **khóa học**: `newCourseName`, `courseLevel`, `courseGoal`, `courseDescription` (khóa có sẵn vẫn là `courseId`/`courseText` của lớp);
  - phần **lớp**: giữ nguyên các trường hiện có.
- Mọi phần được giữ cùng lúc; chỉ phần của `target` được kiểm và hiện thẻ. Đó là cách "giữ thông tin cho bước sau".
- Bản nháp cũ (dạng phẳng, chỉ có trường lớp) phải đọc được như `target = class`, `awaiting = null`. **Không** viết migration
  sửa JSON cũ.
- Tạo xong chương trình: `programId` = id mới, `newProgramName` xóa đi, `awaiting = course`. Tạo xong khóa: `courseId` = id mới,
  `newCourseName` xóa đi, `awaiting = class`.
- Payload của mỗi tin (thẻ nháp mà giao diện vẽ) có thêm `target`, và nội dung thẻ theo đúng loại đó. Payload cũ không có
  `target` thì coi là `class`.

Tên trường JSON cụ thể do người làm đặt; yêu cầu là đọc lại được và dùng chung `ClassAssistantJson.Options`.

---

## II.7. Đọc hiểu bằng Gemini

### II.7.1 Khuôn JSON (`responseSchema`)

Giữ một lần gọi mỗi lượt gõ, `temperature` 0, không function calling. Thêm vào khuôn:

| Trường | Ý nghĩa |
|---|---|
| `target` | `program` \| `course` \| `class` \| `null` (không nói rõ thì `null`, server giữ loại hiện tại; cuộc mới thì `class`) |
| `programText` | tên chương trình người dùng nhắc tới (để tìm chương trình có sẵn hoặc làm tên chương trình mới) |
| `programStartDate`, `programEndDate` | ngày của chương trình (dạng ISO), tách khỏi ngày của lớp |
| `programDescription`, `hopeSchoolLink` | chỉ khi người dùng tự nói |
| `newCourseName` | tên khóa người dùng muốn **tạo mới** |
| `courseLevelText` | **nguyên văn** chữ người dùng nói về trình độ; AI không quy đổi |
| `courseGoal`, `courseDescription` | chỉ khi người dùng tự nói |

Ý định (`intent`) giữ bốn giá trị hiện có; khi `awaiting` khác `null`, `Confirm` nghĩa là Có, `Cancel` nghĩa là Không.

Prompt gửi kèm danh sách chương trình chưa Completed/Archived (chỉ id và tên) và danh sách khóa như hôm nay. Không gửi
thêm dữ liệu cá nhân nào. Tăng `PromptVersion`.

### II.7.2 Việc server làm (không giao cho AI)

- Quy đổi `courseLevelText` sang `CourseLevel` theo đúng bảng ở mục II.5.3; không khớp thì để trống và hỏi bằng nút.
- Tìm chương trình theo `programText` cùng cách tìm khóa hôm nay (không dấu, từ ≥3 ký tự khớp đầu từ); một kết quả thì
  chọn, nhiều kết quả thì nút chọn, không có thì nút [Tạo chương trình mới "…"].
- Quyết định chuyển `target` (mục II.5.2): AI chỉ báo ý định; server kiểm điều kiện rồi mới chuyển.

---

## II.8. Kiểm tra từng loại bản nháp

Evaluator theo từng loại; bản nháp lớp dùng nguyên `ClassAssistantDraftEvaluator`. Mỗi loại kiểm **mọi** quy tắc của
validator và handler thủ công tương ứng, vì lệnh xác nhận không đi qua validator của MediatR.

| Loại | Thiếu (hỏi lại) | Vấn đề chặn | Cảnh báo |
|---|---|---|---|
| Chương trình | tên; ngày bắt đầu; ngày kết thúc | tên quá 200; ngày kết thúc trước ngày bắt đầu; mô tả quá 2000; link quá 255 | trùng tên (II.5.5) |
| Khóa học | chương trình; tên; trình độ | chương trình không tìm thấy hoặc đã Completed/Archived; tên quá 200; mục tiêu quá 500; mô tả quá 2000 | trùng tên trong chương trình (II.5.5) |
| Lớp | như Phần I | như Phần I | như Phần I |

Mã vấn đề mới viết theo kiểu `snake_case` như hiện có; câu chữ do `ClassAssistantReplyComposer` viết theo ngôn ngữ request
và đi vào `Notices` của payload như vừa làm cho bản nháp lớp.

---

## II.9. Xác nhận và ghi dữ liệu

- Ba lệnh, ba endpoint, vì mỗi command phải khai báo **một** `AuditAction` cố định (mục II.3):

| Endpoint | Command | `AuditAction` / `AuditEntityType` |
|---|---|---|
| `POST /api/class-assistant/conversations/{id}/confirm-program` | xác nhận bản nháp chương trình | `Program.Created` / `Program` |
| `POST /api/class-assistant/conversations/{id}/confirm-course` | xác nhận bản nháp khóa học | `Course.Created` / `Course` |
| `POST /api/class-assistant/conversations/{id}/confirm` (giữ nguyên) | xác nhận bản nháp lớp | `Class.Created` / `Class` |

- Mỗi lệnh: kiểm vai trò (`ClassAssistantAccess`), kiểm `expectedVersion`, kiểm `target` đúng loại và `awaiting = null`
  (sai thì 409 `ASSISTANT_DRAFT_INVALID`), kiểm lại bản nháp **bên trong giao dịch** bằng truy vấn `AsNoTracking`, rồi tạo.
- Tạo bằng **phần lõi dùng chung** tách từ `CreateProgramCommandHandler` và `CreateCourseCommandHandler`, giống cách Task 8
  trong `academic-assistant-plan-part1.md` đã tách `ClassCreationCore`: luồng thủ công đổi sang gọi phần lõi, **không đổi hành vi**.
- Trong cùng lần lưu cuối: thêm tin hệ thống `program_created` / `course_created` (payload: id, tên, và hai lựa chọn Có/Không);
  cập nhật bản nháp (mục II.6), `title` của cuộc, `created_program_id`/`created_course_id` và mốc thời gian (mục II.10);
  `Enrich` audit trước lần lưu đó. Lỗi thì không lưu gì.
- Bấm hai lần không tạo trùng: lần hai sai `expectedVersion` → 409, như bản nháp lớp hôm nay.
- **Có/Không** đi qua `PUT conversations/{id}/draft` như các nút khác, với trường mới trong `ClassAssistantDraftEdit`
  (ví dụ `continueNext: true` / `finish: true`); kèm các trường mới cho nút chọn: `programId`, `courseLevel`,
  `createProgram` (tên), `createCourse` (tên), `useExisting`. Không gọi AI, không tính vào 20 tin.
- Các ô ✎ của thẻ chương trình/khóa cũng đi qua `PUT conversations/{id}/draft`, với trường sửa mới: `programName`,
  `programStartDate`, `programEndDate`, `newCourseName`, `courseLevel`, `reaskProgram` (✎ Chương trình của thẻ khóa,
  giống `reaskCourse`). Giá trị không đổi thì không gửi, như thẻ lớp.

---

## II.10. Lưu trữ (một migration)

- `assistant_messages.kind` thêm `program_created`, `course_created` (cập nhật check constraint).
- `assistant_conversations` thêm:
  - `created_program_id`, `created_course_id`: FK tới `programs`/`courses`, **ON DELETE SET NULL** như `created_class_id`;
  - `program_created_at`, `course_created_at`, `class_created_at`: thời điểm tạo, **không bao giờ bị xóa**, kể cả khi xóa nội dung
    cuộc hay xóa bản ghi đã tạo. Thống kê đếm theo ba cột này. **(đề xuất)**
- Migration điền `class_created_at` cho các cuộc `completed` sẵn có: lấy `created_at` của tin `class_created` của cuộc đó,
  không có thì lấy `last_message_at`.
- Xóa nội dung (`ClassAssistantContentPurge`) và job hết hạn giữ nguyên; các cột mới thuộc phần "dòng tóm tắt" được giữ.
- Nhắc lại: production không tự chạy migration; tài liệu deploy ghi thêm migration mới.

---

## II.11. Lịch sử và thống kê

- **Tiêu đề cuộc:** tên của thứ được tạo **gần nhất** (lớp, nếu không thì khóa, nếu không thì chương trình); chưa tạo gì thì
  giữ cách hiện tại (câu gõ đầu). **(đề xuất)**
- DTO cuộc trò chuyện thêm `createdProgramId`, `createdCourseId`, `createdProgramRemoved`, `createdCourseRemoved` (như
  `createdClassRemoved`), để tin "Đã tạo…" hiện [Mở chương trình]/[Mở khóa học] hoặc "Đã bị xóa".
- **Thống kê Admin** (30 ngày, theo cuộc tạo trong khoảng):
  - thêm "Chương trình tạo qua trợ lý" (đếm `program_created_at`), "Khóa học tạo qua trợ lý" (đếm `course_created_at`);
  - "Lớp tạo qua trợ lý" đổi sang đếm `class_created_at`;
  - "Tỷ lệ tạo thành công" đổi nghĩa thành: số cuộc đã tạo **ít nhất một thứ** / tổng số cuộc. **(đề xuất)**
  - Các ô khác giữ nguyên.

---

## II.12. Giao diện

- **Thẻ nháp** theo `target`:
  - chương trình: Tên ✎, Thời gian ✎ (hai ô ngày), Mô tả (chỉ hiện khi có), nút **[Tạo chương trình]**;
  - khóa học: Chương trình (✎ = hỏi lại chương trình), Tên ✎, Trình độ ✎ (ba nút), nút **[Tạo khóa học]**;
  - lớp: như hiện nay.
  - Mọi thẻ hiện `Notices` (vấn đề chặn/cảnh báo) và dòng chân thẻ như thẻ lớp hiện nay.
- **Tin "Đã tạo…"** cho chương trình/khóa: khung xanh như tin tạo lớp, có link mở trang chi tiết và hai nút **[Có] [Không]**
  ngay dưới (chỉ ở tin mới nhất, chỉ khi `awaiting` khác `null`, khóa khi đang gửi).
- `ClassAssistantDock` nhận đường dẫn cho cả ba loại (thay cho một `classLink`):
  - Coordinator: `/coordinator/programs/{id}`, `/coordinator/courses/{id}`, `/coordinator/classes/{id}`;
  - Admin: `/admin/academic/programs/{id}`, `/admin/academic/courses/{id}`, `/admin/academic/classes/{id}`.
- Tạo xong chương trình/khóa thì layout invalidate dữ liệu học vụ như khi tạo lớp (`invalidateAcademicOperations`).
- Nút lựa chọn mới dùng `DraftChoice.field`: `program`, `newProgram`, `newCourse`, `level`, `useExisting`, `continue`, `finish`.
- Tiêu đề khung chat: "Trợ lý tạo lớp" đổi thành "Trợ lý học vụ" / "Academic assistant". **(đề xuất)**
- Mọi chữ hiển thị trong `vi.json`/`en.json`; không ký tự tiếng Việt trong `.ts/.tsx`; không `confirm(`.

---

## II.13. Kiểm thử

**Backend (xUnit + Moq)**, tối thiểu:
- Evaluator chương trình/khóa: thiếu từng ô bắt buộc; ngày ngược; quá độ dài; chương trình Completed/Archived; trùng tên là cảnh báo.
- Quy đổi trình độ: đủ sáu từ khóa (có dấu/không dấu, vi/en); "cơ bản" → trống và có ba nút.
- Chuyển `target` đi lên (lớp → khóa → chương trình) giữ nguyên thông tin lớp.
- Ba lệnh xác nhận: tạo đúng một thứ; 409 khi sai version, sai `target`, hoặc đang `awaiting`; lỗi thì không lưu gì; audit
  đúng action; tin hệ thống đúng loại.
- Có/Không: [Có] chuyển xuống loại kế tiếp, điền sẵn id vừa tạo; [Không] → `completed`; không gọi AI; không tính 20 tin.
- Đọc bản nháp và payload cũ (không có `target`) như bản nháp lớp.
- Thống kê: đếm theo ba cột thời điểm; xóa chương trình/khóa/lớp sau đó không làm giảm số; migration điền `class_created_at`.
- Luồng thủ công `CreateProgram`/`CreateCourse` sau khi tách lõi: các test cũ vẫn pass.
- `AuditActionLabelCoverageTests` và `npm run test:audit-labels` vẫn pass (không thêm action mới).

**Frontend:** `typecheck`, `lint`, `build`, `test:quality`, `test:routes`, `test:i18n`, `test:e2e` (số phát hiện không tăng so với mốc).

**Kiểm tay (kịch bản demo mới):** dựng từ đầu chương trình → khóa → lớp trong một cuộc; trả lời [Không] sau chương trình;
đi lên từ lớp khi khóa chưa có; gõ "cơ bản" thấy ba nút trình độ; trùng tên thấy cảnh báo và [Dùng … đã có].

---

## II.14. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| AI đọc nhầm loại ("tạo lớp cho chương trình X" bị hiểu là tạo chương trình) | `target` chỉ là gợi ý; server chỉ chuyển khi có tên mới không khớp hoặc người dùng nói rõ; luôn có nút để quay lại |
| Ngày của chương trình lẫn với ngày của lớp | Khuôn JSON tách hai cặp ngày; prompt có ví dụ cả hai |
| 20 tin không đủ cho cả chuỗi | Nút bấm không tính; trường hợp xấu thì mở cuộc mới, chọn chương trình/khóa đã có |
| Bản nháp/payload cũ không đọc được | Test riêng cho dạng cũ (mục II.13) |
| Prompt dài hơn (thêm danh sách chương trình) | Chỉ id và tên, chỉ chương trình còn mở |

---

## II.15. Quyết định (Đợt 2)

**Chủ sản phẩm chốt (2026-11-28):**
1. Trợ lý tạo được chương trình, khóa học và lớp ("chatbox AI hỗ trợ tạo toàn bộ").
2. Trải nghiệm **B**: từng bước trong một cuộc trò chuyện.
3. Sau mỗi bước trợ lý **hỏi xác nhận** "Bạn có muốn…" với [Có]/[Không], không dùng kiểu gợi ý.
4. Chỉ hỏi ô bắt buộc; trình độ không rõ thì hỏi bằng ba nút; trùng tên chỉ cảnh báo kèm nút dùng cái đã có;
   cuộc kết thúc khi tạo xong lớp hoặc trả lời Không; giữ giới hạn 20 tin; thống kê thêm số chương trình và khóa học.
5. Cách xây **H1**: một bản nháp, đổi loại theo bước.

**Người soạn đề xuất (chủ sản phẩm có thể đổi):**
6. Chương trình mới ở Draft, khóa mới Active, coordinator phụ trách theo đúng form thủ công.
7. Câu không nói rõ loại thì mặc định là lớp.
8. Gõ "có, khóa …" tính là Có kèm thông tin; nút Có/Không và nút lựa chọn không tính vào 20 tin.
9. Ba endpoint xác nhận riêng; dùng lại nhãn audit `Program.Created`, `Course.Created`.
10. Ba cột thời điểm tạo cho thống kê; "Tỷ lệ tạo thành công" = cuộc đã tạo ít nhất một thứ / tổng số cuộc.
11. Tiêu đề cuộc theo thứ tạo gần nhất; tiêu đề khung chat đổi thành "Trợ lý học vụ".
12. Không mở lại cuộc đã trả lời Không.
13. Đang chờ Có/Không mà gõ việc khác thì nhắc lại câu hỏi.
14. Khóa học chưa nói chương trình: hiện tối đa 5 chương trình còn mở, mới nhất trước, kèm [Tạo chương trình mới].

---

## II.16. Phần để người làm tự quyết

- Tên trường JSON của bản nháp và payload; cách tách file evaluator/composer.
- Có dùng `ExecuteLockedAsync` cho hai lệnh mới hay không, miễn là: lỗi thì không lưu gì, bấm hai lần không tạo trùng,
  xung đột trả 409 có mã.
- Câu chữ cụ thể của các câu hỏi và câu báo vấn đề (giữ đúng ý ở mục II.5).
- Cách trình bày thẻ nháp chương trình/khóa trong khung 420px.

---

# Phần III — Phụ lục

## Phụ lục A: trả lời nhanh khi bảo vệ

| Hội đồng hỏi | Trả lời ngắn |
|---|---|
| AI hiểu sai thì sao? | AI chỉ soạn bản nháp. Server kiểm tra lại toàn bộ như tạo thủ công; con người bấm xác nhận mới lưu |
| Lưu lịch sử ở đâu, cấu trúc ra sao? | PostgreSQL, 2 bảng (cuộc trò chuyện, tin nhắn), nối với người dùng và bản ghi đã tạo; nội dung tin không bao giờ bị sửa |
| Ai xem được lịch sử? | Chỉ người tạo cuộc trò chuyện; kiểm tra ở server. Admin chỉ thấy số tổng hợp |
| Có mã hóa không? | TLS khi truyền; AES-256 khi lưu (Supabase) |
| Lưu bao lâu, xóa thế nào? | 12 tháng rồi tự xóa nội dung; người dùng xóa được bất cứ lúc nào; dòng tóm tắt giữ để truy vết. Phù hợp quyền yêu cầu xóa dữ liệu của Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 |
| Gửi gì cho Google? | Câu coordinator gõ, bản nháp, tên chương trình/khóa và ca học; không gửi thông tin cá nhân mentor hay học viên. Dùng key trả phí thì Google không dùng để huấn luyện |
| Đo hiệu quả AI thế nào? | Thống kê tỷ lệ tạo thành công, thời gian phản hồi, token, tỷ lệ 👍/👎, theo phiên bản prompt |
| Sao không dùng AI agent gọi công cụ? | Chậm hơn, khó đoán, phải gửi thêm dữ liệu cá nhân cho Google. Kiến trúc hiện tại nâng cấp lên được khi cần |
| Sao tạo chương trình → khóa → lớp từng bước thay vì bấm 1 nút? *(Đợt 2)* | Mỗi nút tạo đúng 1 thực thể, bám sát form thủ công và audit `Program.Created` / `Course.Created` / `Class.Created`, lỗi ở tầng sau không làm mất tầng trước |
| Có để AI tự đoán trình độ khóa học không? *(Đợt 2)* | Không. Nếu người dùng không nói rõ 1 trong 3 tên trình độ, server giữ trống và hiện 3 nút cho người dùng bấm chọn |

## Phụ lục B: nguồn tham khảo bên ngoài

- [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms)
- [Gemini API: Data logging and sharing](https://ai.google.dev/gemini-api/docs/logs-policy)
- [Security at Supabase](https://supabase.com/security)
- [Supabase Pricing](https://supabase.com/pricing), [Production Checklist](https://supabase.com/docs/guides/deployment/going-into-prod)
- [IAPP: Vietnam's PDPL in focus](https://iapp.org/news/a/vietnams-pdpl-in-focus-what-to-know-and-watch-for)
