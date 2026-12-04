# HELIX Frontend Architecture

> Verified against `frontend/src` and `frontend/package.json` on **2026-09-17**.

> Import workflow and dependency notes updated on **2026-09-29**. See
> [student import approval](../student-import-approval.md).

## 1. Architectural shape

The frontend uses a feature-based structure with two kinds of features:

- **Role/workspace features** own routed screens: `admin`, `coordinator`, `mentor`,
  `student`, and `hope-school`.
- **Domain contract features** own reusable API functions and TypeScript contracts:
  `assignments`, `attendance`, `grades`, `lookups`, `materials`, `notifications`,
  `sessions`, `student-imports`, and `submissions`.

This split is deliberate. A Mentor or Student page may consume the same assignment or
submission API without duplicating contracts. Role features must not import pages or
private implementation details from another role feature.

## 2. Current source tree

```text
frontend/src/
├── app/
│   └── App.tsx                  # Query/Auth providers, lazy pages, route registry
├── components/
│   ├── common/                  # Async states, pagination, dialogs, action/menu helpers
│   └── ui/
│       └── index.tsx            # Shared UI primitives and design-system helpers
├── features/
│   ├── admin/
│   │   ├── api/                 # usersApi, auditApi
│   │   ├── pages/
│   │   └── types/
│   ├── auth/
│   │   ├── api/authApi.ts
│   │   ├── pages/LoginPage.tsx
│   │   ├── types/
│   │   ├── AuthContext.tsx
│   │   └── ProtectedRoute.tsx
│   ├── coordinator/
│   │   ├── api/                 # programs, courses, classes
│   │   ├── components/
│   │   ├── pages/
│   │   ├── types/
│   │   ├── queryKeys.ts
│   │   └── routes.ts
│   ├── mentor/pages/
│   ├── student/
│   │   ├── api/learningProfilesApi.ts
│   │   ├── pages/
│   │   └── types/
│   ├── hope-school/{api,components,pages,types}/
│   └── {assignments,attendance,grades,lookups,materials,
│        notifications,sessions,submissions}/
│       ├── api/
│       └── types/
├── layouts/
│   ├── AppShell.tsx
│   └── AuthLayout.tsx
├── pages/shared/                # Public/global pages not owned by one role
├── shared/
│   ├── api/
│   │   ├── client.ts
│   │   └── apiError.ts
│   ├── constants/pagination.ts
│   ├── hooks/useApiResource.ts
│   ├── types/api.ts
│   └── utils/cn.ts
├── index.css
└── main.tsx
```

Do not create empty folders for a hypothetical future structure. Follow the nearest
working feature and add only the folders required by the change.

## 3. Placement rules

### Routed pages

- A page for one role belongs in `features/<role>/pages/`.
- A page shared across authenticated roles or public users may live in `pages/shared/`.
- A domain contract feature normally has no page; it exposes API functions and types to
  role pages.
- A page must not import another page to reuse business behavior. Extract a reusable
  component or domain API/type instead.

### Components

- `components/ui/index.tsx`: presentation primitives and design-system helpers used
  across workspaces (`Button`, `DataTable`, `Field`, `Modal`, `StatusBadge`, and others).
- `components/common/`: reusable structural components such as async states,
  `Pagination`, dialogs, and menus.
- `features/<role>/components/`: components that encode one workspace's presentation or
  navigation behavior.

Shared components must not call feature APIs or contain role-specific business rules.

### Shared technical code

`shared/` contains application-wide technical infrastructure only:

- generic Axios/error handling;
- generic paged/API types;
- query wrapper and generic hooks;
- pagination constants;
- presentation utilities such as `cn`.

Business DTOs and endpoint functions stay in their domain or role feature.

## 4. Imports and formatting

- Use the `@/` alias for source imports.
- Keep TypeScript strict; avoid `any`. Normalize caught values from `unknown`.
- Existing code is formatted by Prettier with double quotes and semicolons.
- Do not introduce a barrel file merely to shorten one import. Use the established
  direct module path unless a public feature entry point already exists.
- Role pages may import API/types from domain contract features. Avoid role-to-role
  imports and circular feature dependencies.

## 5. Routing and authorization

- `main.tsx` creates a `createBrowserRouter` / `RouterProvider` root (required for unsaved-change blockers), the Google OAuth provider, and the global Sonner
  toaster.
- The data router root delegates to `App`; `app/App.tsx` still owns `QueryClientProvider`, `AuthProvider`, all lazy page
  imports, and the complete `<Routes>` registry.
- Do not assume a `routes.tsx` file exists. If routing is refactored later, update this
  document and all references in the same change.
- `ProtectedRoute` accepts `roles?: UserRole[]` and renders its `children` directly.
- Unauthenticated users go to `/login`; authenticated users with the wrong role go to
  `/unauthorized`.
- Frontend role checks improve UX only. Backend authorization remains authoritative.
- Coordinator URL builders currently live in `features/coordinator/routes.ts`; other
  routes are still literals in `App.tsx` and `AppShell.tsx`. Follow the local pattern and
  avoid creating a competing global route registry in an unrelated change.

## 6. Authentication and HTTP

Use the default Axios singleton from `@/shared/api/client` for all ordinary API calls.

It currently provides:

