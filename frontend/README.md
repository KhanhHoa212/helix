# HELIX Frontend

The HELIX frontend is the role-based web client for the Hope English Learning & Intelligent Experience platform. It uses the real HELIX API and provides dedicated workspaces for administrators, coordinators, mentors, students, and Hope School representatives.

## Requirements

- Node.js 20.19 or newer, or Node.js 22.12 or newer
- npm 9 or newer
- HELIX API available locally at `http://localhost:5250` unless another proxy target is configured
- A Google OAuth web client ID for Google sign-in

## Environment

Copy `.env.example` to `.env.local` and fill in local values:

```dotenv
VITE_API_URL=http://localhost:5250
VITE_GOOGLE_CLIENT_ID=your-google-web-client-id.apps.googleusercontent.com
```

`VITE_API_URL` is the Vite development proxy target. Browser code always calls `/api/...`.

Environment files containing credentials are ignored by Git. Do not commit `.env` or `.env.local`.

## Local development

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. The API should be listening on the configured proxy target.

Google Cloud must allow the exact frontend origin, normally `http://localhost:5173`, in the OAuth client's authorized JavaScript origins.

## Quality checks

```bash
npm run format:check
npm run lint
npm run build
npm run test:quality
npm run test:routes
npm run test:e2e
```

Use `npm run format` to apply the repository formatter. The browser audit uses the locally installed Google Chrome and verifies the supported desktop, tablet, and mobile widths.

## Runtime architecture

- React 19 and Vite
- React Router with browser history URLs
- Axios through the centralized client in `src/shared/api`
- Access tokens kept in memory with refresh-token cookie support
- Feature API modules under `src/features`
- Shared loading, empty, error, confirmation, pagination, and toast components
- Tailwind CSS 3.4 with project tokens in `tailwind.config.js`
- Utility classes for shared primitives, plus a component stylesheet for the
  existing editorial layouts, complex selectors, and responsive composition

Pages must not call Axios directly, use mock data after an API failure, store business data in `localStorage`, or report success before the server confirms a mutation.

## Supported behavior

- Real credential and Google authentication, refresh, logout, and role guards
- Admin user workflows backed by existing endpoints
- Coordinator program, course, class, enrollment, and session workflows
- Mentor class, session, attendance, material, assignment, submission, and grading workflows
- Student learning profile, course, session, assignment, submission, grade, and feedback workflows

Screens without a backend endpoint display an explicit unavailable state and do not persist fake changes.

## Deployment

Build the application with:

```bash
npm run build
```

Deploy the generated `dist/` directory and configure the host to serve `index.html` as the fallback for client-side routes. Route `/api/*` requests to the HELIX API in the deployment environment.
