# HELIX — Testing Skill

## 1. Mục đích

Skill này quy định cách AI Agent thực hiện Unit Test khi phát triển và sửa đổi tính năng trong dự án HELIX.

Mục tiêu:

- Đảm bảo business logic quan trọng được kiểm thử.
- Unit Test được viết cùng với quá trình phát triển feature.
- Không trì hoãn việc viết test đến cuối Sprint.
- Tuân thủ cấu trúc và convention testing hiện có của repository.

---

## 2. Nguyên tắc chung

- Mỗi feature mới có business logic phải có Unit Test phù hợp.
- Unit Test phải được viết cùng với feature, không để cuối Sprint mới thực hiện.
- Test behavior và business requirement, không test implementation detail một cách không cần thiết.
- Tuân thủ framework, cấu trúc thư mục, naming convention và pattern testing đang có trong repository.
- Không tự ý thêm testing framework mới nếu project đã có framework phù hợp.
- Mỗi test phải độc lập và có thể chạy riêng.
- Không để test phụ thuộc vào thứ tự chạy của các test khác.
- Không sử dụng dữ liệu production cho Unit Test.
- Không sửa hoặc xóa test hiện có chỉ để làm implementation mới pass test.
- Nếu behavior của hệ thống thực sự thay đổi theo yêu cầu mới, cập nhật test tương ứng và ghi nhận thay đổi.

---

# 3. Khi nào cần viết Unit Test

Ưu tiên viết Unit Test cho:

- Application Service
- Domain Service
- Business Logic
- Validation Logic
- Calculation
- State Transition
- Rule-based AI logic
- Permission-related business logic
- Các logic xử lý dữ liệu quan trọng

Không cần viết Unit Test cho mọi dòng code hoặc mọi getter/setter đơn giản.

Mục tiêu là kiểm thử các behavior có ý nghĩa đối với hệ thống.

---

# 4. Test Cases cần bao phủ

Đối với business logic quan trọng, Unit Test nên bao gồm:

### 4.1. Success Case

Kiểm tra dữ liệu hợp lệ tạo ra kết quả đúng.

Ví dụ:

