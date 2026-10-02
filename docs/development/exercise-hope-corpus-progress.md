# Hope School Word corpus — kiểm kê và kết quả bước đầu (2026-09-30)

> Cập nhật 2026-10-02: [nghiệm thu live](exercise-live-acceptance-2026-10-02.md) đã
> upload đủ 76 DOCX qua API/R2/worker thật và duyệt 1.177 câu trên preview nối API.
> Vẫn chỉ 33 file tự chuyển, 43 file cần biên tập. Báo cáo mới cập nhật phần runtime
> chưa kiểm ở các mốc lịch sử bên dưới, không mở rộng mức hỗ trợ định dạng.

## Nguồn và phạm vi

Nguồn: liên kết E7 trong tab `📚 Tài Liệu Liên Quan` của Google Sheet nhóm; thư mục gốc `Hope School tổng hợp`. [Danh mục metadata](hope-school-source-inventory.json) lưu ID, tên, đường dẫn và MIME của 191 file **chỉ thuộc lớp 11–12** trong 51 thư mục con; báo cáo cũ gọi đây là toàn bộ nguồn là sai. Đây là danh mục tại thời điểm kiểm tra, không phải một snapshot có khóa của Drive. Không đưa nội dung tài liệu hay đáp án vào git.

| Loại | Số file | Ý nghĩa đối với bài tập trực tuyến |
| --- | ---: | --- |
| DOCX | 76 | 59 lớp 11, 17 lớp 12; đã chạy parser hiện tại trên bản sao cục bộ |
| Word `.doc` | 19 | Định dạng cũ, chưa hỗ trợ import |
| PDF | 22 | Nhánh PDF/OCR riêng, chưa kiểm tra trong đợt Word này |
| MP3/WAV | 65 | Cần ghép đúng bài nghe và quyền truy cập trước khi dùng |
| Khác | 9 | Metadata `application/octet-stream`; chưa phân loại nội dung |

## Baseline trên 76 DOCX

Lệnh kiểm tra: `dotnet run --project backend/artifacts/word-acceptance/Audit.csproj --configuration Release -- <thư mục DOCX cục bộ>`. Chương trình đọc file qua chính reader/parser hiện tại. Bản sao nguồn và JSON kết quả nằm dưới `backend/artifacts/`, không đưa vào git.

| Kết quả parser | Số file | Diễn giải |
| --- | ---: | --- |
| Tạo được bản nháp 40 câu trắc nghiệm | 24 | Chưa được coi là nghiệm thu đủ nội dung/giao diện; đều thuộc lớp 11 |
| Bị chặn vì bảng/ảnh/đối tượng Word khác | 47 | Nhiều file là tài liệu từ vựng/ngữ pháp, không phải đề trắc nghiệm; một số đề GV cũng thuộc nhóm này |
| Bị chặn vì nhãn lựa chọn lỗi trong nguồn | 4 | 3 file câu 11 lặp/thiếu nhãn; 1 file câu 25 thiếu nhãn |
| Không có câu trắc nghiệm đánh số theo định dạng hiện tại | 1 | Không được tạo đề rỗng |

Đây là phân loại **kết quả parser**, không phải tỷ lệ hỗ trợ đủ tất cả loại đề. Script XML [đối chiếu nội dung](../../backend/tools/word_import/audit_hope_content.py) chạy lại trên cả 24 file tạo bản nháp: **24/24 pass**, tương ứng 960 câu, 3.840 lựa chọn và 144 nhóm đoạn đọc sau chuẩn hóa khoảng trắng/nhãn danh sách. Nó kiểm tra thứ tự và đầy đủ văn bản, không kiểm tra bố cục trực quan, dấu gạch chân hoặc tính đúng về kiến thức. Các file tài liệu học tập cần luồng tải tài liệu, không nên mặc nhiên chuyển thành bài trắc nghiệm.

## Sửa và kiểm tra đáp án GV Unit 3

Hai file GV lớp 11 Unit 3 Test 1 và Test 2 trước đây chỉ nhận 25/40 và 26/40 đáp án. Nguồn Word dùng nhãn A/B/C/D được đánh số tự động, còn cyan nằm trên **toàn bộ chữ của lựa chọn**; parser cũ chỉ tìm nhãn trong vùng tô. Reader vẫn giữ nhãn từ `numbering.xml`; parser nay ánh xạ vùng tô toàn bộ nội dung về lựa chọn tương ứng. Vùng tô một phần không được suy đoán thành đáp án; nhiều vùng tô mâu thuẫn làm trống khóa và yêu cầu giáo viên xác nhận.

