---
name: backend
description: Quy chuẩn phát triển Backend ASP.NET Core (.NET 10) Clean Architecture, CQRS MediatR, EF Core PostgreSQL cho dự án HELIX.
---

# HELIX Backend Development Skill & Conventions

Tài liệu này quy định các chuẩn mực, quy ước kiến trúc và quy trình phát triển cho toàn bộ mã nguồn Backend của dự án **HELIX** (.NET 10 Web API). Mọi developer và AI agent bắt buộc phải tuân thủ nghiêm ngặt các quy định này.

---

## 1. Kiến trúc và Cấu trúc Thư mục

Backend tuân theo mô hình **Clean Architecture** kết hợp **CQRS (MediatR)**, tách biệt thành 5 projects trong `backend/src/` và 1 project kiểm thử trong `backend/tests/`:

```text
backend/
├── src/
│   ├── Helix.Domain/             # Enterprise Core (Không phụ thuộc tầng nào khác)
│   │   ├── Common/               # BaseEntity (long Id), BaseAuditableEntity, IDomainEvent, IHasUpdatedAt
│   │   ├── Entities/             # User, Class, Course, Program, Session, Enrollment, Assignment, Grade...
│   │   └── Enums/                # UserRole, UserStatus, ClassStatus, AttendanceStatus, SubmissionStatus...
│   │
│   ├── Helix.Application/        # Application Business Logic (CQRS & Contracts)
│   │   ├── Common/               # Behaviors (Logging, Validation, UnhandledException), Exceptions, Responses
│   │   ├── Contracts/            # Persistence (IApplicationDbContext), Identity, Services
│   │   └── Features/             # Feature-based CQRS Modules (AI, Auth, Classes, Courses, Enrollments...)
│   │       └── <FeatureName>/
│   │           ├── Commands/     # <Action>Command.cs, <Action>CommandHandler.cs, <Action>CommandValidator.cs
│   │           ├── Queries/      # <Action>Query.cs, <Action>QueryHandler.cs, <Action>QueryValidator.cs
│   │           └── DTOs/         # Request/Response Data Transfer Objects
│   │
│   ├── Helix.Infrastructure/     # External Concerns & Persistence Implementation
│   │   ├── Identity/             # Custom Auth (BCrypt), TokenService (JWT), GoogleAuthService
│   │   ├── Persistence/          # ApplicationDbContext, ApplicationDbContextInitializer
│   │   │   ├── Configurations/   # Fluent API Configurations (IEntityTypeConfiguration<T>)
│   │   │   └── Migrations/       # EF Core Code-First Migrations
│   │   ├── Repositories/         # BaseRepository<T>
│   │   └── Services/             # DateTimeService...
│   │
│   ├── Helix.Shared/             # Cross-Cutting Concerns
│   │   ├── Constants/            # Roles.cs, Policies.cs
│   │   └── Result/               # Result<T> pattern
│   │
│   └── Helix.API/                # Presentation Layer (ASP.NET Core Web API)
│       ├── Controllers/          # BaseApiController, AuthController, ClassesController...
│       ├── DependencyInjection/  # ServiceCollectionExtensions, CurrentUserService
│       ├── Extensions/           # CorsExtensions, SwaggerExtensions
│       ├── Middlewares/          # ExceptionHandlingMiddleware
│       ├── Program.cs            # Entry point & pipeline configuration
│       └── appsettings.json      # Non-sensitive runtime settings
│
└── tests/
    └── Helix.UnitTests/          # Unit Test Project (xUnit, NSubstitute/Moq)
```

---

## 2. Naming Convention

### C# Naming:
- **Class, Record, Interface, Struct, Enum, Method, Property**: Dùng `PascalCase`.
- **Interface**: Bắt đầu bằng tiền tố `I` (ví dụ: `IApplicationDbContext`, `ITokenService`, `ICurrentUserService`).
- **Private Fields**: Bắt đầu bằng dấu gạch dưới và `_camelCase` (ví dụ: `_context`, `_mediator`, `_logger`).
- **Parameters & Local Variables**: Dùng `camelCase` (ví dụ: `cancellationToken`, `userId`, `request`).
- **Constants**: Dùng `PascalCase` (ví dụ: `Roles.Admin`, `Policies.AdminOnly`).

