# Kế hoạch tăng tốc "lưu, kiểm và duyệt câu hỏi" từ tài liệu bằng AI

> Soạn ngày 2026-11-18, dựa trên log API thật của ngày này (`backend/src/Helix.API/Logs/log-20261118.txt`)
> và đọc code. Chưa có thay đổi code nào. Số liệu đo được ghi rõ là **đo**; số liệu dự kiến ghi rõ là **ước tính**
> và phải được đo lại trước khi coi là đạt.

## 1. Vấn đề

Coordinator tạo câu hỏi từ tài liệu bằng AI rồi lưu, kiểm và duyệt. Ba bước sau cùng quá chậm: một tài liệu 30 câu
mất khoảng 3,7 phút chỉ cho lưu, kiểm và duyệt (chưa kể bước AI sinh câu).

Số liệu **đo** từ log (từ 10:00 ngày 2026-11-18):

| Bước | Số lần | Mỗi lần (trung vị) | Tổng |
|---|---|---|---|
| Duyệt một câu (`POST /entries/q-N/approve`) | 238 | 2,6 s | 10,7 phút |
| Tải lại câu vừa duyệt (`GET /entries/q-N`) | 238 | 0,86 s | 3,4 phút |
| Lưu một lô bản nháp (`proposals/drafts`), không có AI | 41 | 14,6 s | 10 phút |
| Kiểm một lô (`checks-batch`) | 41 | 9,1 s | 6,3 phút |
| AI sinh câu từ tài liệu (`run`) | 8 | 33 s | 4 phút |

Thêm hai quan sát: một lần lưu nhóm lớn (khoảng 18 đề xuất) mất **43 s**, tức khoảng 2,4 s mỗi đề xuất; và lỗi
`[ERR]` 500 xuất hiện khi trình duyệt hủy một lần tải danh sách (không ảnh hưởng luồng, chỉ gây nhiễu log).

## 2. Nguyên nhân

1. **Quá nhiều lượt gọi database cho mỗi câu.** DB ở Seoul, mỗi lượt khoảng 83 ms. **Đo thật** (mục 7): duyệt một câu
   là **21 lượt**, lưu một đề xuất khoảng 18,5 lượt, tải một câu 9 lượt. Duyệt gồm: lấy người dùng và ngân hàng, mở
   transaction và khóa, nạp câu, đọc báo cáo kiểm, tìm trùng, 6 lần `SaveChanges`, nạp lại nội dung đã niêm phong (hai
   truy vấn cộng một lần cho mỗi câu), nạp lại câu lần hai, hạ phiên bản cũ, đồng bộ nhãn, đọc lại phiên bản. 21 × 83 ms
   ≈ 1,7 s so với 2,6 s trên log thật (phần chênh là thời gian chạy trigger và xử lý trong DB).
2. **Duyệt từng câu một, rồi tải lại từng câu** (thêm `GET` 0,86 s). Giao diện lặp tuần tự trong
   `aiWorkspaceStore.ts` (`save("approve")`).
3. **Lưu bản nháp vẫn nặng theo từng đề xuất.** Handler đã gộp một khóa, một transaction cho cả lô, nhưng
   `CatalogProposalSaver.SaveAsync` chạy nhiều truy vấn cho mỗi đề xuất.
4. **Mọi thao tác ghi của catalog xếp hàng sau một khóa toàn cục** `pg_advisory_xact_lock('helix:catalog-authoring')`
   (`ApplicationDbContext.ExecuteCatalogAuthoringAsync`), nên chạy song song từ giao diện không giúp được, và người này
   lưu thì người khác phải chờ.
5. **Kiểm AI là hai lượt tuần tự theo thiết kế** (`DeepSeekCatalogReviewer`: giải độc lập rồi phản biện). Chiếm 5 đến
   7 s trong 9 s của một lô. Đây là phần hợp lý, chỉ có thể cho chạy chồng với việc khác.
