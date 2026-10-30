# HELIX frontend route inventory

Last reviewed: 14 September 2026. The inventory is derived from `src/App.jsx`.
`npm run test:routes` renders every entry and verifies that role-protected pages
do not fall through to the unavailable or not-found views.

## Public and shared routes

| Route | Access | Current behavior |
| --- | --- | --- |
| `/` | Public | Redirects to `/welcome` |
| `/welcome` | Public | Product introduction and sign-in entry point |
| `/login` | Public | Google and optional credential sign-in |
| `/forgot-password` | Public | Unavailable because no recovery endpoint exists |
| `/first-login` | Public | Unavailable because no setup endpoint exists |
| `/unauthorized` | Public | Access-denied state |
| `/profile` | Authenticated | Read-only account information |
| `/notifications` | Authenticated | Notification list |

## Admin routes

| Route | Current behavior |
| --- | --- |
| `/admin` | Overview derived from available API data |
| `/admin/users` | Paginated user management |
| `/admin/users/new` | Create a user |
| `/admin/users/:userId/edit` | Edit a user |
| `/admin/users/import` | Explicitly unavailable; no import endpoint exists |
| `/admin/config` | Explicitly unavailable; no configuration endpoint exists |
| `/admin/timetable` | Explicitly unavailable; no administrator session query exists |
| `/admin/audit` | Read-only, paginated administration audit trail |

## Coordinator routes

| Route | Current behavior |
| --- | --- |
| `/coordinator` | Operational overview |
| `/coordinator/programs` | Program list and mutations |
| `/coordinator/programs/:programId` | Program details |
| `/coordinator/courses` | Course list and mutations |
| `/coordinator/classes` | Class, mentor, and recurring schedule management |
| `/coordinator/enrollment` | Read-only enrollment list |
| `/coordinator/sessions` | Concrete session management |
| `/coordinator/timetable` | Legacy redirect to `/coordinator/sessions` |

## Mentor routes

| Route | Current behavior |
| --- | --- |
| `/mentor` | Teaching overview |
| `/mentor/classes` | Assigned classes |
| `/mentor/classes/:classId` | Class details |
| `/mentor/session/:sessionId?` | Session teaching details and materials |
| `/mentor/classes/:classId/sessions/:sessionId?view=session&tab=students` | Attendance in the class workspace |
| `/mentor/attendance` | Legacy redirect to assigned classes (no separate page) |
| `/mentor/attendance/:sessionId` | Legacy redirect to the session's class attendance tab |
| `/mentor/materials` | Mentor-owned material library |
| `/mentor/assignments` | Assignment lifecycle and attachments |
| `/mentor/grading` | Submission grading and return workflow |
| `/mentor/timetable` | Assigned sessions grouped by week |
| `/mentor/meet` | Explicitly unavailable; no meeting-room endpoint exists |

## Student and Hope School routes

| Route | Access | Current behavior |
| --- | --- | --- |
| `/student` | Student | Learning overview |
| `/student/courses` | Student | Enrolled courses |
| `/student/learning-profile` | Student | Learning profile and lookup options |
| `/student/sessions` | Student | Legacy redirect to the weekly timetable |
| `/student/timetable` | Student | Real sessions grouped by week |
| `/student/classes/:classId/sessions/:sessionId` | Student | Published tests and assignments in the selected session; opens the existing submission workflows |
| `/student/assignments` | Student | Assignment list |
| `/student/assignments/:assignmentId` | Student | Submission workflow |
| `/student/grades/:assignmentId` | Student | Returned grade and feedback |
| `/student/ai/*` | Student | Explicitly unavailable |
| `/student/assessments` | Student | Explicitly unavailable |
| `/student/wallet` | Student | Explicitly unavailable |
| `/hope-school` | Hope School representative | Dedicated unavailable workspace |

The wildcard route renders a not-found state. It never redirects users into a
different role workspace.