### CQRS Naming:
- **Command**: `<Verb><Entity>Command` (ví dụ: `LoginCommand`, `GoogleLoginCommand`, `CreateClassCommand`).
- **Command Handler**: `<Verb><Entity>CommandHandler`.
- **Command Validator**: `<Verb><Entity>CommandValidator`.
- **Query**: `Get<Entity>Query` hoặc `Get<Entity>ByIdQuery` (ví dụ: `GetStudentsQuery`, `GetClassDetailQuery`).
- **Query Handler**: `Get<Entity>QueryHandler`.
- **DTO**: `<Entity>Dto` hoặc `<Action>Result` (ví dụ: `StudentDto`, `AuthResult`, `ClassSummaryDto`).

### Database (PostgreSQL) Naming:
- **Tên bảng**: `snake_case` số nhiều (`users`, `classes`, `sessions`, `attendance_records`, `refresh_tokens`).
- **Tên cột**: `snake_case` (`user_id`, `full_name`, `created_at`, `is_current`).
- **Khóa chính**: `<singular_table>_id` hoặc quy ước mapped về `Id` trong C#.
- **Index**: `idx_<table_name>_<column_names>` hoặc `uq_<table_name>_<column>` cho Unique constraint.
- **Check Constraint**: `ck_<table_name>_<rule>`.

---

## 3. Controller Convention

- **Mọi Controller phải kế thừa `BaseApiController`**:
  ```csharp
  [ApiController]
  [Route("api/[controller]")]
  public abstract class BaseApiController : ControllerBase { }
  ```
- **Controller cực mỏng (Thin Controller)**:
  - Chỉ nhận HTTP request, trích xuất metadata (IP Address, User-Agent, Current User Id nếu cần), đóng gói vào Command/Query và gọi `await _mediator.Send(command, cancellationToken)`.
  - Tuyệt đối **không viết business logic**, không gọi DbContext hay thực hiện validation phức tạp trong Controller.
- **Authorize & Policy**:
  - Gắn `[Authorize]` trên controller hoặc action cần bảo vệ.
  - Phân quyền theo Policy: `[Authorize(Policy = Policies.AdminOnly)]` hoặc `[Authorize(Policy = Policies.CoordinatorOrAbove)]`.
  - Phân quyền theo Role: `[Authorize(Roles = Roles.Mentor)]`.
- **Trả kết quả HTTP chuẩn**:
  - `GET` thành công: `Ok(result)`.
  - `POST` tạo mới: `Created(uri, result)` hoặc `Ok(result)`.
  - `PUT / PATCH` thành công: `Ok(result)` hoặc `NoContent()`.
  - `DELETE` thành công: `NoContent()` hoặc `Ok(new { message = "..." })`.

---

## 4. Service và Business Logic (CQRS Handler)

- Toàn bộ business logic được hiện thực trong các **Handler của MediatR** đặt tại `Helix.Application/Features/<Feature>/Commands` hoặc `Queries`.
- **Pipeline Behaviors tự động**:
  - `UnhandledExceptionBehavior`: Bắt exception chưa xử lý và log lỗi.
  - `ValidationBehavior`: Tự động kích hoạt FluentValidation trước khi request chạm tới Handler. Nếu dữ liệu không hợp lệ, tự động ném `ValidationException` và ngắt pipeline.
  - `LoggingBehavior`: Tự động đo thời gian thực thi và log các request kéo dài.
- **Handler chỉ phụ thuộc vào Interfaces**:
  - Inject `IApplicationDbContext` để truy vấn dữ liệu.
  - Inject các domain contracts: `ITokenService`, `IIdentityService`, `IGoogleAuthService`, `ICurrentUserService`, `IDateTimeService`.
  - Không bao giờ inject trực tiếp DbContext cụ thể (`ApplicationDbContext`) hay các service tầng Infrastructure vào Handler.