Sau sửa: cả hai file tạo 40 câu, 160 lựa chọn và 40/40 khóa. Script [audit độc lập](../../backend/tools/word_import/audit_hope_teacher_keys.py) đọc cyan trực tiếp từ XML nguồn rồi so với lựa chọn/khóa trong bản chuyển đổi: **7/7 file GV có khóa được nhận đầy đủ, 280/280 đáp án khớp**; riêng hai file Unit 3 chiếm 80 đáp án trước đây bị thiếu một phần. Không có marker/lời giải trong prompt, context và options. Đây là kiểm tra ánh xạ **dấu đáp án nguồn**, không xác nhận đáp án đúng về kiến thức. Mọi câu khởi tạo `Reviewed=false`; luồng phát hành hiện kiểm tra cấu trúc và khóa đáp án nhưng **không bắt xác nhận từng câu**. Giáo viên cần tự đối chiếu với bản gốc trước khi giao bài.

Backend unit tests sau sửa: **709 pass, 0 fail** (`dotnet test backend/Helix.slnx --configuration Release --no-restore`).

## Dạng cần làm tiếp

1. Phân nhóm 47 file bị chặn theo mục đích: tài liệu từ vựng, bộ bài tập, đề kiểm tra; chỉ mở rộng parser cho các đề thực sự có thao tác học sinh.
2. Với mẫu lớp 12 Unit 1: 5 `TASK`, câu con nằm trong bảng (đã thấy 18 câu con), đoạn đọc và bảng khóa đáp án riêng. Cần giữ cấu trúc ô/hàng và thứ tự; không thể nối thô bảng thành văn bản rồi gán đáp án theo số câu toàn file.
3. Với file có ảnh, audio, textbox, bảng ghép ô hoặc công thức: xây block dữ liệu/hiển thị và kiểm tra chống rò đáp án riêng. Chỉ cho publish khi từng block và đáp án đã được so với nguồn.
4. Với `.doc`: đánh giá một bước chuyển đổi an toàn sang DOCX trước khi hỗ trợ. Không đổi phần mở rộng để đánh lừa validator.
5. Chạy đối chiếu độc lập nội dung, thứ tự lựa chọn, key và private/public DTO cho từng **đề** trong danh mục; kiểm tra giao diện giáo viên/học sinh ở desktop và mobile với fixture từ file thật.

Chưa kết luận “import được tất cả Hope School”; số liệu trên chỉ là cột mốc kiểm kê và sửa một lỗi nhận khóa cụ thể.

## Bổ sung nghiệm thu nhóm Word lớp 12 (2026-09-30)

Đã triển khai reader/parser riêng cho bộ `12/BỔ TRỢ 2025- GS 12/Unit 1–10.docx`: năm TASK, bảng lựa chọn, câu sắp xếp, bài đọc và KEY riêng. Reader lấy nhãn A–D do `numbering.xml` sinh ra (Unit 5), giữ gạch chân có ý nghĩa, hiển thị bảng thành hàng/cột dễ đọc ở màn so nguồn. Đáp án chỉ nằm trong bản nháp riêng cho Mentor; mọi câu khởi tạo `reviewed=false`, không tự publish.

| Kiểm tra | Kết quả | Giới hạn |
| --- | --- | --- |
| Parser trên 10 DOCX | 9 nhận, 1 chặn | Unit 7 có đoạn `re` lẻ sau câu cuối TASK 5; không tự bỏ đoạn chưa rõ nghĩa. |
| [Đối chiếu XML độc lập](../../backend/tools/word_import/audit_hope_tasks.py) | 9 file, 159 câu, 636 lựa chọn; ID/thứ tự, lựa chọn, KEY và chữ gạch chân khớp nguồn | Không chứng minh đáp án đúng về kiến thức hoặc pixel-perfect với Word. |
| Web thật với Mentor seed và lớp thử nghiệm | 9/9 file nhận: tạo bài, tải DOCX, worker, mở review và bản xem trước; DTO từng câu khớp lần chuyển đổi offline; đã duyệt DOM của cả 159 câu để kiểm tra đoạn dẫn, câu hỏi và bốn lựa chọn; không có lỗi JavaScript hoặc tràn ngang trên viewport 390 px | Bài thử đã xóa sau từng lượt (HTTP 204); chưa phát hành cho học sinh hoặc chạy bài nộp thật. |
| Hồi quy DOCX lớp 11 | 24 file 40 câu vẫn nhận, 52 file vẫn chặn như baseline | Không biến nhầm tài liệu học thành đề thi. |
| Backend unit tests | 711 pass, 0 fail | Kiểm tra C#; không thay thế nghiệm thu thủ công từng trang Word. |
| Frontend | typecheck, build, 11 unit exercises và browser regression pass | Lint toàn repo còn 9 lỗi ở trang của nhóm khác; file `ExerciseEditorPage.tsx` lint riêng pass, không sửa ngoài task. |