- `baseURL: "/api"` and `withCredentials: true`;
- in-memory access-token storage;
- Bearer-token injection;
- a single shared refresh promise to avoid parallel refresh storms;
- one retry of the original request after a successful refresh;
- authentication-failure notification to `AuthContext`;
- normalized `ApiError` failures.

Rules:

- Do not store access or refresh tokens in `localStorage`/`sessionStorage`.
- Do not call a hard-coded backend origin from browser code.
- Do not create another Axios instance for a feature.
- Feature API functions return `response.data`, accept an optional request config, and
  keep endpoint-specific DTOs in that feature's `types/`.
- Do not replace API failures with mock data or report mutation success before the
  server confirms it.

## 7. Server state, mutations, and pagination

`useApiResource` wraps TanStack Query's `useQuery` and returns `data`, `error`,
`loading`, `refreshing`, `reload`, and `setData`.

The global `QueryClient` currently uses:

```text
queries.retry = false
queries.refetchOnWindowFocus = false
queries.staleTime = 30_000
mutations.retry = false
```

Mutation flows use direct feature API calls or TanStack `useMutation`, followed by
precise query invalidation. Admin import and student import approval use mutation
hooks. Follow the neighboring feature instead of introducing a competing convention.

For unbounded lists:

- request one server page at a time;
- default to `DEFAULT_PAGE_SIZE` (`10`);
- support only validated sizes 10, 20, 50, and 100 in the shared UI;
- render `components/common/Pagination`;
- reset to page 1 when filters/search/parent/page size changes;
- include all paging/filter values in the query key;
- invalidate the relevant query family after a mutation;
- never fetch a large arbitrary page and paginate it again in the table.

Small lookup and explicitly bounded child collections may return arrays.

## 8. Forms and validation

Many current forms use React `useState`, `Field`, native input constraints, and
normalized server validation errors. React Hook Form, Zod, and `@hookform/resolvers`
are also installed; inspect the relevant feature before choosing a form pattern.

When adding a form:

- follow the neighboring page's controlled-state pattern;
- enforce simple client constraints for usability;
- treat server validation/business rules as authoritative;
- disable duplicate submissions and show the busy state;
- surface normalized field/general errors;
- do not add a form library as an incidental dependency.

## 9. Styling and UI states

- Tailwind utility classes are the primary styling mechanism.
- `index.css` contains Tailwind layers, global base rules, and CSS design tokens;
  `src/styles/themes.css` defines all four curated themes (`light`, `paper`, `dusk`, `lagoon`).
- `tailwind.config.js` maps brand/accent/ink/canvas/surface/line tokens and uses a Segoe
  UI/Arial/Helvetica system font stack.
- Every new or updated screen/component must support all four themes (`light`, `paper`,
  `dusk`, `lagoon`) without bright daylight glare or dark-on-dark contrast failures at night:
  prefer semantic tokens (`bg-surface`, `bg-surface-muted`, `text-ink`, `text-ink-muted`,
  `border-line`) and `ocean-hero-banner` / `ocean-hero-cta` / `ocean-hero-pill` over hardcoded
  light hexes or unmapped Tailwind pastel/opacity utilities. When introducing any new light
  surface, gradient, border, ring, or dark text utility, add its mapping in `src/styles/themes.css`
  and verify all four themes visually before merging.
- Use `cn()` when class composition is conditional or overridable.
- Inline style is limited to values that Tailwind cannot know at build time, such as
  progress width, calculated coordinates, row height, or animation duration.
- Use Lucide React icons, and do not use AI-slop decorative icons (`Sparkles`, `Wand2`,
  `WandSparkles`) in new or updated UI — choose domain-specific icons instead (checked by
  `npm run test:quality`). Sonner provides the global toaster; existing pages also use
  the shared inline `Toast` primitive.

Data-driven screens must distinguish:

1. loading/skeleton;
2. empty result;
3. request error with retry where useful;
4. success;
5. unavailable capability when the backend endpoint does not exist.

Do not turn an unavailable capability into a local-only fake workflow.

## 10. API contracts

- Backend JSON uses camelCase property names.
- Enums are serialized as names, for example `"Upcoming"`, `"InProgress"`, and
  `"HopeSchoolRepresentative"`; do not coerce them to numbers.
- Unbounded lists use `PagedResponse<T>` from `shared/types/api.ts`.
- Errors are normalized from `{ success, message, errors }` and Problem Details-like
  shapes by `normalizeApiError`.
- Date/time strings from the API represent UTC instants where the backend uses
  `DateTimeOffset`; convert only at the display boundary.

## 11. Current unavailable areas

The current backend does not provide real enrollment or notification data. System
configuration, AI practice, assessments, payments, and meeting workspace remain
unavailable. Keep explicit unavailable states until real endpoints/contracts exist.
Admin direct student import and Representative import approval now have dedicated
API workflows. Account creation through import does not imply class enrollment.

## 12. Quality checks

The frontend has no Vitest/Jest unit-test runner. Current checks are:

```text
npm run format:check
npm run typecheck
npm run lint
npm run build
npm run test:quality
npm run test:routes
npm run test:e2e
npm run test:imports
```

`test:quality` and `test:routes` are Node repository audits. `test:e2e` uses the locally
installed browser through Playwright Core. Visual capture/comparison scripts also exist.
Run the smallest relevant checks during iteration and the broader suite for shared or
routing changes.