6. **Giao diện chạy tuần tự:** với mỗi nhóm 6 câu, lưu rồi kiểm rồi sang nhóm sau (`AiQuestionWorkspacePage.tsx`).

## 3. Mục tiêu và cách đo

- Mục tiêu (chưa kiểm chứng): duyệt một câu từ 3,5 s (gồm tải lại) xuống **dưới 1 s**; một tài liệu 30 câu từ
  khoảng 3,7 phút xuống **khoảng 2 phút**.
- Chỉ số bền hơn thời gian: **số lệnh SQL** mỗi thao tác, vì độ trễ DB thay đổi theo ngày. Mỗi thao tác sẽ có "ngân
  sách" số lệnh, kiểm trong harness native để không chậm trở lại.
- Đo lại bằng cùng tài liệu `Đề TA.docx` và cùng công cụ tính thời gian từ log (cùng cách đã tính ở trên).
- **Không có migration, không đổi schema.** Mọi thay đổi chỉ ở code, nên không cần quy trình duyệt áp lên DB dùng chung.

## 4. Các gói công việc

Mỗi gói là một commit riêng, làm theo thứ tự. Không gói nào được coi là xong nếu chưa chạy test tương ứng.

### WP1. Đo số lệnh SQL (không đổi code sản phẩm)

- Thêm bộ đếm lệnh (`DbCommandInterceptor`) vào harness native `Helix.CatalogAcceptance` và một kịch bản đo cho:
  duyệt một câu, kiểm một lô (không tính AI, dùng bộ kiểm giả sẵn có), lưu một lô bản nháp, `GET` một câu.
- Kết quả đầu tiên là **số đo gốc**, ghi vào file này (mục 7). Sau mỗi gói sau, kịch bản này khẳng định số lệnh
  không vượt ngân sách.
- Nghiệm thu: có bảng số lệnh gốc; số đếm duyệt một câu nằm gần ước tính 27 (nếu lệch nhiều, mục 2 và các gói sau được
  điều chỉnh).

### WP2. Duyệt theo lô ở backend (hiệu quả lớn nhất)

- Endpoint mới `POST /{bank}/entries/approve-batch`, nhận tối đa 20 mục `{entryId, expectedUpdatedAt, qualityCheckId,
  reviewComment}`, trả về từng mục: `Approved` kèm câu đã duyệt, hoặc `Failed` kèm mã lỗi. Endpoint duyệt một câu **giữ
  nguyên** để thử lại và để tương thích.
- Thiết kế, dùng lại đúng các bước của duyệt một câu nhưng áp dụng cho cả nhóm:
  1. **Kiểm tra trước, chưa ghi gì:** nạp các mục, kiểm tra phiên bản (`CheckRevision`), trạng thái đã niêm phong, đọc
     tất cả báo cáo kiểm bằng một truy vấn, so dấu vân tay và phiên bản chính sách, tìm vấn đề bằng
     `FindingsForTargetsAsync` (đã có sẵn, dùng cho kiểm theo lô). Mục nào vi phạm thì ghi mã lỗi và bị loại khỏi
     nhóm, không làm hỏng mục khác.
  2. **Ghi trong một khóa và một transaction:** đặt trạng thái chờ duyệt, nạp lại nội dung đã niêm phong **bằng hai truy
     vấn cho cả nhóm** (thay cho nạp lại từng thực thể), thêm quyết định duyệt, hạ phiên bản cũ và các bộ cũ bằng một
     truy vấn mỗi loại, đánh dấu đã duyệt, đồng bộ nhãn, đọc lại phiên bản mới.
  3. **Đọc lại các câu đã duyệt bằng một lần** (`CatalogReader.EntriesAsync`, như bản lưu bản nháp theo lô) để bỏ hẳn
     các `GET` lẻ.