Mẫu Word lớp 12 có KEY được tự trích xuất nhưng giáo viên vẫn cần mở bản gốc và xác nhận từng câu trước khi phát hành. Với Unit 7, cần sửa/giải thích ký tự `re` trong nguồn rồi nhập lại; không nên cho parser bỏ qua nội dung không rõ ràng. Bảy file `12/22 CHUYÊN ĐỀ...` là bộ ngữ pháp/tài liệu và bài điền động từ với cấu trúc khác, chưa được chuyển thành đề tương tác. 19 file `.doc`, 22 PDF và file audio chưa nằm trong nghiệm thu Word này; PDF trên môi trường web hiện chưa có OCR cấu hình. Lớp thử nghiệm `Mentor Hao Practice Class` hiện không có học sinh đăng ký, nên chưa kiểm tra được màn học sinh/bài nộp trên backend thật; chỉ kiểm bản xem trước Mentor và browser regression API giả lập. Do đó **chưa đạt yêu cầu hỗ trợ toàn bộ các dạng Hope School**.

## Bổ sung bài chia động từ `bài tập QKHT.docx`

File do người dùng cung cấp gồm 6 phần, 75 câu và 103 dấu chỗ trống; có câu nhiều chỗ trống, câu xuống dòng và vài câu chỉ có động từ trong ngoặc mà không có dấu gạch. Parser mới giữ đủ 75 câu theo thứ tự, giữ nguyên mọi đoạn văn bản nguồn trong câu hoặc tiêu đề phần, và tạo dạng `FillBlank`. Mỗi chỗ trống là một ô nhập riêng trên giao diện học sinh; câu không có dấu gạch có một ô trả lời. File không có đáp án, nên hệ thống **không suy đoán đáp án và không tự chấm**; giáo viên chấm qua luồng bài nộp hiện có. Kiểm tra trực tiếp bằng reader C# trên file thật: 6 phần/75 câu và đối chiếu mọi đoạn văn bản nguồn đều đạt. Browser test API giả lập xác nhận hai ô trong một câu lưu thành hai đáp án riêng trên màn 320 px. Chưa thử tải file này lên storage/worker thật hoặc nộp bài bằng tài khoản học sinh thật trong lượt kiểm tra này.

## Rà lại từ lớp nhỏ nhất đến lớn nhất và đường nhập thủ công (2026-09-30)

Đã mở lại thư mục Drive cấp trên `Tài liệu 3-4-5, 11-12` và kiểm kê trực tiếp các nhánh lớp 3–5. Lớp 3 có 2 PDF, lớp 5 có 2 PDF; lớp 4 có 16 PDF theo Unit và 63 file nghe MP3/WAV. **Không có file Word trong ba nhánh lớp 3–5 này.** Vì vậy yêu cầu Word từ lớp nhỏ nhất đến lớn nhất trong nguồn hiện tại là 95 file Word lớp 11–12: 76 DOCX và 19 `.doc` cũ. Các PDF lớp 3–5 phải được đánh giá ở luồng PDF/OCR riêng, không được báo là đã hỗ trợ Word.