---

## 5. Repository & Database Access

- **Truy vấn trong CQRS Handlers**:
  - Trực tiếp sử dụng `IApplicationDbContext` thông qua LINQ. Điều này cho phép tối ưu hiệu năng tối đa bằng cách dùng `.Select()` chiếu thẳng ra DTO, `.Include()` khi cần, và `.AsNoTracking()` cho các truy vấn đọc.
- **BaseRepository<T>**:
  - Được cấu hình trong `Helix.Infrastructure/Repositories/BaseRepository.cs` phục vụ các thao tác CRUD cơ bản theo entity: `GetByIdAsync(long id)`, `GetAllAsync()`, `AddAsync()`, `Update()`, `Delete()`, `ExistsAsync()`.
- **Quy tắc bất di bất dịch**: Luôn truyền `CancellationToken` vào tất cả các tác vụ database (`ToListAsync`, `FirstOrDefaultAsync`, `CountAsync`, `SaveChangesAsync`).

---

## 6. Entity và DTO

### Entity (`Helix.Domain/Entities`):
- Toàn bộ entity kế thừa từ **`BaseEntity`** với khóa chính kiểu **`long Id`** (`BIGINT` trong PostgreSQL).
- Sử dụng `DateTimeOffset` cho các trường thời gian (`CreatedAt`, `UpdatedAt`).
- Quan hệ Navigation Properties phải khai báo `virtual` và khởi tạo default collection:
  ```csharp
  public virtual ICollection<ClassStudent> ClassStudents { get; set; } = new List<ClassStudent>();
  ```
- Tuyệt đối **không trả Entity trực tiếp ra ngoài Controller**.

### DTO (`Helix.Application/Features/<Feature>/DTOs`):
- Sử dụng C# `record` cho DTO nhằm đảm bảo tính bất biến (immutability):
  ```csharp
  public record StudentDto(long Id, string FullName, string Email, string? Phone);
  ```
- DTO chỉ chứa đúng những trường client cần, loại bỏ hoàn toàn các trường nhạy cảm (`PasswordHash`, `GoogleId`, internal tokens).

---

## 7. EF Core và PostgreSQL

- **Cấu hình Fluent API**:
  - Mỗi Entity có một file cấu hình riêng đặt trong `Helix.Infrastructure/Persistence/Configurations/<Entity>Configuration.cs`.
  - Kế thừa `IEntityTypeConfiguration<T>`.
  - Khóa chính luôn cấu hình: `builder.Property(e => e.Id).HasColumnName("..._id").UseIdentityAlwaysColumn();`.
- **Enums trong PostgreSQL**:
  - Lưu trữ dưới dạng chuỗi `snake_case` thông qua Value Converter:
    ```csharp
    builder.Property(u => u.Role)
        .HasColumnName("role")
        .HasMaxLength(50)
        .HasConversion(v => ConvertEnumToSnakeCase(v), v => ConvertSnakeCaseToEnum<UserRole>(v));
    ```
- **Xóa mềm (Soft Delete)**:
  - Tuyệt đối không xóa vật lý bản ghi nghiệp vụ (`DELETE FROM`). Dùng cờ trạng thái (`status`, `is_deleted`, `is_revoked`).
- **Auditing tự động**:
  - `ApplicationDbContext.SaveChangesAsync()` tự động gán `CreatedAt` và `UpdatedAt` bằng `DateTimeOffset.UtcNow`.
- **Migrations**:
  - Quản lý tập trung tại `Helix.Infrastructure/Persistence/Migrations`. Khi thay đổi schema, tạo migration mới bằng lệnh:
    `dotnet ef migrations add <MigrationName> -s ../Helix.API -p ../Helix.Infrastructure`

---

## 8. Validation