- **Điều phải giữ đúng như duyệt tuần tự:** hai mục trong cùng nhóm có cùng dấu vân tay trùng lặp thì chỉ mục đầu
  được duyệt, mục sau nhận `CATALOG_DUPLICATE_IN_BANK` (hiện nay làm tuần tự cũng ra kết quả này vì mục sau thấy
  bản đã duyệt của mục đầu).
- **Nguồn mã duy nhất:** duyệt một câu chuyển thành "nhóm một mục" của cùng lõi, để hai đường không lệch nhau và
  các test hiện có (`CatalogReviewRegressionTests`, `CatalogDetailLabel*`, harness native) tiếp tục bảo vệ cả hai.
- **Lỗi cấp database** (ví dụ trigger từ chối) hủy cả transaction; giao diện lùi về duyệt từng câu như hiện nay.
- Test: kết quả cuối **giống hệt** duyệt tuần tự trên cùng dữ liệu (trạng thái, quyết định duyệt, cờ phiên bản hiện
  hành, nhãn); nhóm lẫn mục bị chặn; báo cáo kiểm cũ; cần ghi chú khi có cảnh báo; trùng trong nhóm; số lệnh SQL trong ngân sách.
- Rủi ro (trung bình): logic niêm phong và băm nội dung do trigger DB tính. Giảm rủi ro bằng test "giống hệt tuần tự".

### WP3. Giao diện dùng duyệt theo lô

- `aiWorkspaceStore.ts` (`save("approve")`): sau khi lưu bản nháp theo lô, gọi duyệt theo lô cho từng nhóm tối đa 20,
  cập nhật `savedEntry` và `approvalFailure` từ kết quả từng mục; **không còn `GET` lẻ**.
- Lùi về đường hiện tại (duyệt từng câu) khi endpoint trả 404 hoặc khi cả nhóm lỗi, theo đúng mẫu đã dùng cho `checkBatch`.
- Giữ nguyên `catalogLiveAdapter.ts` và các chỗ duyệt đơn lẻ.
- Nghiệm thu: typecheck, lint, `test:quality`, `test:i18n`, các audit trình duyệt đang có cho AI workspace và catalog
  (cập nhật mock cho endpoint mới), kịch bản mới: nhóm có một mục bị chặn và nhóm bị lùi về từng câu.

### WP4. Chạy chồng kiểm AI với lưu

- Trong vòng lặp nhóm 6 câu của `AiQuestionWorkspacePage.tsx`, bắt đầu kiểm AI của nhóm N trong khi lưu nhóm N+1 (tối đa
  2 yêu cầu cùng lúc), giữ đúng thứ tự cập nhật trạng thái và việc hủy khi người dùng bấm dừng.
- **Giới hạn cần nói thẳng:** bước ghi báo cáo kiểm của nhóm N phải chờ khóa toàn cục nếu nhóm N+1 đang lưu, nên mức
  giảm dự kiến chỉ khoảng 20 đến 30% của pha lưu và kiểm (**ước tính**). Nếu số đo cho thấy ít hơn nhiều thì bỏ gói này.

### WP5. Lưu bản nháp ít truy vấn hơn

- Dựa vào số đo của WP1, gộp các truy vấn lặp theo từng đề xuất trong `CatalogProposalSaver.SaveAsync` (ví dụ tra
  nhãn, kiểm trùng, nạp kỹ năng) thành truy vấn theo cả nhóm. Cách làm cụ thể chỉ chốt sau khi có số đo.
- Mục tiêu: ngân sách số lệnh mỗi đề xuất giảm rõ rệt (con số chốt sau WP1).

### WP6. Hủy yêu cầu không còn là lỗi 500

- Khi `OperationCanceledException` xảy ra do `HttpContext.RequestAborted` (trình duyệt hủy), không ghi `[ERR]` và không
  trả 500. Sửa ở `UnhandledExceptionBehavior` và lớp xử lý ngoại lệ của API, giữ nguyên hành vi với các ngoại lệ khác.
- Test: hủy do client thì không ghi lỗi; ngoại lệ hủy do timeout nội bộ vẫn được ghi.