| Nhóm Word trong nguồn | Số file | Kết luận hiện tại |
| --- | ---: | --- |
| Lớp 11 — Test 1/2, bản GV/HS | 38 DOCX | Một phần nhận trắc nghiệm và key; file có nhãn/lựa chọn mơ hồ phải biên tập thủ công. |
| Lớp 11 — ngữ pháp/từ vựng/tài liệu học | 21 DOCX | Trộn lý thuyết, âm thanh và bài tập; không tự biến cả tài liệu thành đề. |
| Lớp 12 — năm TASK theo Unit | 10 DOCX | 9 tạo câu tự động; Unit 7 còn đoạn nguồn bất thường, không tự bỏ. |
| Lớp 12 — chuyên đề ngữ pháp | 7 DOCX + 17 `.doc` | QKHT có 75 câu điền; các file khác trộn lý thuyết, nhiều dạng bài, bảng/hình và một số đáp án. |
| Lớp 12 — tuyển tập đọc hiểu | 2 `.doc` | Tài liệu dài, chỉ nhập làm nguồn thủ công; chưa chuyển đổi nội dung. |

Trong 76 DOCX đã lưu cục bộ, reader/parser hiện tại cho kết quả: 24 đề trắc nghiệm lớp 11, 9 bộ năm TASK lớp 12 và 1 bài chia động từ QKHT tạo câu tự động (**34/76 file**); 37 file có bố cục chưa bảo toàn được và 5 file có nội dung lựa chọn/câu hỏi không rõ ràng (**42/76 file**) không thể tự động dựng câu an toàn. Phần còn lại gồm cả tài liệu lý thuyết, bảng, hình, file đề có lỗi nhãn lựa chọn; không được tính là 42 đề có thể chấm tự động. Sáu DOCX chuyên đề lớp 12 khác QKHT chứa trộn lý thuyết và bài tập; một file có khoảng 320 câu đánh số, vượt giới hạn 200 câu/bài hiện tại. Chúng cần phân tách/thiết kế lại chứ không thể đổi regex một dòng để bảo đảm đủ nội dung.

Đã bổ sung **đường nhập Word chưa nhận diện được**: DOCX hợp lệ nhưng không bảo toàn được bố cục sẽ giữ bản gốc ở storage riêng tư; `.doc` cũ có chữ ký OLE được nhận dưới dạng nguồn riêng tư và không chạy OCR, không mở/thi hành trên server. Giáo viên thấy rõ không có câu được trích tự động, tải bản gốc và thêm câu thủ công; hệ thống không sinh đáp án và không cho đăng bài rỗng. Kiểm tra ZIP/XML an toàn vẫn áp dụng cho DOCX; `.doc` chỉ được kiểm chữ ký, **chưa xác minh cấu trúc Word bên trong**. Unit test có ca hình Word, nhãn đáp án mơ hồ, ZIP chứa VBA, `.doc` giả mạo; browser test có ca màn biên tập 320 px và chọn `.doc`. Backend 731/731 unit test, frontend typecheck/build/browser regression đạt. Đây là **fallback nhập và biên tập**, không phải cam kết chuyển đổi tự động đủ 95 Word. Muốn tự động dựng câu từ 19 file `.doc`, vẫn cần bộ chuyển đổi sang DOCX đáng tin cậy và kiểm chứng từng file thật.

Để tự động hóa tiếp mà không làm sai đề: (1) chuyển `.doc` sang nguồn đọc được trong worker cách ly; (2) tách rõ khối lý thuyết, bài tập, KEY và tài nguyên hình/âm thanh, giữ thứ tự đoạn/bảng/ô; (3) nhận các nhóm trắc nghiệm, điền từ/chia động từ, viết lại câu, tìm lỗi, ghép/sắp xếp và nghe; (4) chỉ gắn đáp án khi ghép được chứng cứ GV/KEY với đúng câu, không đưa KEY sang DTO học sinh; (5) audit từng file bằng số câu, nội dung, lựa chọn, hình, đáp án và thử giao diện. Đặc biệt file khoảng 320 câu phải chia thành nhiều bài hoặc thay giới hạn 200 câu cùng kiểm tra UX trước khi cho nhập tự động; không được cắt im lặng.

## Rà ổn định Word sau khi đồng bộ develop (2026-10-01)

