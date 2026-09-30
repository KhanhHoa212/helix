# Hope School Word corpus — kiểm kê và kết quả bước đầu (2026-09-30)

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

Sau sửa: cả hai file tạo 40 câu, 160 lựa chọn và 40/40 khóa. Script [audit độc lập](../../backend/tools/word_import/audit_hope_teacher_keys.py) đọc cyan trực tiếp từ XML nguồn rồi so với lựa chọn/khóa trong bản chuyển đổi: **7/7 file GV có khóa được nhận đầy đủ, 280/280 đáp án khớp**; riêng hai file Unit 3 chiếm 80 đáp án trước đây bị thiếu một phần. Không có marker/lời giải trong prompt, context và options. Đây là kiểm tra ánh xạ **dấu đáp án nguồn**, không xác nhận đáp án đúng về kiến thức. Mọi câu vẫn `Reviewed=false`, giáo viên phải duyệt trước phát hành.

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