### Ngoài phạm vi (ghi lại để không quên)

- **Khóa toàn cục** của catalog (mục 2.4): thu hẹp theo ngân hàng hoặc theo mục là thay đổi lớn và rủi ro hơn,
  không làm trong kế hoạch này.
- **Mức trễ DB Seoul**: không điều chỉnh được từ code; kế hoạch này giảm số lượt gọi thay vì giảm độ trễ mỗi lượt.

## 5. Thứ tự và cổng

```
WP1 (đo, gốc) -> WP2 (duyệt theo lô, backend) -> WP3 (giao diện) -> WP4 (chạy chồng) -> WP5 (lưu nháp) -> WP6 (log)
                      |__ sau WP2 và WP3: đo lại bằng log thật với cùng tài liệu, so với bảng mục 1
```

- Sau mỗi gói: test liên quan chạy xanh và ghi lại số đo vào mục 7. Mọi thứ chỉ nằm trong working tree cho tới khi bạn bảo commit.
- Giám sát log của mình (`Monitor`) tiếp tục chạy khi bạn thử trên giao diện thật để bắt lỗi và bước chậm bất thường.

## 6. Ước lượng thô (chưa kiểm chứng)

| Gói | Ước lượng |
|---|---|
| WP1 | 0,5 ngày |
| WP2 | 2 đến 3 ngày |
| WP3 | 1 ngày |
| WP4 | 0,5 đến 1 ngày |
| WP5 | 1 đến 2 ngày |
| WP6 | 0,25 ngày |

## 7. Số đo (cập nhật khi làm)

Đo bằng `dotnet run --project backend/tools/Helix.CatalogAcceptance -- --review-budget` (cần cụm PostgreSQL tạm của
harness native, xem README của công cụ). Đơn vị: **lượt gọi DB** = số câu lệnh SQL + 2 × số transaction (mỗi
transaction là một BEGIN và một COMMIT riêng). 6 câu sinh từ một tài liệu. Kịch bản này cũng nằm trong chuỗi `--native`
và **không cho phép vượt ngân sách**, nên không thể quay lại chậm hơn mà không bị phát hiện.

| Thao tác | Gốc (2026-11-18) | Sau WP2/WP3 | Sau WP5 |
|---|---|---|---|
| Duyệt một câu | **21** | **20** (nạp lại nội dung đã niêm phong theo lô, không theo từng bộ/câu) | |
| Duyệt 6 câu trong một yêu cầu (`approve-batch`) | 6 × 21 + 6 × 9 để đọc lại = **180** | **32** (so với **120** khi duyệt từng câu, chưa tính 6 lần đọc lại) | |
| Tải một câu | **9** | | |
| Lưu 6 đề xuất trong một yêu cầu | **111** (khoảng 18,5 mỗi đề xuất) | 111 (WP2/WP3 không đụng tới) | **55** (khoảng 9 mỗi đề xuất) |
| Kiểm 6 câu trong một yêu cầu (không tính AI) | **28** | | |

Ý nghĩa với thời gian thật (83 ms mỗi lượt, cộng thời gian xử lý trong DB): duyệt một câu 21 lượt cho 2,6 s đo ở log.

**Kết quả WP2 (2026-11-18, backend, chưa nối giao diện):** `POST /{bank}/entries/approve-batch` nhận tối đa 20 mục, dùng một
khóa, một transaction và một lần đọc lại các câu đã duyệt. Duyệt một câu dùng chính lõi này với lô một mục (`failFast`), nên
hành vi và mã lỗi cũ không đổi. Kịch bản native kiểm chứng ba điều trên PostgreSQL thật: (1) trạng thái trong DB sau khi duyệt
theo lô giống hệt duyệt từng câu (câu, bộ, quyết định, băm, niêm phong); (2) một mục lỗi (kiểm tra của mục khác) hoặc một bản
sao của câu vừa duyệt trong cùng lô bị từ chối với `CATALOG_CHECK_STALE` / `CATALOG_REVIEW_BLOCKED` mà các mục còn lại vẫn
được duyệt, mục bị từ chối vẫn là bản nháp và duyệt lại được; (3) duyệt riêng bản sao của câu đã duyệt vẫn bị chặn như trước.

