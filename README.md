<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/helix-logo-dark.svg">
  <img src="docs/assets/readme/helix-logo.svg" alt="HELIX — Hope English Learning" width="300">
</picture>

### Hope English Learning & Intelligent eXperience

A role-based English learning platform with an AI learning companion, built for Hope School programs run with FPT University Da Nang.

[![Live](https://img.shields.io/badge/live-helix.id.vn-0d79c7)](https://www.helix.id.vn/)
![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)
![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-8E75B2?logo=googlegemini&logoColor=white)
![Azure](https://img.shields.io/badge/hosted%20on-Azure%20App%20Service-0078D4)

[Live app](https://www.helix.id.vn/) · [Features](#features) · [Architecture](#architecture) · [Getting started](#getting-started) · [Documentation](#documentation)

</div>

---

## Overview

HELIX brings everything a Hope School English program needs into one web app: programs, classes and timetables for staff; lessons, attendance, assignments and grading for mentors; and, for students, a personal learning space that knows each skill's level and plans what to practise today.

The student side is built around an **AI learning companion**. An adaptive placement test measures each skill on the CEFR scale. A short daily plan then mixes self-study sets, AI speaking calls and listening videos. Every answer and recorded mistake feeds a shared learning profile, which the Learning Hub, the overview and the proficiency profile all read, so the three screens always agree.

| 5 roles | 51 API controllers | 117 domain entities | 110 EF Core migrations | 18 tracked AI features | 6,500+ backend unit tests |
| :-: | :-: | :-: | :-: | :-: | :-: |

## Screenshots

| Student overview | Learning Hub | Proficiency profile |
| :-: | :-: | :-: |
| <img src="docs/assets/readme/student-overview.png" alt="Student overview with today's route" width="280"> | <img src="docs/assets/readme/learning-hub.png" alt="Learning Hub with today's plan" width="280"> | <img src="docs/assets/readme/proficiency-profile.png" alt="Proficiency profile with the AI review" width="280"> |
| **AI speaking call** | **Mentor class workspace** | **Academic assistant** |
| <img src="docs/assets/readme/ai-speaking.png" alt="AI speaking roleplay call" width="280"> | <img src="docs/assets/readme/mentor-class.png" alt="Mentor class workspace" width="280"> | <img src="docs/assets/readme/academic-assistant.png" alt="Coordinator academic assistant" width="280"> |

## Features

<details open>
<summary><b>Student</b>: personal learning space</summary>

- **Overview**: today's route as an ocean map, upcoming lessons, homework and the study streak.
- **Learning Hub**: a daily plan of 5, 10 or 15 minutes a day, shown in the same order on every screen, "Fix your mistakes" by topic, and self-study by skill.
- **Self-study**: Grammar, Vocabulary and Reading sets at the student's practice level, which moves up or down with recent answers; mistake reviews built from recorded mistakes.
- **Adaptive placement test**: a per-skill CEFR level (PreA1 to C2) with a retake waiting period.
- **Proficiency profile**: a level per skill, the evidence behind it, and an AI review of where the student stands and what to fix for the next level.
- **AI speaking**: roleplay scenarios and free chat with an AI partner, a call report with corrections, pronunciation scoring and "Fix it" drills.
- **Listening**: YouTube lessons with AI quizzes and sentence dictation.
- **Vocabulary and games**: Word Quest lessons, a word notebook, dictation decks and a game arcade.
- **Dolphin pond**: a dolphin to care for, paid in coins for study days, with a wardrobe and a leaderboard.
- **Classroom**: classes, sessions, online exercises, grades with feedback, attendance and timetable.

</details>

<details>
<summary><b>Mentor</b>: teaching workspace</summary>

- Assigned classes, sessions and timetable, with live attendance and its history.
- Materials, and assignments with online exercises imported from Word or PDF (AI extraction and topic tagging).
- An exercise library, and grading with AI feedback suggestions that never set a final grade.

</details>

<details>
<summary><b>Coordinator</b>: academic operations</summary>

- Programs, courses, classes, sessions, the school timetable, mentors and enrollment.
- Review of student imports sent by the Hope School representative.
- Placement assessments and results, and the question bank with AI generation, completion and quality review.
- The **academic assistant**: a chat agent that drafts programs, courses and classes, checks timetables and mentor conflicts, and answers class and schedule questions. It creates records only after the coordinator confirms them.

</details>

<details>
<summary><b>Admin</b>: system management</summary>

- Users (create, import, edit status and role) and full academic management.
- The audit log, with a monthly archive to cloud storage, and system monitoring.
- AI usage reports per feature (status, success rate, latency, tokens, users), which store no prompt or answer content.
- A planned maintenance window with a notice to all users.

</details>

<details>
<summary><b>Hope School representative</b>: partner view</summary>

- Student import submission with a shared batch history.
- A dashboard with today's lessons and absence alerts.
- A read-only class workspace and student tracking, with Excel export.

</details>

### AI features

Every AI feature runs on **Google Gemini**, called from the server only. Pronunciation is scored by a separate wav2vec2 service.

| Area | What the AI does | Safeguard |
| --- | --- | --- |
| Academic assistant | Drafts programs, courses and classes; looks up classes and mentor schedules | Creates records only after the coordinator confirms them |
| Exercises | Extracts exercises from Word and PDF files, tags topics, explains answers | The mentor reviews before publishing |
| Question bank | Generates, completes and reviews questions | Questions stay drafts until a person approves them |
| Grading | Suggests written feedback for submissions | Never sets a final grade |
| Placement and profile | Writes placement feedback and the proficiency review | Uses only measured evidence; scores and internal codes are refused |
| AI speaking | Holds the conversation, writes the call report, speaks the replies | Mistakes are stored by topic for review |
| Practice | Mistake-review sets, listening quizzes, dictation decks | Practice does not change measured levels |
| Usage tracking | Records one operation per AI call | No prompt or answer content is stored |

## Architecture

```mermaid
flowchart LR
    browser["Browser<br/>React 19 SPA"] -->|"HTTPS /api, /hubs"| app
    browser -.->|"Google Sign-In"| google["Google OAuth"]
    subgraph azure["Azure App Service (Linux)"]
        app["ASP.NET Core 10 API<br/>static SPA · SignalR · background workers"]
    end
    app --> db[("PostgreSQL<br/>Supabase")]
    app --> r2[("Cloudflare R2<br/>files and archives")]
    app --> gemini["Google Gemini API"]
    app --> pron["Pronunciation service<br/>FastAPI · wav2vec2"]
    app --> smtp["SMTP email"]
```

The backend follows **Clean Architecture** with feature-oriented CQRS handlers:

```mermaid
flowchart LR
    api["Helix.API<br/>controllers · SignalR hubs"] --> application["Helix.Application<br/>MediatR handlers · validators"]
    api --> infrastructure["Helix.Infrastructure<br/>EF Core · Gemini · R2 · email"]
    infrastructure --> application
    application --> domain["Helix.Domain<br/>entities · enums"]
    application --> shared["Helix.Shared"]
```

A request goes through a thin controller to a MediatR command or query. FluentValidation, audit and logging behaviors run in the pipeline, and one middleware maps errors to a shared `{ success, message, errors }` envelope.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19, TypeScript 6, Vite 8, React Router 7, TanStack Query 5, Tailwind CSS 3.4, Lucide icons, four colour themes, English and Vietnamese UI |
| Backend | ASP.NET Core Web API on .NET 10, MediatR 14, FluentValidation, Serilog, SignalR |
| Data | PostgreSQL (Supabase) with EF Core 10 and Npgsql, code-first migrations |
| Auth | JWT access tokens, rotating refresh tokens in HttpOnly cookies, BCrypt, Google sign-in |
| Files | Cloudflare R2 through the S3-compatible AWS SDK |
| AI | Google Gemini (function calling and JSON response schemas); wav2vec2 pronunciation service (Python, FastAPI) |
| Testing | xUnit, Moq, MockQueryable; Playwright-based browser audits; acceptance tools against a disposable PostgreSQL |
| Delivery | GitHub Actions, Azure App Service, Azure Container Registry for the pronunciation service |

## Repository structure

```text
helix/
├── backend/
│   ├── Helix.slnx
│   ├── src/
│   │   ├── Helix.API/              # controllers, hubs, middleware, Program.cs
│   │   ├── Helix.Application/      # features (CQRS handlers), contracts, behaviors
│   │   ├── Helix.Domain/           # entities and enums
│   │   ├── Helix.Infrastructure/   # EF Core, migrations, Gemini, R2, email, workers
│   │   └── Helix.Shared/
│   ├── tests/Helix.UnitTests/      # xUnit + Moq
│   └── tools/                      # acceptance tools, import utilities, simulations
├── frontend/
│   ├── src/                        # app, features by role and by domain, shared UI
│   └── scripts/                    # quality audits and browser tests
├── services/pronunciation-service/ # FastAPI + wav2vec2 pronunciation scoring
├── scripts/                        # Azure packaging and deployment helpers
├── docs/                           # architecture, development plans, deployment
└── .github/workflows/              # CI and deployment
```

## Getting started

### Prerequisites

- .NET 10 SDK
- Node.js 20.19+ or 22.12+, npm 9+
- PostgreSQL (production runs PostgreSQL 17 on Supabase; use a local database for development, never the production one)
- A Cloudflare R2 bucket (required at startup)
- Optional: a Google Gemini API key for AI features, a Google OAuth client for Google sign-in, Python 3.11 for the pronunciation service

### 1. Clone

```bash
git clone https://github.com/KhanhHoa212/helix.git
cd helix
```

### 2. Backend API

```bash
cd backend
cp .env.example .env        # fill in your own values; .env is only read in Development
dotnet tool install --global dotnet-ef
# Migrations never read .env: pass your local database explicitly
dotnet ef database update --project src/Helix.Infrastructure --startup-project src/Helix.API \
  --connection "Host=localhost;Database=helix;Username=postgres;Password=<your-password>"
dotnet run --project src/Helix.API
```

The API listens on `http://localhost:5250`. The main settings in `backend/.env`:

| Setting | Purpose |
| --- | --- |
| `ConnectionStrings__DefaultConnection` | PostgreSQL connection |
| `Jwt__Secret`, `Jwt__Issuer`, `Jwt__Audience` | Access token signing |
| `R2__AccessKeyId`, `R2__SecretAccessKey`, `R2__Endpoint`, `R2__BucketName` | File storage |
| `Gemini__ApiKey`, `Gemini__Model` | AI features (server-side only) |
| `Google__ClientId`, `Google__ClientSecret` | Google sign-in |
| `Smtp__Host`, `Smtp__Port`, `Smtp__Username`, `Smtp__Password` | Email (optional) |
| `PronunciationService__BaseUrl` | Pronunciation service URL (optional) |

See `backend/.env.example` for every setting.

### 3. Frontend

```bash
cd frontend
cp .env.example .env.local  # VITE_API_URL=http://localhost:5250, VITE_GOOGLE_CLIENT_ID=...
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to the API. More detail is in [frontend/README.md](frontend/README.md).

### 4. Pronunciation service (optional)

```bash
cd services/pronunciation-service
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python run.py                                       # http://localhost:5051
```

Then set `PronunciationService__BaseUrl=http://127.0.0.1:5051` in `backend/.env`.

> [!WARNING]
> Never commit `.env` files or real credentials. API startup also starts background workers (email, imports, attendance finalization, file cleanup), so a local API pointed at a shared database processes the same queues.

## Testing and quality

```bash
# Backend: unit tests with mocks, no real database
dotnet test backend/Helix.slnx

# Frontend
cd frontend
npm run typecheck
npm run lint
npm run build
npm run test:quality     # design and copy rules
npm run test:routes      # every route renders
npm run test:i18n        # English and Vietnamese keys
```

Feature-level browser audits run with Playwright, for example `npm run test:learning-hub`, `npm run test:proficiency` or `npm run test:self-study`. Acceptance tools under `backend/tools/` exercise the real SQL against a disposable PostgreSQL cluster (see `backend/tools/Helix.CatalogAcceptance/README.md`).

## Deployment

Every merge to `main` runs [`main_helix.yml`](.github/workflows/main_helix.yml):

1. **Build**: frontend and backend checks, unit tests, and a Linux release package.
2. **Smoke test**: the published app runs once with isolated data.
3. **Deploy**: the checked ZIP goes to Azure App Service.
4. **Health checks**: `/health/live` and `/health/ready` must answer healthy.

The pronunciation service has its own workflow and container image. Guides: [Azure App Service](docs/deployment/azure-app-service.md) and [pronunciation service](docs/deployment/pronunciation-service-azure.md).

## Documentation

| Topic | Document |
| --- | --- |
| Current implementation | [docs/architecture/current-state.md](docs/architecture/current-state.md) |
| Frontend architecture | [docs/development/frontend/frontend.md](docs/development/frontend/frontend.md) |
| Rules for contributors and coding agents | [AGENTS.md](AGENTS.md) |
| All documents | [docs/README.md](docs/README.md) |

## Project status

HELIX is feature-complete for its capstone scope and runs in production at [helix.id.vn](https://www.helix.id.vn/).

Possible future work:

- At-risk student detection and class health analytics
- Program-wide reporting beyond the Hope School views
- CSV student import

## Team

| Name | Role |
| --- | --- |
| Dương Khánh Hòa | Team Leader |
| Nguyễn Phúc Hào | Team Member |
| Nguyễn Hữu Sơn | Team Member |
| Trần Bá Đại | Team Member |
| Lê Tất Kiên | Team Member |

**Course:** Capstone Project (CP_SEP490), FPT University Da Nang, term FA26.

## License

Developed for academic purposes as part of the Capstone Project program at FPT University Da Nang.