- Sử dụng **FluentValidation** cho tất cả các Command và Query có tham số đầu vào.
- File Validator đặt cùng thư mục với Command/Query:
  ```csharp
  public class LoginCommandValidator : AbstractValidator<LoginCommand>
  {
      public LoginCommandValidator()
      {
          RuleFor(x => x.Email)
              .NotEmpty().WithMessage("Email không được để trống.")
              .EmailAddress().WithMessage("Định dạng email không hợp lệ.");

          RuleFor(x => x.Password)
              .NotEmpty().WithMessage("Mật khẩu không được để trống.");
      }
  }
  ```
- Không validate thủ công trong Controller hoặc Handler; `ValidationBehavior` sẽ tự động trigger và trả về lỗi 400 chuẩn hóa nếu validation thất bại.

---

## 9. Authentication và Authorization

Hệ thống đã hoàn tất cơ chế **Custom Auth** an toàn, Backend sử dụng như sau:

1. **Mật khẩu**:
   - Băm và kiểm tra bằng `IIdentityService` (sử dụng `BCrypt.Net-Next` với workFactor = 12).
2. **Access Token (JWT)**:
   - Sinh bởi `ITokenService.GenerateAccessToken(long userId, string email, string role)`.
   - Chứa các claims: `ClaimTypes.NameIdentifier` (chuỗi Id), `ClaimTypes.Email`, `ClaimTypes.Role`, `Jti`.
   - Thời hạn ngắn (mặc định 60 phút).
3. **Refresh Token (HttpOnly Cookie)**:
   - Sinh chuỗi ngẫu nhiên 64-bytes Base64.
   - Lưu vào bảng `refresh_tokens` có liên kết `user_id`, hỗ trợ **Token Rotation** (thu hồi token cũ, sinh token mới mỗi lần refresh).
   - Đính kèm vào response qua HttpOnly Cookie: `Secure = true/false` (theo HTTPS), `SameSite = Lax`, `Path = "/"`.
4. **Google OAuth SSO**:
   - `IGoogleAuthService.ValidateIdTokenAsync(credential)` xác thực trực tiếp với Google API.
   - **BR-05**: Chỉ cho phép đăng nhập nếu email đã tồn tại trong bảng `users` và đang ở trạng thái `Active`. Không hỗ trợ tự tạo tài khoản mới qua Google SSO.
5. **Trích xuất thông tin người dùng hiện tại**:
   - Inject `ICurrentUserService` để lấy `UserId`, `Email`, `IsAuthenticated`.
   - **BR-06**: Quyền và thông tin người dùng luôn đọc từ server-side JWT context, không tin dữ liệu client gửi lên body.

---

## 10. Error Handling & Response Format