**Kết quả WP3 (2026-11-18, giao diện):** `catalogApi.approveBatch` gửi một yêu cầu cho mỗi nhóm tối đa 20 (hằng
`MAX_APPROVE_BATCH`), dùng lại kết quả đọc lại của server nên **không còn `GET` lẻ sau mỗi lần duyệt** (riêng bộ câu có âm
thanh vẫn xin đường dẫn âm thanh). `aiWorkspaceStore.commit(..., "approve")` lưu bản nháp theo lô như trước rồi duyệt cả nhóm
một lần; mục bị server từ chối giữ mã lỗi trong `approvalFailure`, các mục khác vẫn được duyệt. Nhóm một mục và nhóm mà
yêu cầu lô thất bại (server cũ trả 404, lỗi mạng) lùi về duyệt từng câu như cũ. Kiểm chứng: `typecheck`, `eslint`, 42 test
đơn vị `ai-workspace.unit.test.mjs` (thêm một test: một yêu cầu cho cả nhóm, mục bị từ chối giữ mã lỗi), và audit trình
duyệt `catalog-live.browser.mjs` (mock mới cho `approve-batch`, 19 mục PASS).

**Chưa đo trên đường thật (cần chạy API + giao diện với tài liệu thật):** thời gian duyệt 6 câu từ giao diện. Số trên là số
lượt DB đo ở harness; thời gian thật sẽ ghi vào đây sau khi bạn chạy lại cùng tài liệu.

**Kết quả WP5 (2026-11-18, lưu bản nháp):** từ 109 câu lệnh xuống 53 cho 6 đề xuất. Số đo từng câu lệnh (bật bằng biến môi
trường `HELIX_TRACE_SQL=save` khi chạy `--review-budget`, ghi vào `%TEMP%/helix-sql-save.txt`) cho thấy mỗi đề xuất lặp lại 16
câu lệnh, trong đó phần lớn là tra cứu không đổi hoặc không thể có kết quả. Đã làm hai việc, mỗi việc chỉ áp dụng khi chắc chắn:
(1) `CatalogSaveContext` nhớ trong **một yêu cầu** các câu trả lời dương tính của kỹ năng, ngân hàng, loại ngân hàng, đoạn nguồn
thuộc ngân hàng/nguồn của job và job thuộc ngân hàng (giữ dưới khóa nên không đổi được; câu trả lời âm vẫn hỏi lại mỗi lần);
(2) bỏ các truy vấn mà bản nháp **mới tạo trong chính lệnh này** không thể có kết quả: thành viên bộ câu, số phiên bản lớn nhất
của khóa bộ mới, nhãn chi tiết của câu mới, tham chiếu nguồn cũ của câu lẻ mới. Chỉnh sửa bản nháp đã lưu, câu kế thừa và bộ
câu Reading/Listening vẫn chạy đủ các truy vấn cũ. Kiểm chứng: bộ test catalog (344 test) và kịch bản native, gồm so sánh
trạng thái DB sau duyệt theo lô và duyệt từng câu (vẫn giống hệt).

**WP6 (hủy yêu cầu không còn là lỗi, 2026-11-18):** `ExceptionHandlingMiddleware` đã bỏ qua việc hủy do trình duyệt; hai chỗ còn
lại ghi `[ERR]` là `UnhandledExceptionBehavior` và `UseSerilogRequestLogging` (ghi `responded 500` khi ngoại lệ hủy đi qua). Nay
hủy do chính token của người gọi chỉ ghi mức Debug ở cả hai chỗ; hủy không do người gọi (ví dụ timeout nội bộ) và mọi ngoại lệ
khác vẫn ghi lỗi như cũ. Test mới: `UnhandledExceptionBehaviorTests` (hủy do người gọi không ghi lỗi, hủy nội bộ vẫn ghi lỗi).
Phần `UseSerilogRequestLogging` chỉ kiểm chứng bằng biên dịch; sẽ thấy hiệu quả ở log thật khi bạn hủy một yêu cầu.

