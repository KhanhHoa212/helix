<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/helix-logo-dark.svg">
  <img src="docs/assets/readme/helix-logo.svg" alt="HELIX — Hope English Learning" width="300">
</picture>

### Hope English Learning & Intelligent eXperience

An English learning platform with an AI study companion, built for Hope School and FPT University Da Nang.

[![Live](https://img.shields.io/badge/live-helix.id.vn-0d79c7)](https://www.helix.id.vn/)
![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)
![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-8E75B2?logo=googlegemini&logoColor=white)
![Azure](https://img.shields.io/badge/hosted%20on-Azure-0078D4)

**[Open the app](https://www.helix.id.vn/)** · [Features](#features) · [Screenshots](#screenshots) · [How it works](#how-it-works) · [Run it locally](#run-it-locally) · [Team](#team)

</div>

> [!IMPORTANT]
> **HELIX is live at [helix.id.vn](https://www.helix.id.vn/) and ready for the school.** It is built to run Hope School's English program with FPT University Da Nang in the next phase, used every day by real students, mentors and staff.

<p align="center">
  <img src="docs/assets/readme/student-overview.png" alt="A student's overview: today's study route, the next lesson, the study streak, the English level, homework and classes" width="100%">
</p>

## Overview

HELIX puts a whole English program in one place. Staff plan programs, classes and timetables. Mentors teach, take attendance, set homework and grade it. Hope School follows its students' progress.

For students, HELIX is a **personal study companion**:

- A short **placement test** finds their English level in each skill, from beginner (PreA1) to advanced (C2).
- Every day they get a **5 to 15 minute plan** that mixes practice exercises, conversations with an AI partner and listening videos.
- Every answer and every mistake updates **one learning profile**, so the daily plan, the Learning Hub and the profile page always agree on what to practise next.

| 5 user roles | 18 AI features | English & Vietnamese | 4 colour themes | 6,500+ automated tests |
| :-: | :-: | :-: | :-: | :-: |

## Features

<details open>
<summary><b>Students</b>: a personal place to learn</summary>

- **Overview**: today's study route, the next lesson, homework and the study streak at a glance.
- **Learning Hub**: today's plan in a few steps, "Fix your mistakes" by topic, and practice for each skill.
- **Practice exercises**: Grammar, Vocabulary and Reading sets at the right level, which goes up as the student improves.
- **Placement test**: an adaptive test that sets a level for each skill, with a wait before a retake.
- **Proficiency profile**: the level of each skill, what it is based on, and an AI review of what to fix to reach the next level.
- **AI speaking**: talk with an AI partner in everyday situations or freely, then get a report with corrections, a pronunciation score and "Fix it" drills.
- **Listening**: short YouTube lessons with AI quizzes and dictation.
- **Vocabulary and games**: Word Quest lessons, a personal word notebook and word games.
- **Dolphin pond**: a dolphin that grows with every study day, with coins, outfits and a leaderboard.
- **Classroom**: classes, lessons, online homework, grades with feedback, attendance and timetable.

</details>

<details>
<summary><b>Mentors</b>: everything for teaching a class</summary>

- Their classes, lessons and timetable, with attendance during the lesson and its history.
- Teaching materials, and homework with online exercises made from Word or PDF files.
- A library of exercises, and grading with AI feedback suggestions (the mentor always decides the grade).

</details>

<details>
<summary><b>Coordinators</b>: running the program</summary>

- Programs, courses, classes, lessons, the school timetable, mentors and enrolment.
- Reviewing the student lists that Hope School sends.
- Placement tests and their results, and a question bank where AI helps write and check questions.
- An **academic assistant** to chat with: it drafts programs, courses and classes, checks timetables and mentor clashes, and answers questions about classes and schedules. Nothing is created until the coordinator confirms.

</details>

<details>
<summary><b>Admins</b>: looking after the system</summary>

- User accounts (create, import, change role or status) and all academic records.
- The activity log, with older entries archived every month, and system health.
- Reports on how each AI feature is used and how well it works, without storing what anyone wrote.
- A planned maintenance window, announced to everyone in advance.

</details>

<details>
<summary><b>Hope School representatives</b>: following their students</summary>

- Sending student lists and seeing every earlier list.
- A dashboard with today's lessons and absence alerts.
- A read-only view of each class, and each student's attendance and grades, with Excel export.

</details>

### AI that helps, people who decide

Every AI feature uses **Google Gemini** and runs on the server, never in the browser.

| Where | What the AI does | What keeps it safe |
| --- | --- | --- |
| Academic assistant | Drafts programs, courses and classes; looks up classes and mentor schedules | Nothing is created until the coordinator confirms |
| Exercises | Turns Word and PDF files into online exercises and explains answers | The mentor checks them before students see them |
| Question bank | Writes, completes and checks questions | A person approves every question |
| Grading | Suggests written feedback | Never sets the grade |
| Placement and profile | Explains test results and writes the proficiency review | Uses only the student's real results; never shows raw scores |
| AI speaking | Holds the conversation, speaks, and writes the call report | Mistakes are saved by topic for later practice |
| Practice | Writes mistake-review sets, listening quizzes and dictation | Practice never changes a measured level |
| Usage reports | Counts each AI request | Stores no questions or answers |

## Screenshots

| Learning Hub | Proficiency profile |
| :-: | :-: |
| <img src="docs/assets/readme/learning-hub.png" alt="Learning Hub with today's plan, AI speaking, listening and Fix your mistakes" width="100%"> | <img src="docs/assets/readme/proficiency-profile.png" alt="Proficiency profile with the AI review and next steps" width="100%"> |
| Today's plan, AI speaking, a listening video and the topics to fix | The level of each skill and an AI review with next steps |
| **Mentor class workspace** | **Academic assistant** |
| <img src="docs/assets/readme/mentor-class.png" alt="A mentor's class workspace with lessons and attendance" width="100%"> | <img src="docs/assets/readme/academic-assistant.png" alt="The coordinator's academic assistant" width="100%"> |
| Lessons, attendance, homework and results for one class | Ask in plain language to create classes or look up schedules |

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/architecture-dark.svg">
  <img src="docs/assets/readme/architecture.svg" alt="Users reach the HELIX web app and API on Azure, which use a PostgreSQL database, Cloudflare R2 file storage, Google Gemini, a pronunciation service, email and Google sign-in" width="100%">
</picture>

The backend is split into layers, each with one job:

| Layer | What it holds |
| --- | --- |
| `Helix.API` | The web endpoints, live notifications and the app's start-up |
| `Helix.Application` | The rules of every feature: one handler per action, with input checks |
| `Helix.Domain` | The core records: users, classes, lessons, homework, results |
| `Helix.Infrastructure` | Connections to the outside: database, file storage, AI, email, background jobs |
| `Helix.Shared` | Small helpers used by every layer |

### Tech stack

| Area | Technology |
| --- | --- |
| Web app | React 19, TypeScript, Vite, React Router, TanStack Query, Tailwind CSS |
| API | ASP.NET Core on .NET 10, MediatR, FluentValidation, SignalR, Serilog |
| Data | PostgreSQL (Supabase), Entity Framework Core 10 |
| Sign-in | JWT with refresh cookies, BCrypt passwords, Google sign-in |
| Files | Cloudflare R2 |
| AI | Google Gemini; pronunciation scoring with wav2vec2 (Python, FastAPI) |
| Tests | xUnit and Moq for the API; Playwright browser checks for the web app |
| Hosting | Azure App Service, deployed by GitHub Actions |

### Repository structure

```text
helix/
├── backend/
│   ├── src/                        # Helix.API, Application, Domain, Infrastructure, Shared
│   ├── tests/Helix.UnitTests/      # unit tests (xUnit + Moq)
│   └── tools/                      # end-to-end checks against a test database, import tools
├── frontend/
│   ├── src/                        # pages by role, shared components, translations
│   └── scripts/                    # quality checks and browser tests
├── services/pronunciation-service/ # pronunciation scoring (Python)
├── scripts/                        # packaging for Azure
├── docs/                           # architecture, feature notes, deployment guides
└── .github/workflows/              # build, test and deploy
```

## Run it locally

You need the **.NET 10 SDK**, **Node.js 20.19+ or 22.12+**, a **PostgreSQL** database of your own and a **Cloudflare R2** bucket. A Google Gemini key (AI features), a Google OAuth client (Google sign-in) and Python 3.11 (pronunciation) are optional.

> [!WARNING]
> Use your own database. The API starts background jobs (emails, imports, attendance) as soon as it runs, so pointing it at a shared or production database would process real data.

**1. Get the code**

```bash
git clone https://github.com/KhanhHoa212/helix.git
cd helix
```

**2. Start the API** (listens on `http://localhost:5250`)

```bash
cd backend
cp .env.example .env        # fill in your own values
dotnet tool install --global dotnet-ef
dotnet ef database update --project src/Helix.Infrastructure --startup-project src/Helix.API \
  --connection "Host=localhost;Database=helix;Username=postgres;Password=<your-password>"
dotnet run --project src/Helix.API
```

| Setting in `backend/.env` | What it is for |
| --- | --- |
| `ConnectionStrings__DefaultConnection` | Your PostgreSQL database |
| `Jwt__Secret`, `Jwt__Issuer`, `Jwt__Audience` | Signing sign-in tokens |
| `R2__AccessKeyId`, `R2__SecretAccessKey`, `R2__Endpoint`, `R2__BucketName` | File storage |
| `Gemini__ApiKey`, `Gemini__Model` | AI features |
| `Google__ClientId`, `Google__ClientSecret` | Google sign-in |
| `Smtp__Host`, `Smtp__Port`, `Smtp__Username`, `Smtp__Password` | Email (optional) |
| `PronunciationService__BaseUrl` | Pronunciation service (optional) |

`backend/.env.example` lists every setting. Never commit a `.env` file.

**3. Start the web app** (opens on `http://localhost:5173`)

```bash
cd frontend
cp .env.example .env.local  # VITE_API_URL=http://localhost:5250, VITE_GOOGLE_CLIENT_ID=...
npm ci
npm run dev
```

**4. Optional: start the pronunciation service** (on `http://localhost:5051`)

```bash
cd services/pronunciation-service
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python run.py
```

Then add `PronunciationService__BaseUrl=http://127.0.0.1:5051` to `backend/.env`.

## Testing

```bash
dotnet test backend/Helix.slnx   # API unit tests, no real database needed

cd frontend
npm run typecheck && npm run lint && npm run build
npm run test:quality             # design and wording rules
npm run test:routes              # every page opens
npm run test:i18n                # English and Vietnamese texts
```

Browser checks cover the main screens, for example `npm run test:learning-hub`, `npm run test:proficiency` and `npm run test:self-study`.

## Deployment

Every merge to `main` runs [`main_helix.yml`](.github/workflows/main_helix.yml):

1. **Build and test** the web app and the API, then package them.
2. **Trial run**: start the package once on test data.
3. **Deploy** it to Azure App Service.
4. **Health check**: the live app must answer that it is up and reaches its database.

The pronunciation service has its own workflow. Guides: [Azure App Service](docs/deployment/azure-app-service.md) and [pronunciation service](docs/deployment/pronunciation-service-azure.md).

## Documentation

- [Current implementation](docs/architecture/current-state.md)
- [Web app architecture](docs/development/frontend/frontend.md)
- [Rules for contributors](AGENTS.md)
- [All documents](docs/README.md)

## Project status

**In production.** All features planned for the capstone are done, and HELIX runs at [helix.id.vn](https://www.helix.id.vn/) to serve Hope School's English program in its next phase.

Ideas for later:

- Early warnings for students at risk of falling behind
- Class health reports and program-wide reporting
- Importing student lists from CSV files

## Team

| Name | Role |
| --- | --- |
| Dương Khánh Hòa | Team Leader |
| Nguyễn Phúc Hào | Team Member |
| Nguyễn Hữu Sơn | Team Member |
| Trần Bá Đại | Team Member |
| Lê Tất Kiên | Team Member |

Capstone Project (CP_SEP490), FPT University Da Nang, term FA26.

## License

Developed for academic purposes as part of the Capstone Project program at FPT University Da Nang.



?????