- Bỏ lượt phân tích câu hỏi thừa khi xác nhận upload: DOCX vẫn được kiểm tra ZIP/XML và trích nguồn, còn worker nhận dạng câu hỏi. Đề mơ hồ vẫn vào bản nháp thủ công; không đoán đáp án.
- Với DOCX có hình/bảng/bố cục không hỗ trợ, màn Mentor nay hiện **bản xem trước chữ riêng tư** theo thứ tự XML, tối đa 30.000 ký tự, và báo rõ khi bị cắt. Đây không phải bản sao bố cục Word; phải mở file gốc để so.
- Dạng chia động từ nay giữ tiêu đề/lời dẫn trước `Exercise 1` trong ngữ cảnh câu. Nếu có câu hỏi hoặc đáp án trước tiêu đề, chuyển sang soạn thủ công thay vì âm thầm bỏ mất.
- Nhận tiêu đề đáp án `KEY` đứng riêng: đề trắc nghiệm tách key khỏi lựa chọn cuối; bài chia động từ có key sẽ ngừng tự dựng câu và yêu cầu rà thủ công, không đưa đáp án vào prompt.
- Chạy lại 76 DOCX Hope School: **24 `docx-native`, 9 `docx-hope-task`, 1 `docx-verb-form`, 37 `docx-manual`, 5 `manual-after-parser`**; không có file bị từ chối mới. Cả 37 file `docx-manual` có chữ xem trước; 27 bản xem trước bị cắt ở giới hạn và cần mở file gốc. Số file tự tạo câu an toàn vẫn **34/76**, không phải hỗ trợ tất cả mẫu đề.
- Backend unit test: **941/941 đạt**; ca đối chiếu tùy chọn trên file `bài tập QKHT.docx` người dùng cung cấp cũng chạy thực và đạt (6 phần, 75 câu, giữ từng đoạn chữ nguồn). Chưa nghiệm thu bố cục pixel-perfect từng file Word hoặc tự động chuyển `.doc`; giáo viên vẫn phải so bản gốc và rà câu/đáp án trước khi giao bài.

## Hiển thị đề dài khi làm bài (2026-10-02)

Khi một câu có đoạn dẫn dài (trên 600 ký tự hoặc hơn 8 dòng), màn học sinh và bản xem trước của giáo viên đặt đoạn dẫn cạnh câu hỏi trên màn hình rộng; màn hình nhỏ xếp theo chiều dọc. Vùng đoạn dẫn có chiều cao giới hạn, cuộn được bằng chuột/bàn phím và có nhãn chỉ dẫn; **toàn bộ chữ vẫn ở trong trang**, không cắt hay rút gọn nội dung câu. Đoạn dẫn ngắn vẫn hiển thị trực tiếp. Hình câu hỏi có liên kết mở nguyên ảnh để đọc chi tiết nếu ảnh thu nhỏ trên điện thoại. Kiểm tra browser giả lập API ở 320/390/768/1440 px xác nhận đọc được dòng cuối, thu/mở đoạn dẫn, bố cục không tràn ngang và lưu đáp án không đổi.

Giới hạn 30.000 ký tự ở bản xem trước Word **không nhận dạng được** là bản xem trước thô chỉ dành cho giáo viên, không phải nội dung câu hỏi học sinh. Với file đó giáo viên phải mở Word gốc và biên tập câu; chưa có chứng cứ để khẳng định mọi bố cục Word tự chuyển đổi chính xác.

## Rà lại các lỗi có thể làm sai khóa/câu Hope TASK (2026-10-02)

- TASK 3/4: khóa đáp án xuất hiện hai lần (kể cả một lần ngay trên tiêu đề) nay bị từ chối thay vì lấy giá trị cuối.
- TASK điền chỗ trống: bắt buộc đúng năm dấu `(1)` đến `(5)` theo thứ tự, không cho một dấu lặp thêm lọt qua mà không thành câu hỏi.
- TASK sắp xếp và bảng lựa chọn đọc hiểu: nếu Word có nhãn A–D riêng thì bắt buộc nhãn đủ, đúng thứ tự; nhãn được bỏ khỏi nội dung lựa chọn học sinh. Nhãn đảo/thiếu bị chuyển về biên tập thủ công, không gán khóa theo vị trí sai.
- Thêm 7 ca unit test cho nhánh hợp lệ và các lỗi trên; backend **948/948 test đạt**. Chạy lại 9 DOCX mẫu cục bộ: 5 `docx-native` (40 câu/file), 1 `docx-hope-task` (18 câu), 3 `manual-after-parser`, không đổi kết quả phân loại. File QKHT thật vẫn đạt ca đối chiếu 6 phần/75 câu. Script audit XML cũng từ chối khóa trùng.