**WP4 (chạy chồng kiểm AI với lưu), quyết định tạm hoãn:** kế hoạch ghi rõ chỉ làm nếu lợi ích đủ lớn. Sau WP5 pha lưu mỗi
nhóm 6 câu chỉ còn khoảng 55 lượt (khoảng 4,5 s ở 83 ms mỗi lượt) so với pha kiểm AI hàng chục giây, nên chạy chồng chỉ tiết
kiệm cỡ vài giây mỗi nhóm trong khi thêm rủi ro (hai yêu cầu cùng lúc, thứ tự cập nhật, hủy). Đề xuất: **không làm** cho tới
khi đo thật cho thấy pha lưu vẫn đáng kể; quyết định cuối cùng của bạn. *Cập nhật sau lần thử Reading:* nhận định này
chỉ đúng với câu lẻ. Với bộ Reading pha lưu vẫn cỡ 30 đến 44 s mỗi lần, cùng bậc với kiểm AI, nên WP4 đáng xem lại cho Reading.

**Kết quả bộ Reading (2026-11-18, sau khi bạn thử 30 câu Reading):** log thật cho thấy duyệt theo lô chạy (1 yêu cầu, 5,6 s)
nhưng lưu bản nháp bộ Reading vẫn 43,7 s. Đã thêm vào kịch bản `--review-budget` một run Reading (6 đoạn văn, mỗi đoạn 5 câu,
tổng 30 câu) với so sánh trạng thái DB giữa duyệt từng bộ và duyệt theo lô (bộ, từng câu, quyết định, băm, niêm phong).

| Thao tác (6 bộ x 5 câu) | Trước | Sau |
|---|---|---|
| Lưu 6 bộ trong một yêu cầu | **148** | **106** |
| Duyệt một bộ | 22 (cộng 12 để tải lại) | 22 |
| Duyệt 6 bộ trong một yêu cầu | 6 x (22 + 12) = **204** | **42** |
| Kiểm 6 bộ (không tính AI) | 41 | 41 |

Giảm số lượt lưu bộ bằng ba thay đổi, chỉ áp dụng khi chắc chắn: (1) không lưu riêng sau mỗi câu con, thay đổi và tùy chọn
của nó đi cùng lô lưu của câu kế tiếp; (2) lấy danh sách phiên bản câu con từ `SaveSetAsync` thay vì đọc lại mục của bộ;
(3) bộ mới từ đề xuất không bao giờ có tham chiếu nguồn cũ nên bỏ truy vấn tìm chúng. Còn **17 lệnh mỗi bộ**, chủ yếu là
hai lệnh mỗi câu (lưu carrier câu hỏi, rồi lưu phiên bản câu) vì EF Core không gửi chung một dòng con với dòng cha mà
khóa do DB sinh ra. Muốn xuống khoảng một nửa nữa phải tách `QuestionAsync` thành hai pha (tạo carrier cho cả bộ trước, rồi
tạo các phiên bản và tùy chọn theo lô), thay đổi lớn hơn và chưa làm.

## 8. Điều cần bạn xác nhận

1. Thứ tự WP1 đến WP6 như trên, hay muốn bỏ hoặc đổi ưu tiên gói nào.
2. Quy tắc trong nhóm: hai câu trùng nhau trong cùng lần duyệt thì câu sau bị chặn (giống hệt kết quả duyệt tuần tự hiện nay).
3. Cho phép chuyển "duyệt một câu" thành "nhóm một mục" của cùng lõi (một nguồn mã, ít lệch hơn) thay vì giữ hai đường code riêng.