Toàn bộ exceptions được chặn và chuẩn hóa qua [ExceptionHandlingMiddleware.cs](file:///c:/Users/nguye/OneDrive/M%C3%A1y%20t%C3%ADnh/KhanhHoa/helix/backend/src/Helix.API/Middlewares/ExceptionHandlingMiddleware.cs):

| Exception | HTTP Status Code | Ý nghĩa |
|---|---|---|
| `ValidationException` | 400 Bad Request | Dữ liệu đầu vào vi phạm validation rules |
| `NotFoundException` | 404 Not Found | Không tìm thấy tài nguyên yêu cầu |
| `ForbiddenAccessException` | 403 Forbidden | Không có quyền thực hiện hành động |
| `UnauthorizedAccessException`| 401 Unauthorized | Chưa đăng nhập hoặc token không hợp lệ |
| `ConflictException` | 409 Conflict | Vi phạm ràng buộc xung đột (Optimistic Concurrency, Trùng lặp) |
| Các Exception khác | 500 Internal Server Error | Lỗi hệ thống không mong muốn (được log đầy đủ qua Serilog) |

### Chuẩn Response JSON khi lỗi:
```json
{
  "success": false,
  "message": "Thông báo mô tả lỗi cho người dùng",
  "errors": {
    "fieldName": ["Lý do chi tiết vi phạm"]
  }
}
```

---

## 11. API Convention

- **Root URL**: `/api/<controller>`
- **Phương thức HTTP**:
  - `GET`: Truy vấn dữ liệu (không làm thay đổi trạng thái).
  - `POST`: Tạo mới tài nguyên hoặc hành động không idempotent (đăng nhập, chấm điểm).
  - `PUT`: Cập nhật toàn diện tài nguyên.
  - `PATCH`: Cập nhật một phần tài nguyên.
  - `DELETE`: Xóa mềm tài nguyên.
- **Phân trang chuẩn (`PagedResponse<T>`)**:
  - Nhận tham số qua Query: `?pageNumber=1&pageSize=20`.
  - Mặc định `pageSize = 20` (theo đặc tả SRS).
  - Output chuẩn:
    ```json
    {
      "items": [ ... ],
      "pageNumber": 1,
      "pageSize": 20,
      "totalCount": 150,
      "totalPages": 8,
      "hasPreviousPage": false,
      "hasNextPage": true
    }
    ```

---

## 12. Async và Truy vấn Database

- **100% Asynchronous**: Tất cả các hàm I/O, controller actions và database calls phải dùng `async Task<T>` hoặc `async Task` và `await`.
- **Cấm tuyệt đối**: Dùng `.Result` hoặc `.Wait()` (gây thread starvation và deadlock).
- **AsNoTracking**: Mọi truy vấn chỉ đọc (read-only queries) bắt buộc phải gắn `.AsNoTracking()` để giải phóng bộ nhớ và tăng tốc độ query.
- **Projection**: Ưu tiên dùng `.Select(...)` để map trực tiếp từ DbContext sang DTO trên câu lệnh SQL thay vì load cả Entity về RAM rồi mới map.
- **Cancellation**: Luôn truyền `cancellationToken` từ Action qua Handler xuống các hàm EF Core (`ToListAsync(cancellationToken)`, `FirstOrDefaultAsync(cancellationToken)`, `SaveChangesAsync(cancellationToken)`).

---

## 13. Security

- **BR-01**: Khóa tài khoản 30 phút nếu đăng nhập thất bại 5 lần liên tiếp.
- **BR-04**: Đăng nhập lỗi **không bao giờ tiết lộ email có tồn tại trong hệ thống hay không**.
- **BR-06**: Luôn đọc định danh người dùng từ server-side JWT.
- **BR-28**: Dùng Optimistic Concurrency khi sửa điểm để tránh ghi đè dữ liệu đồng thời giữa các mentor.
- **BR-40/41**: File thật lưu trữ tại Cloud Storage (Supabase / Azure Blob), DB chỉ lưu metadata; URL truy cập là SAS / Signed URL có thời hạn.
- **Secrets & Connection Strings**: Đọc qua `backend/.env` (được `.gitignore` bảo vệ). Tuyệt đối không commit password, connection string, JWT Secret lên Git hoặc hardcode vào `appsettings.json`.

---

## 14. Unit Test Convention

Dự án hiện tại **chỉ sử dụng Unit Test** (tại `backend/tests/Helix.UnitTests`), **không yêu cầu Integration Test**. Tuân thủ chặt chẽ theo `.agents/skills/testing/skill.md`:

- **Framework**: `xUnit`, `NSubstitute` (hoặc `Moq`).
- **Cấu trúc test**: Luôn tuân theo pattern **Arrange — Act — Assert (AAA)**.
- **Naming Convention**: `[Method/Feature]_[Scenario]_[ExpectedResult]`
  - Ví dụ: `EnrollStudent_WhenClassIsFull_ThrowsConflictException`
  - Ví dụ: `CalculateRiskScore_WhenConsecutiveAbsencesIsTwo_ReturnsYellow`
- **Quy tắc cô lập (Isolation)**:
  - **Tuyệt đối không kết nối Database thật trong Unit Test**.
  - Mock interface `IApplicationDbContext`, repositories, external services.
- **Bao phủ 4 nhóm test case**:
  1. Success Flow (Happy Path).
  2. Validation Failure (Dữ liệu rác bị chặn bởi Validator).
  3. Business Rule Violation (Vi phạm các quy tắc BR-01 → BR-43).
  4. Edge Cases (Capacity = 0, Danh sách rỗng, Giá trị biên, null).
- **Kiểm thử Rule-based AI**: Bắt buộc viết unit test kiểm tra chính xác các ngưỡng tính điểm rủi ro (Green/Yellow/Red theo BR-30 → BR-35) và thuật toán gợi ý lớp học.

---

## 15. Quy trình khi Implement một Feature mới

Khi được giao phát triển một feature mới ở backend, developer phải thực hiện theo trình tự:

1. **Khảo sát Domain & Schema**:
   - Kiểm tra entity tương ứng trong `Helix.Domain/Entities`.
   - Nếu cần thêm entity/field mới: Định nghĩa Entity kế thừa `BaseEntity`, khai báo `DbSet<T>` trong `ApplicationDbContext` và `IApplicationDbContext`, tạo Fluent API configuration tại `Helix.Infrastructure/Persistence/Configurations/`, sau đó tạo Migration EF Core.
2. **Tạo cấu trúc Feature CQRS**:
   - Tạo thư mục `backend/src/Helix.Application/Features/<FeatureName>/`.
   - Tạo các thư mục con: `Commands/`, `Queries/`, `DTOs/`.
3. **Định nghĩa Command / Query & DTO**:
   - Viết record Command/Query kế thừa `IRequest<TResponse>`.
   - Viết DTO trả về.
4. **Xây dựng Validator**:
   - Tạo class kế thừa `AbstractValidator<TCommand>` hoặc `AbstractValidator<TQuery>`.
5. **Xây dựng Handler**:
   - Implement `IRequestHandler<TRequest, TResponse>`.
   - Inject `IApplicationDbContext` và các interface cần thiết.
   - Hiện thực hóa logic, đối chiếu chính xác các Business Rules (`BR-xx`) trong SRS.
6. **Tạo / Bổ sung Controller Endpoint**:
   - Tạo hoặc mở `Helix.API/Controllers/<FeatureName>Controller.cs` kế thừa `BaseApiController`.
   - Gắn route, HTTP verb, `[Authorize]` policy, inject `IMediator`, gọi `_mediator.Send(...)`.
7. **Viết Unit Test**:
   - Tạo test class trong `backend/tests/Helix.UnitTests/Features/<FeatureName>/`.
   - Viết các test case kiểm tra Handler (Success, Validation, BR violation, Edge cases).
8. **Kiểm tra biên dịch & Chạy Test**:
   - Chạy `dotnet test` đảm bảo 100% tests pass và không có warning/lỗi.

---

## 16. Checklist trước khi hoàn thành Feature

Trước khi đánh dấu feature backend hoàn tất (Definition of Done), hãy tự kiểm tra:

- [ ] **Architecture**: Đúng tầng (Domain → Application → Infrastructure → API). Không có dependency ngược.
- [ ] **Thin Controller**: Controller chỉ gọi `IMediator.Send()`, không có logic nghiệp vụ hay truy vấn DB.
- [ ] **CQRS Handler**: Chỉ inject interfaces (`IApplicationDbContext`, contracts), không inject trực tiếp class cụ thể.
- [ ] **Validation**: Có đầy đủ class Validator FluentValidation cho các inputs.
- [ ] **Asynchronous**: 100% async/await, đã truyền `cancellationToken` vào các phương thức EF Core.
- [ ] **Performance**: Truy vấn đọc đã dùng `.AsNoTracking()` và `.Select()` sang DTO.
- [ ] **Soft Delete**: Không dùng `Remove()` cho dữ liệu nghiệp vụ, chỉ cập nhật cờ trạng thái xóa mềm.
- [ ] **Authorization**: Đã gắn `[Authorize]` và phân quyền đúng theo Role/Policy (BR-06).
- [ ] **Business Rules**: Đã đối chiếu và thỏa mãn toàn bộ BR-xx liên quan trong SRS.
- [ ] **Unit Tests**: Đã viết Unit Test bao phủ (AAA pattern), mock dependencies, không dùng DB thật.
- [ ] **Build & Test**: `dotnet build` thành công `0 errors`, toàn bộ test trong `dotnet test` đều PASS.
