# HELIX — Notification System Comprehensive Upgrade Sign-off (Phases 1–5)

> Date: **2026-10-27**  
> Status: **Completed & Verified**  
> Architecture: **ASP.NET Core (.NET 10) Clean Architecture + SignalR / React 19 + TanStack Query**

---

## 1. Executive Summary

This document serves as the final sign-off and architecture record for the 5-phase overhaul and hardening of the HELIX Notification System across Backend (.NET 10 / MediatR / EF Core / SignalR) and Frontend (React 19 / TanStack Query / Vite / Tailwind CSS).

The upgrade achieved:
1. **Contract Unification & Realtime Integrity**: Realtime SignalR pushes strictly send persisted database records with real IDs (`Id > 0`). No dummy DTOs or `id = 0` are pushed.
2. **Architecture Purity & Clean DI**: All feature handlers (`ReturnGrade`, `ReopenAssignment`, `ChangeAssignmentStatus`, `EnrollBatchStudents`, `SetupPassword`) depend exclusively on the `IAppNotificationPublisher` abstraction with zero concrete instantiation or legacy overloads.
3. **Transaction Safety & Cancellation Resilience**: Realtime broadcasts occur strictly *after* database transactions commit, preventing phantom toasts on rolled-back operations. In addition, cancellation exceptions during post-commit realtime dispatch are suppressed gracefully so that committed business transactions are not falsely reported as failed if a client disconnects.
4. **End-to-End Defense-in-Depth Sanitization**: URL policies are unified between Backend and Frontend (permitting safe internal relative routes, HTTPS external links, and loopback HTTP). In addition to publisher sanitization, `ApplicationDbContext.SaveCoreAsync` automatically intercepts and sanitizes any added/modified `Notification` entity before persistence.
5. **Realtime User Mapping Security**: `SignalRUserIdProvider` strictly parses and validates positive `long` user IDs from standard `ClaimTypes.NameIdentifier` and `sub` claims, preventing arbitrary connection binding.
6. **Optimistic UI & Concurrency Robustness**: Frontend operations serialize optimistic cache updates via a module-scoped FIFO queue, eliminating race conditions and snapshot rollback clobbering across components. Redundant `markAsRead` calls in click handlers have been eliminated.
7. **Production Header Notification Popover**: An accessible popover with dynamic unread badge, loading/error states, quick view of 6 latest notifications, mark-all-read action, Escape key dismiss, and seamless deep-link navigation.

---

## 2. Phase-by-Phase Completion Summary

### Phase 1: Contract Unification & Backend Publisher Pattern
- **Problem Solved**: Handlers previously called `_context.Notifications.Add` ad-hoc and pushed transient DTOs with `Id = 0`.
- **Implementation**:
  - Defined `IAppNotificationPublisher` contract (`Enqueue`, `EnqueueMany`, `DispatchQueuedRealtimeAsync`).
  - Implemented `AppNotificationPublisher` with batch queuing, deduplication, URL sanitization, and per-user realtime delivery containing concrete DB IDs.

### Phase 2: Header Notification Popover & UX State Management
- **Implementation**:
  - Created [NotificationPopover.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/components/NotificationPopover.tsx) integrated into [AppShell.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/layouts/AppShell.tsx).
  - Unread badge display (caps at `99+`), 6 latest notifications with status/type styling.
  - Keyboard and focus handling (Escape to dismiss, outside click to dismiss, focus management into popover panel).
  - Removed aggressive 30s background polling; relied on event-driven SignalR push + TanStack Query focus/reconnect recovery.
  - Standardized notification icons, badges, colors, and relative timestamps in [notificationHelpers.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/utils/notificationHelpers.tsx).

### Phase 3: Detail Modal & Safe Navigation
- **Implementation**:
  - Created [NotificationDetailModal.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/components/NotificationDetailModal.tsx).
  - Built [useNotificationActions.ts](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/hooks/useNotificationActions.ts) for unified actions across popover and Notification Center.
  - Safe internal navigation (`/student/...`) and external link opening (`https://...` with `_blank` + `noopener,noreferrer`).
  - Automatic mark-as-read when opening notification details.

### Phase 4: Hardening, IDOR & Concurrency Safeguards
- **Implementation**:
  - Created [NotificationUrlSanitizer.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Common/Security/NotificationUrlSanitizer.cs) with strict whitelist (internal paths, HTTPS, localhost loopback; rejects `javascript:`, `data:`).
  - Added persistence interception in [ApplicationDbContext.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Infrastructure/Persistence/ApplicationDbContext.cs) `SaveCoreAsync`.
  - Implemented [SignalRUserIdProvider.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.API/Hubs/SignalRUserIdProvider.cs) validating positive integer IDs.
  - Added [NotificationErrorBoundary.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/components/NotificationErrorBoundary.tsx) with cache reset on retry.
  - Standardized all remaining handlers on `IAppNotificationPublisher`:
    - [ReopenAssignmentCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Assignments/Commands/ReopenAssignment/ReopenAssignmentCommandHandler.cs)
    - [ChangeAssignmentStatusCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Assignments/Commands/ChangeAssignmentStatus/ChangeAssignmentStatusCommandHandler.cs)
    - [EnrollBatchStudentsCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Enrollments/Commands/EnrollBatchStudents/EnrollBatchStudentsCommandHandler.cs) (moved dispatch after transaction commit)
    - [SetupPasswordCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Auth/Commands/SetupPassword/SetupPasswordCommandHandler.cs)
  - Upgraded frontend mutation queue to module-level FIFO promise chain.
  - Streamlined `handleNotificationClick` to guarantee single-fire `markAsRead`.
  - Cleaned up all constructor overloads in Application layer.
  - Handled post-commit cancellation resilience in `AppNotificationPublisher.DispatchQueuedRealtimeAsync`.