Đây là kết luận cho các mẫu và lỗi đã kiểm, **không phải xác nhận mọi mẫu Word Hope School**. Lượt này chưa chạy lại toàn bộ 76 DOCX nguồn, chưa kiểm upload/làm bài trên web với tài khoản thật và chưa giải quyết 19 file `.doc` cũ. Việc giảm bước publish là quyết định UX hiện hành: `Reviewed=false` không còn là chốt chặn phát hành; vì vậy không được mô tả là đã xác nhận thủ công từng câu.

## Nghiệm thu lại toàn bộ DOCX và màn học sinh (2026-10-02)

Kết quả rà/sửa luồng upload, nộp/rút/nộp lại, chấm điểm và kiểm tra storage/database/worker
thật mới nhất nằm trong [review trước PR](exercise-pre-pr-review.md). Kết quả đó
không mở rộng số mẫu Word tự chuyển được trong bảng corpus dưới đây.

Phần này **thay thế số liệu 34/76 ở các lần kiểm trước**. Đã tải lại và chạy reader/parser trên đủ **76 DOCX** ở thư mục Hope School trong Google Drive, không chỉ bộ mẫu cục bộ: 24 `docx-native` (960 câu), 8 `docx-hope-task` (142 câu), 1 `docx-verb-form` (75 câu), 37 `docx-manual` và 6 `manual-after-parser`. Như vậy **33/76 file tạo được 1.177 câu tự động; 43/76 file cần giáo viên biên tập**. File lớp 12 Unit 8 chuyển sang biên tập thủ công vì TASK 4 trong Word gốc ghi nhãn lựa chọn `A, A, B, C` thay vì `A, B, C, D`; nếu tự gán theo vị trí sẽ có nguy cơ chấm sai. Unit 7 vẫn có TASK 5 không hoàn chỉnh. Không coi các file này là bài tự động đạt chuẩn.

- Đối chiếu độc lập XML Word ↔ JSON của 24 đề trắc nghiệm: đủ **960 câu, 3.840 lựa chọn, 144 nhóm đoạn dẫn**, giữ đúng thứ tự và chữ sau khi chuẩn hóa khoảng trắng/nhãn danh sách. 7 bản giáo viên có **280/280 khóa tô màu** khớp lựa chọn nguồn và không xuất hiện dấu khóa trong nội dung công khai.
- Đối chiếu 8 đề năm TASK đã nhận: **142 câu, 568 lựa chọn**, thứ tự, phần đọc, chữ gạch chân và khóa khớp nguồn. Bài QKHT có đủ **75 câu/6 phần, 103 dấu chỗ trống**; câu không có dấu chỗ trống rõ ràng có một ô trả lời, không tự tạo khóa chấm.
- Kiểm tra trình duyệt dùng đúng JSON từ 33 file: **1.276 lượt xem câu** (mọi câu ở 390 px và câu đầu/câu có đoạn dài nhất/câu cuối của từng file ở 1440 px), gồm **1.043 lượt xem đoạn dài và 78 lượt xem câu điền chỗ trống**; xác nhận văn bản, số lựa chọn/ô nhập, vùng cuộn đoạn đọc, không tràn ngang và không lỗi JavaScript. Đây là bài kiểm giao diện với API giả lập, **không phải upload và nộp bài bằng tài khoản thật**.
- Trên điện thoại, danh sách số câu mặc định thu gọn; học sinh thấy câu hỏi sớm hơn và mở danh sách khi muốn chuyển câu. Đoạn văn dài được đặt trước câu hỏi ở màn nhỏ, bên cạnh câu hỏi ở màn rộng, cuộn riêng nhưng không cắt chữ. Bản xem trước giáo viên và học sinh vẫn dùng cùng thành phần hiển thị câu.

Kết luận chính xác: các **33 file tự chuyển đã qua kiểm tra nội dung và màn hiển thị theo những điều kiện trên**, còn **không thể xác nhận mọi form Hope School đều không lỗi**. 43 DOCX cần biên tập tay, 19 `.doc` cũ và PDF lớp 3–5 chưa được chuyển thành bài tương tác và đối chiếu từng câu; hình/bố cục pixel-perfect, ngữ nghĩa khóa đáp án do nhà trường đặt và luồng storage/worker/tài khoản học sinh thật chưa được chứng minh bởi bài kiểm này. Giáo viên vẫn cần xem file gốc trước khi giao bài, đặc biệt với đề có hình, bảng hoặc nhãn lựa chọn bất thường.