```text
EnrollStudent_WithValidData_CreatesEnrollment
4.2. Validation Failure

Kiểm tra dữ liệu không hợp lệ bị từ chối đúng cách.

Ví dụ:

EnrollStudent_WithInvalidStudent_ReturnsValidationError
4.3. Business Rule Violation

Kiểm tra các Business Rule được định nghĩa trong SRS.

Ví dụ:

EnrollStudent_WhenClassIsFull_RejectsEnrollment
4.4. Edge Case

Kiểm tra các trường hợp biên quan trọng.

Ví dụ:

Capacity = 0
Capacity vừa đạt giới hạn
Danh sách rỗng
Giá trị tối thiểu/tối đa
Dữ liệu null nếu được phép
Boundary time
Trạng thái đầu/cuối của một workflow

Không tạo test chỉ để tăng code coverage mà không có giá trị kiểm thử.

5. Mock và Dependency

Unit Test cần cô lập logic đang được kiểm thử khỏi các dependency bên ngoài khi phù hợp.

Có thể mock/substitute:

Repository
External service
Email service
File storage service
Notification service
Các service khác

Không mock chính object/method đang được kiểm thử.

Ví dụ:

EnrollmentService
    ↓
IEnrollmentRepository → Mock
IClassRepository      → Mock
IEmailService         → Mock

Unit Test tập trung kiểm tra behavior của:

EnrollmentService
6. Database

Unit Test không dùng database thật để kiểm tra business logic.

Nếu business logic cần dữ liệu từ database, mock hoặc substitute repository/data-access dependency để cô lập Unit Test.

Ví dụ:

EnrollmentService
        ↓
IClassRepository
        ↓
Mock

Test tập trung vào:

Class còn capacity?
Student đã enrollment chưa?
→ EnrollmentService xử lý đúng không?

Không kiểm thử EF Core hoặc database query thực tế trong Unit Test.

7. Naming Convention

Tên test phải thể hiện rõ:

[Method/Feature]_[Scenario]_[ExpectedResult]

Ví dụ:

EnrollStudent_WithValidData_CreatesEnrollment

EnrollStudent_WhenStudentAlreadyEnrolled_ThrowsConflict

EnrollStudent_WhenClassIsFull_RejectsEnrollment

CalculateRiskScore_WhenAttendanceIsLow_ReturnsYellow

UpdateGrade_WithValidData_UpdatesGrade

Tên test phải mô tả behavior cần kiểm tra, không mô tả implementation detail không cần thiết.

8. Arrange — Act — Assert

Ưu tiên sử dụng cấu trúc:

Arrange
    Chuẩn bị dữ liệu và dependency.

Act
    Thực hiện action cần kiểm thử.

Assert
    Kiểm tra kết quả.

Ví dụ:

// Arrange
var student = CreateStudent();
var classInfo = CreateAvailableClass();

// Act
var result = await service.EnrollStudent(student.Id, classInfo.Id);

// Assert
Assert.True(result.IsSuccess);

Mỗi test nên tập trung vào một behavior chính.

9. Business Rules

Khi feature liên quan đến BR-xx:

Tìm Business Rule tương ứng.
Xác định expected behavior.
Implement business logic.
Viết Unit Test cho rule đó.
Chạy test và xác nhận behavior.

Không tự tạo hoặc suy diễn Business Rule nếu tài liệu chưa xác định rõ.

Nếu Business Rule được đánh dấu là chưa được xác nhận hoặc behavior còn mơ hồ, hỏi người dùng trước khi implement.

10. Use Cases

Khi feature liên quan đến UCxx:

Đọc Use Case tương ứng trong SRS.
Xác định main success flow.
Xác định các alternative/error flow quan trọng.
Viết Unit Test cho business logic tương ứng.
Đảm bảo behavior của implementation phù hợp với Use Case.

Không tự thay đổi business behavior nếu tài liệu đã xác định rõ.

11. Unit Test cho Rule-based AI

Các AI feature dạng rule-based phải có Unit Test cho các rule quan trọng.

Ví dụ Student-Class Matching:

MatchingStudent_WithMatchingLevel_ReturnsClass

MatchingStudent_WithInsufficientLevel_DoesNotRecommendClass

MatchingStudent_WhenMultipleClassesMatch_ReturnsExpectedRanking

Ví dụ Risk Scoring:

CalculateRiskScore_WithHealthyAttendance_ReturnsGreen

CalculateRiskScore_WithLowAttendance_ReturnsYellow

CalculateRiskScore_WithCriticalConditions_ReturnsRed

Nếu threshold hoặc rule chưa được xác nhận chính thức trong tài liệu, không tự suy diễn giá trị.

12. Regression Test

Sau khi implement feature:

Chạy Unit Test của feature vừa thay đổi.
Chạy các Unit Test liên quan.
Nếu có thay đổi ở shared business logic, chạy toàn bộ Unit Test suite.
Không bỏ qua test đang fail.

Nếu test fail:

Xác định nguyên nhân.
Kiểm tra implementation.
Kiểm tra test expectation.
Kiểm tra requirement/business rule.
Chỉ sửa test khi expected behavior thực sự thay đổi.
13. Definition of Done

Một feature có business logic chỉ được xem là hoàn thành khi:

Implementation hoàn tất.
Business Rule/Use Case liên quan đã được kiểm tra.
Unit Test tương ứng đã được viết.
Unit Test pass.
Existing relevant tests không bị break.
Không còn defect Critical/High liên quan.

Quy trình:

Implement Feature
        ↓
Write Unit Tests
        ↓
Run Unit Tests
        ↓
Fix Failures
        ↓
Run Relevant Tests
        ↓
Feature Ready for PR
14. Khi bắt đầu một task

Trước khi viết Unit Test:

Kiểm tra test project hiện có.
Tìm các test tương tự trong repository.
Xác định framework và convention đang sử dụng.
Đọc Business Rule / Use Case liên quan.
Xác định các success case, validation case, business-rule case và edge case quan trọng.
Implement feature.
Viết Unit Test.
Chạy test và sửa lỗi.

Không tự tạo cấu trúc testing mới nếu repository đã có convention.

15. Báo cáo sau khi hoàn thành

Khi hoàn thành feature, Agent nên báo cáo ngắn gọn:

Implementation:
- ...

Unit Tests:
- ...
- ...

Test Result:
- Passed: ...
- Failed: ...

Known Issues:
- ...

Nếu chưa thể viết hoặc chạy Unit Test vì thiếu test infrastructure hoặc có vấn đề với repository, phải nêu rõ lý do thay vì bỏ qua.