### Phase 5: Verification & Delivery
- Comprehensive verification executed across Backend and Frontend:
  - Full Backend Unit Tests with standard project reference compilation (`dotnet test`).
  - Frontend typecheck (`npm run typecheck`), linter (`npm run lint`), and production build (`npm run build`).

---

## 3. Database Indexing Analysis & Recommendation

The notification list query filters by `UserId`, sorted by `CreatedAt DESC, Id DESC`.
- **Current schema**: Contains index on `(user_id, is_read)` (which serves unread counting and filter queries) and a separate index on `created_at`.
- **Optimization roadmap**: As notification volume grows in production, `EXPLAIN ANALYZE` on representative datasets should be evaluated. A composite index `(user_id, created_at DESC, notification_id DESC)` is recommended to be introduced via a dedicated EF Core migration when volume warrants it.

---

## 4. Verification Test Evidence

| Test Suite / Tool | Command Line | Result | Status |
|---|---|---|---|
| **Backend Unit Tests** | `dotnet test backend/tests/Helix.UnitTests/Helix.UnitTests.csproj` | **Passed: 2,083 / Failed: 0 / Skipped: 0** (All project references built) | ✅ PASS |
| **Frontend TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **0 error** | ✅ PASS |
| **Frontend ESLint** | `npm run lint` (`eslint .`) | **0 error, 0 warning** | ✅ PASS |
| **Frontend Production Build** | `npm run build` (`vite build`) | **Built successfully without errors** | ✅ PASS |

---

## 5. Modified & Added Files Index

### Backend
- Added [SignalRUserIdProvider.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.API/Hubs/SignalRUserIdProvider.cs)
- Added [NotificationUrlSanitizer.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Common/Security/NotificationUrlSanitizer.cs)
- Added [SignalRUserIdProviderTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/API/SignalRUserIdProviderTests.cs)
- Modified [Program.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.API/Program.cs)
- Modified [AppNotificationPublisher.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Common/Notifications/AppNotificationPublisher.cs)
- Modified [ReopenAssignmentCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Assignments/Commands/ReopenAssignment/ReopenAssignmentCommandHandler.cs)
- Modified [ChangeAssignmentStatusCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Assignments/Commands/ChangeAssignmentStatus/ChangeAssignmentStatusCommandHandler.cs)
- Modified [EnrollBatchStudentsCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Enrollments/Commands/EnrollBatchStudents/EnrollBatchStudentsCommandHandler.cs)
- Modified [SetupPasswordCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Auth/Commands/SetupPassword/SetupPasswordCommandHandler.cs)
- Modified [ReturnGradeCommandHandler.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Application/Features/Grades/Commands/ReturnGrade/ReturnGradeCommandHandler.cs)
- Modified [ApplicationDbContext.cs](file:///d:/FPT/Đồ án/Project/helix/backend/src/Helix.Infrastructure/Persistence/ApplicationDbContext.cs)
- Modified [Helix.UnitTests.csproj](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Helix.UnitTests.csproj)
- Modified Unit Tests: [ReopenAssignmentTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Assignments/ReopenAssignmentTests.cs), [ChangeAssignmentStatusTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Assignments/ChangeAssignmentStatusTests.cs), [SetupPasswordCommandHandlerTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Auth/SetupPasswordCommandHandlerTests.cs), [EnrollBatchStudentsCommandHandlerTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Enrollments/EnrollBatchStudentsCommandHandlerTests.cs), [EnrollmentReportCoverageTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Enrollments/EnrollmentReportCoverageTests.cs), [BatchEnrollmentPreviewTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Enrollments/BatchEnrollmentPreviewTests.cs), [ExerciseWorkflowTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Exercises/ExerciseWorkflowTests.cs), [AppNotificationPublisherTests.cs](file:///d:/FPT/Đồ án/Project/helix/backend/tests/Helix.UnitTests/Features/Notifications/AppNotificationPublisherTests.cs).

### Frontend
- Added [NotificationPopover.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/components/NotificationPopover.tsx)
- Added [NotificationDetailModal.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/components/NotificationDetailModal.tsx)
- Added [NotificationErrorBoundary.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/components/NotificationErrorBoundary.tsx)
- Added [notificationHelpers.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/utils/notificationHelpers.tsx)
- Added [useNotificationActions.ts](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/hooks/useNotificationActions.ts)
- Modified [useNotificationHub.ts](file:///d:/FPT/Đồ án/Project/helix/frontend/src/features/notifications/hooks/useNotificationHub.ts)
- Modified [AppShell.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/layouts/AppShell.tsx)
- Modified [NotificationCenterPage.tsx](file:///d:/FPT/Đồ án/Project/helix/frontend/src/pages/shared/NotificationCenterPage.tsx)

---

## 6. Conclusion & Project Sign-off

The Notification System is fully hardened, scalable, clean, and production-ready. All architectural standards, Clean Architecture rules, and senior engineering findings have been addressed and verified with confirmed outputs across the entire backend and frontend test suites.
