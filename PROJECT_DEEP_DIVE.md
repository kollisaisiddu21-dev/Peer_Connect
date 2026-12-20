# Peer Connect (Peer Portal) — Complete Technical Deep Dive

> **Tagline:** *Learn Together. Share Knowledge. Grow Together.*  
> **Live Frontend:** [https://peerconnect-pi.vercel.app/](https://peerconnect-pi.vercel.app/)  
> **Live Backend API:** `https://peer-connect-api.vercel.app` (API Prefix: `/api/v1`)  
> **Active Branch:** `backend-development` / `main`

This document is the complete A-to-Z technical reference for **Peer Connect** (branded as **Peer Portal** in the user interface). Every explanation, endpoint, table, algorithm, and diagram below is verified directly against the repository source code.

---

## 1. Project Introduction

### Project Name
**Peer Connect** (UI branding: **Peer Portal**)

### Problem Statement
College students face two recurring academic bottlenecks:
1. **Fragmented Study Materials:** Lecture notes, previous-year question papers, lab manuals, and assignments are scattered across informal WhatsApp/Telegram groups and personal drives with no indexing by department, semester, subject, or category, and no moderation or download tracking.
2. **Limited Peer Discovery:** Students struggle to find classmates or seniors with complementary programming languages, technical skills, and shared academic goals for mini-projects, hackathons, and collaborative study.

### Why This Project Was Developed
To replace ad-hoc file sharing and guesswork peer outreach with a unified, authenticated, role-governed campus platform built using a clean, beginner-understandable full-stack architecture.

### Main Objectives
1. Centralize academic resources with search, multi-filter discovery (department, semester, subject, category, upload date, sort), inline PDF preview, tracked downloads, and personal bookmarks.
2. Provide secure cloud file storage (up to 10 MB per file for PDF, DOC, DOCX, PPT, PPTX) using private object storage and time-limited signed URLs.
3. Enable structured student profiles (USN, branch, semester, programming languages, technical skills, interests, learning goals, and portfolio projects).
4. Compute transparent skill- and interest-based peer match scores and manage mutual peer connection requests with in-app notifications.
5. Enforce server-side authentication, ownership rules, rate limiting, and role-based moderation for Administrators and a designated Super Admin.

### Target Users & Scope
- **Target Users:** College engineering students, department peers, and faculty/student administrators.
- **Real-World Applications:** Campus study repositories, hackathon team formation, project-partner matching, and moderated departmental knowledge bases.
- **Scope:** Multi-page web application covering public discovery (Guest mode), Student workspace (Dashboard, Resource Library, Cloud Upload, My Uploads, Bookmarks, Peer Connect, Profile), and Admin/Super Admin Console.

---

## 2. Complete Technology Stack

| Technology | What It Is | Why Selected | Where Used | Responsibility |
| --- | --- | --- | --- | --- |
| **HTML5** | Semantic markup language | Lightweight, zero build step, fast static hosting | `Frontend/*.html` (12 pages) | Page structure, forms, modals, semantic landmarks |
| **CSS3** | Styling & responsive layout | Full control over theme, sticky panels, grid/flexbox, mobile drawer | `Frontend/css/*.css` (8 files) | Visual identity, responsive breakpoints (`1120px`, `960px`, `768px`, `520px`), compact sidebar |
| **Vanilla JavaScript (ES6+)** | Browser scripting without a heavy SPA framework | Simple to debug, directly manipulates DOM and `fetch()` | `Frontend/js/*.js` (11 files) | API calls (`credentials: 'include'`), form validation, DOM rendering, bfcache `pageshow` guards |
| **Node.js** | JavaScript server runtime | Non-blocking I/O, unified JS/TS ecosystem | `Backend/` | Runs Express API server (`server.ts`) and Vercel serverless handler (`api/index.ts`) |
| **TypeScript (`^7.0.2`)** | Statically typed superset of JavaScript | Catches type/contract bugs at compile time (`tsc --noEmit`) | `Backend/src/**/*.ts`, `Backend/api/index.ts` | Type-safe Express handlers, MySQL row interfaces, build output to `Backend/dist/` |
| **Express.js (`^5.3.0`)** | Minimal Node.js web framework | Clear middleware pipeline and modular `Router()` structure | `Backend/src/app.ts`, `Backend/src/routes/*.ts` | REST API routing under `/api/v1/*`, JSON/cookie parsing, error handling |
| **TiDB Cloud (`mysql2 ^3.26.6`)** | Distributed MySQL-compatible cloud database | MySQL wire compatibility with TLS (`DB_SSL=true`) and free serverless tier | `Database/schema.sql`, `Backend/src/config/db.ts` | Stores all 14 relational tables using parameterized `mysql2/promise` queries |
| **Supabase Storage (`@supabase/supabase-js ^2.120.0`)** | Managed private object storage | Offloads binary files from Vercel's ephemeral disk and 4.5 MB body limit | `Backend/src/services/supabaseStorage.ts`, `resource.routes.ts` | Stores uploaded PDF/DOC/DOCX/PPT/PPTX files in private bucket `peer-connect-resources` |
| **Vercel** | Serverless & static cloud platform | Git-integrated deployments and same-origin `/api/*` rewrites | `Frontend/vercel.json`, `Backend/vercel.json`, `Backend/api/index.ts` | Hosts static frontend and serverless Express backend separately |
| **Git & GitHub** | Version control & remote hosting | Branch isolation (`backend-development` vs `main`), history tracking | `.gitignore`, `Backend/.gitignore` | Source management and CI/CD trigger for Vercel |
| **npm** | Node package manager | Dependency management and lifecycle scripts | `Backend/package.json`, `Backend/package-lock.json` | Installs packages and runs `dev`, `build`, `start`, `typecheck`, `db:*` scripts |

### Key Backend Dependencies (`Backend/package.json`)
- `express` (`^5.3.0`) — HTTP routing and middleware framework.
- `mysql2` (`^3.26.6`) — MySQL/TiDB promise-based connection pool and parameterized queries.
- `@supabase/supabase-js` (`^2.120.0`) — Server-side signed upload/read URL generation, object metadata verification, and deletion.
- `bcrypt` (`^6.0.0`) — Salted password hashing (`10` rounds) and verification.
- `jsonwebtoken` (`^9.0.3`) — Signing and verifying `pp_token` JWT session payloads.
- `cookie-parser` (`^1.4.7`) — Parses `pp_token` HTTP-only cookies into `req.cookies`.
- `cors` (`^2.8.6`) — Origin allowlist enforcement (`CLIENT_ORIGIN`) with `credentials: true`.
- `helmet` (`^9.0.0`) — Sets HTTP security headers (`crossOriginResourcePolicy: 'cross-origin'`).
- `express-rate-limit` (`^8.7.6`) — Brute-force protection on login and registration endpoints.
- `multer` (`^2.5.0`) — Multipart upload middleware retained for local development fallback (`POST /api/v1/resources`).
- `dotenv` (`^18.0.10`) — Loads environment variables from `Backend/.env` in local development.
- Dev dependencies: `typescript`, `tsx`, and `@types/*` packages for Node, Express, bcrypt, cookie-parser, cors, jsonwebtoken, and multer.

---

## 3. External Websites and Platforms Used

| Platform | Official URL | Category | Why & How Peer Connect Uses It | Impact If Unavailable |
| --- | --- | --- | --- | --- |
| **GitHub** | [https://github.com](https://github.com) | Source-code management | Hosts `Peer_Connect` (`main` and `backend-development` branches) and triggers Vercel deployments. | Code cannot be pushed/pulled or auto-deployed to Vercel (existing live deployments keep running). |
| **Vercel** | [https://vercel.com](https://vercel.com) | Hosting & serverless compute | Hosts the static Frontend (`https://peerconnect-pi.vercel.app/`) and serverless Express Backend (`https://peer-connect-api.vercel.app`), plus `/api/*` same-origin proxy rewrites. | Web app or API endpoints become unreachable (`5xx`/DNS errors). |
| **TiDB Cloud** | [https://tidbcloud.com](https://tidbcloud.com) | Relational database (MySQL-compatible) | Stores all 14 tables (`users`, `resources`, `connections`, etc.) over TLS (`DB_SSL=true`, port `4000`). | `/api/v1/health/db` returns `503`; login, profiles, search, bookmarks, and admin actions fail. |
| **Supabase** | [https://supabase.com](https://supabase.com) | Private object file storage | Stores uploaded resource binaries in private bucket `peer-connect-resources` via signed URLs. | Resource uploads, previews, downloads, and deletions fail, while auth/profiles/peers still function. |
| **Google Fonts & Font Awesome CDN** | [https://fonts.google.com](https://fonts.google.com) / [https://cdnjs.com](https://cdnjs.com) | Frontend typography & icons | Loads `Inter`, `Plus Jakarta Sans`, `JetBrains Mono`, and UI icons via `<link>` tags. | App remains functional with system fallback fonts and missing icon glyphs. |

---

## 4. Complete System Architecture

Peer Connect uses a **Same-Origin API Proxy** architecture in production so authentication cookies remain first-party (`HttpOnly; SameSite=Lax; Secure`), while **binary file transfers bypass Vercel** by communicating directly with Supabase Storage via short-lived signed URLs.

### 4.1 Overall System Architecture

```mermaid
flowchart LR
  User["Student / Admin Browser"] -->|"HTTPS GET/POST /api/v1/*"| FrontendVercel["Vercel Frontend (peerconnect-pi.vercel.app)"]
  FrontendVercel -->|"Vercel Rewrite /api/* -> /api/*"| BackendVercel["Vercel Serverless Express (peer-connect-api.vercel.app)"]
  BackendVercel -->|"mysql2 TLS Pool (DB_SSL=true)"| TiDB["TiDB Cloud (peer_portal)"]
  BackendVercel -->|"Signed URLs / Metadata / Delete"| Supabase["Supabase Storage (Private Bucket)"]
  User -->|"Direct PUT (Upload <= 10 MB) & GET (Signed Preview/Download)"| Supabase
```

### 4.2 Frontend–Backend–Database Communication

```mermaid
flowchart TD
  Page["Frontend HTML + Page JS (e.g., resources.js)"] -->|"Calls helper"| StorageJS["Frontend/js/storage.js (apiRequest, credentials: include)"]
  StorageJS -->|"Prod: /api/v1/* | Local: localhost:5000/api/v1/*"| AppTS["Backend/src/app.ts (Helmet, CORS, Origin Check)"]
  AppTS -->|"Routes /api/v1/*"| Router["Express Route Module (auth, profile, resource, etc.)"]
  Router -->|"requireAuth / requireRole / requireSuperAdmin"| AuthMW["Backend/src/middleware/auth.middleware.ts"]
  AuthMW -->|"Verify JWT + check users.is_active"| TiDB["TiDB Cloud"]
  Router -->|"Parameterized SQL (?)"| TiDB
```

### 4.3 Authentication Workflow

```mermaid
sequenceDiagram
  actor U as User Browser
  participant FE as Frontend (auth.js / main.js)
  participant BE as Backend (/api/v1/auth)
  participant DB as TiDB (users, student_profiles)

  U->>FE: Submit Login (Email or USN + Password)
  FE->>BE: POST /api/v1/auth/login (credentials: include)
  BE->>BE: loginRateLimiter (10 failed/15m) + Origin check (prod)
  BE->>DB: SELECT user + student_profiles WHERE email=? OR usn=?
  DB-->>BE: User row (password_hash, role, is_active)
  BE->>BE: bcrypt.compare(password, password_hash)
  BE->>BE: signAuthToken({ userId, role })
  BE-->>FE: 200 OK + Set-Cookie: pp_token (HttpOnly, SameSite=Lax, Secure in prod)
  FE->>BE: Protected page load / pageshow -> GET /api/v1/auth/me
  BE->>DB: Verify JWT + SELECT is_active FROM users WHERE id=?
  DB-->>BE: Active user row
  BE-->>FE: 200 OK { ok: true, user }
```

### 4.4 Resource Upload, Preview & Download Workflow (Supabase Storage)

```mermaid
sequenceDiagram
  actor S as Authenticated Student
  participant FE as Frontend (upload.js / storage.js)
  participant BE as Backend (resource.routes.ts)
  participant Supa as Supabase Storage (Private Bucket)
  participant DB as TiDB (resources)

  Note over S,DB: 1. Signed Upload Flow (Bypasses Vercel 4.5 MB Body Limit)
  S->>FE: Select file (<= 10 MB) & fill metadata
  FE->>BE: POST /api/v1/resources/upload-url (JSON metadata only)
  BE->>BE: Validate auth, extension, MIME, size <= 10 MB, category
  BE->>Supa: createSignedUploadUrl("resources/<userId>/res_<id>.<ext>")
  Supa-->>BE: { signedUrl, token, path }
  BE-->>FE: 200 OK { upload: { signedUrl, objectPath } }
  FE->>Supa: PUT signedUrl (Direct binary upload)
  Supa-->>FE: 200 OK
  FE->>BE: POST /api/v1/resources/confirm (objectPath + metadata)
  BE->>Supa: getObjectMetadata(objectPath) -> verify exists, size <= 10 MB, MIME
  BE->>DB: INSERT INTO resources (...) + activities
  BE-->>FE: 201 Created { resource }

  Note over S,DB: 2. Signed Preview / Download Flow
  S->>FE: Click Preview or Download
  FE->>BE: GET /api/v1/resources/:id/preview (or /download)
  BE->>DB: Check checkResourceAccess() & PDF-only (for preview)
  BE->>Supa: createSignedReadUrl(file_path, 60s)
  BE->>DB: (Download only) UPDATE resources SET downloads = downloads + 1
  BE-->>FE: 200 OK { mode: "signed-url", url, fileName }
  FE->>Supa: GET url (CORS) -> Blob -> Preview iframe or File Download
```

---

## 5. Complete Project Folder Structure

```text
Peer_Connect/
├── .gitignore                              # Root ignore rules (.env, node_modules, dist, uploads, logs)
├── README.md                               # Project overview, live links, setup, API summary
├── PROJECT_DEEP_DIVE.md                    # Complete technical reference (this document)
├── Database/
│   └── schema.sql                          # Normalized 14-table MySQL/TiDB DDL schema
├── Backend/
│   ├── .env.example                        # Template of required environment variables (no secrets)
│   ├── .gitignore                          # Backend-specific ignore rules
│   ├── package.json                        # Dependencies and npm scripts (dev, build, start, db:init...)
│   ├── package-lock.json                   # Exact locked dependency tree
│   ├── tsconfig.json                       # TypeScript compiler config (src/**/* -> dist/, NodeNext)
│   ├── vercel.json                         # Rewrites /(.*) -> /api for Vercel Node serverless runtime
│   ├── api/
│   │   └── index.ts                        # Vercel serverless entrypoint importing Express app
│   └── src/
│       ├── app.ts                          # Express app: Helmet, CORS, trust proxy, Origin check, routes, error handler
│       ├── server.ts                       # Local HTTP server bootstrap (app.listen on PORT)
│       ├── config/
│       │   └── db.ts                       # mysql2/promise connection pool (connectionLimit: 5, DB_SSL)
│       ├── database/
│       │   ├── initSchema.ts               # Reads Database/schema.sql and creates tables safely
│       │   ├── initCategories.ts           # Idempotently seeds 6 default resource categories
│       │   ├── initAdmin.ts                # Creates/updates protected Super Admin from env vars
│       │   ├── migrateReports.ts           # Idempotently migrates reports table & pending_dedup_key
│       │   └── migrateSuperAdmin.ts        # Adds is_super_admin column & marks owner admin
│       ├── middleware/
│       │   ├── auth.middleware.ts          # requireAuth, optionalAuth, requireRole, requireSuperAdmin
│       │   ├── rateLimit.middleware.ts     # loginRateLimiter and registerRateLimiter
│       │   └── upload.middleware.ts        # Allowed extensions/MIME constants & local Multer diskStorage
│       ├── routes/
│       │   ├── admin.routes.ts             # Admin dashboard, student block/unblock, moderation, categories, reports, Super Admin
│       │   ├── auth.routes.ts              # /register (+ avatar upload URL), /login, /logout, /me
│       │   ├── bookmark.routes.ts          # GET/POST/DELETE bookmarks with visibility enforcement
│       │   ├── category.routes.ts          # Public active categories endpoint
│       │   ├── connection.routes.ts        # Accepted connections, incoming requests, send/accept/reject/remove
│       │   ├── health.routes.ts            # /health and /health/db (SELECT 1)
│       │   ├── notification.routes.ts      # List user notifications & mark as read
│       │   ├── peer.routes.ts              # Student discovery filters & weighted match suggestions
│       │   ├── profile.routes.ts           # Own/public profile, avatar upload/view/delete, skills, interests, projects CRUD
│       │   ├── report.routes.ts            # Student-submitted resource & student reporting endpoints
│       │   ├── resource.routes.ts          # Signed upload-url/confirm, local upload, search, preview, download, edit, delete
│       │   └── stats.routes.ts             # Public aggregate platform statistics
│       ├── services/
│       │   └── supabaseStorage.ts          # Server-only Supabase client (signed URLs, info, remove)
│       └── utils/
│           ├── avatarHelper.ts             # Avatar validation (5 MB, PNG/JPG/WEBP), signed URLs & path regex
│           ├── jwt.ts                      # signAuthToken, verifyAuthToken, and avatar upload tokens
│           └── peerHelper.ts               # Batch profile hydration & calculatePeerMatch()
├── Frontend/
│   ├── vercel.json                         # Same-origin proxy rewrite /api/(.*) -> backend/api/$1
│   ├── index.html                          # Landing page with live stats, categories, workflow
│   ├── about.html                          # Project problem statement, objectives, architecture
│   ├── login.html                          # Student login form (Email/USN) + forgot-password modal
│   ├── signup.html                         # Student registration with USN validation, optional avatar & skill chips
│   ├── dashboard.html                      # Authenticated student workspace overview
│   ├── resources.html                      # Academic Resource Library (search, filters, preview, bookmark, report)
│   ├── upload-resource.html                # Resource upload form & dropzone
│   ├── my-uploads.html                     # Manage own uploaded resources (view, edit, delete)
│   ├── bookmarks.html                      # Saved bookmarked resources
│   ├── peer-connect.html                   # Peer discovery, match suggestions, requests, connections, report student
│   ├── profile.html                        # Student profile view/edit, avatar upload/remove, skills, interests, projects
│   ├── admin.html                          # Admin login gate & Admin/Super Admin console
│   ├── assets/icons/logo.svg               # SVG brand logo used as favicon
│   ├── css/
│   │   ├── style.css                       # Global CSS variables, typography, buttons, navbar, modals, .form-grid-2
│   │   ├── auth.css                        # Split auth layout with sticky desktop brand panel
│   │   ├── dashboard.css                   # App shell, collapsible/scrollable sidebar, topbar, KPIs
│   │   ├── loader.css                      # Global #pp-page-loader overlay & spinner animations
│   │   ├── resources.css                   # Resource filter bar, cards, upload dropzone, preview iframe
│   │   ├── peers.css                       # Peer cards, match badges, skill tags, request items
│   │   ├── profile.css                     # Profile hero banner, info grid, project cards
│   │   ├── admin.css                       # Admin login gate, data tables, category grid
│   │   └── responsive.css                  # Tablet/mobile breakpoints (1120px, 960px, 768px, 520px)
│   └── js/
│       ├── storage.js                      # Central API client (apiRequest), Supabase upload/blob helpers, USN/match/format utils
│       ├── loader.js                       # Global page-transition & request-tracked loading overlay (PeerPortalLoader)
│       ├── main.js                         # Shared app shell, auth/bfcache guards, notifications, preview/download/report modals, landing stats
│       ├── auth.js                         # Login & signup form validation, USN normalization, avatar upload, chip selectors
│       ├── dashboard.js                    # Loads student KPIs, recent resources, suggestions, incoming requests, notifications
│       ├── resources.js                    # Category pills, debounced search, filters, sorting, bookmark & report actions
│       ├── upload.js                       # Drag-drop file validation & 3-step Supabase signed upload flow
│       ├── my-uploads.js                   # Lists own uploads, metadata edit modal, delete confirmation
│       ├── bookmarks.js                    # Lists & filters bookmarks, remove bookmark action
│       ├── peers.js                        # Peer filters, match sort, profile modal (with Report Student), connection actions
│       ├── profile.js                      # Own/public profile rendering, avatar upload/remove, edit modal, skill/interest/project CRUD
│       └── admin.js                        # Admin auth gate, dashboard KPIs, student/resource/category/report/Super Admin tabs
└── SeleniumTests/
    ├── test_form.py                        # Practice form Selenium verification script
    ├── test_peer_connect.py                # Core Peer Connect E2E Selenium suite
    ├── test_reporting.py                   # Reporting UI & admin moderation E2E Selenium suite
    ├── TW_SL_REPORT_GUIDE.md               # Testing & lab report evidence guide
    ├── UI_ss/                              # Captured UI screenshots (17 PNGs)
    └── Terminal_ss/
        └── terminal-evidence/              # Terminal verification screenshots & selenium-test-results.txt
```

---

## 6. Frontend Implementation

### Structure & How HTML, CSS, and JS Work Together
- Every page loads `css/style.css`, `css/loader.css`, and `css/responsive.css` (plus page-specific CSS such as `auth.css`, `dashboard.css`, `resources.css`, `peers.css`, `profile.css`, `admin.css`), Font Awesome 6, Google Fonts, and ordered scripts:
  1. `js/storage.js` (defines `window.PeerPortalStorage`)
  2. `js/loader.js` (defines `window.PeerPortalLoader` for `#pp-page-loader` overlay transitions and API request tracking)
  3. `js/main.js` (defines `window.PeerPortalUI`, shared shell, preview/report/confirm modals, and `initHomePage()`)
  4. The page controller (`auth.js`, `dashboard.js`, `resources.js`, `upload.js`, `my-uploads.js`, `bookmarks.js`, `peers.js`, `profile.js`, or `admin.js`).

### Navigation, Authentication State & Protected Pages
- **`PeerPortalUI.initAppShell()` in `Frontend/js/main.js`:**
  - Calls `S.fetchCurrentUser()` (`GET /api/v1/auth/me` with `credentials: 'include'`).
  - If `requireAuth: true` and `user` is `null` (or `studentOnly: true` and `user.role !== 'student'`), redirects immediately to `login.html?redirect=...`.
  - Attaches a `pageshow` listener (`event.persisted || navigationEntry.type === 'back_forward'`) to re-verify `/api/v1/auth/me` when navigating via browser Back/Forward cache, preventing stale protected pages from staying visible after logout.
  - Renders the sidebar (with live badge counts for incoming connection requests and bookmarks, desktop collapse/expand toggle persisted in `localStorage` under `pp_sidebar_collapsed`, and mobile drawer with `Escape` and overlay close) and topbar (quick search, notification bell/dropdown, profile dropdown).

### API Requests, Error Handling & Form Validation
- **`apiRequest(endpoint, options)` in `Frontend/js/storage.js`:**
  - Prepends `API_INTEGRATION_CONFIG.baseUrl` (`http://localhost:5000/api/v1` locally, `/api/v1` in production).
  - Always passes `credentials: 'include'` so HTTP-only `pp_token` cookies are included.
  - Serializes JSON bodies automatically (unless `FormData`), throws structured errors with `err.status` and backend `data.message`, and turns network/CORS failures into readable error messages.
- **UI Feedback:** `UI.showToast(message, type)` renders toast notifications; `UI.confirmAction(...)` renders promise-based confirmation dialogs; buttons disable and show spinners during async requests to prevent double submissions.

---

## 7. Backend Implementation

### Runtime, Express Setup & Middleware Pipeline (`Backend/src/app.ts`)
1. **Proxy Trust:** `app.set('trust proxy', process.env.VERCEL || process.env.NODE_ENV === 'production' ? 1 : false)` trusts only the immediate Vercel reverse proxy hop in production and ignores spoofed `X-Forwarded-For` headers locally.
2. **Security Headers:** `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })`.
3. **CORS:** Validates `Origin` against `allowedOrigins` (parsed from comma-separated `CLIENT_ORIGIN`, plus `localhost:5500` / `127.0.0.1:5500` in non-production) with `credentials: true`.
4. **Parsers:** `express.json()` and `cookieParser()`.
5. **Production Origin Validation (CSRF Defense):** For `POST`, `PUT`, `PATCH`, and `DELETE` when `NODE_ENV === 'production'` (skipping `OPTIONS`), `extractRequestOrigin()` parses `Origin` (or `Referer` fallback) via `new URL(...).origin` and rejects missing, malformed, or untrusted origins with HTTP `403`.
6. **Route Mounting:** Mounts 12 routers under `/api/v1/*` (including `/api/v1/reports`).
7. **Centralized Error Handler:** Maps `MulterError` (`LIMIT_FILE_SIZE` → `413`), `InvalidFileTypeError` (`400`), `'Not allowed by CORS'` (`403`), and unexpected errors (`500` without leaking stack traces or SQL details).

### Local Server vs. Vercel Serverless
- **Local (`Backend/src/server.ts`):** Loads `dotenv/config`, imports `app`, and calls `app.listen(PORT)`.
- **Vercel (`Backend/api/index.ts`):** Exports `app` directly; `Backend/vercel.json` rewrites `/(.*)` to `/api`.

---

## 8. Database Design and Implementation

Schema file: [Database/schema.sql](Database/schema.sql) — **14 normalized tables** (`InnoDB`, `utf8mb4_unicode_ci`) deployed on **TiDB Cloud** over TLS (`DB_SSL=true` → `ssl: { rejectUnauthorized: true }`, `connectionLimit: 5`, `enableKeepAlive: true` in `Backend/src/config/db.ts`).

### Entity–Relationship Diagram

```mermaid
erDiagram
  users ||--o| student_profiles : "has profile"
  users ||--o{ student_skills : "has"
  skills ||--o{ student_skills : "mapped to"
  users ||--o{ student_interests : "has"
  interests ||--o{ student_interests : "mapped to"
  users ||--o{ student_projects : "owns"
  users ||--o{ resources : "uploads"
  categories ||--o{ resources : "categorizes"
  users ||--o{ bookmarks : "saves"
  resources ||--o{ bookmarks : "bookmarked in"
  users ||--o{ connections : "sends/receives"
  users ||--o{ reports : "submits"
  resources ||--o{ reports : "reported in"
  users ||--o{ notifications : "receives"
  users ||--o{ activities : "logs"
```

### Table-by-Table Reference

1. **`users`**: `id` (PK), `full_name`, `email` (`UNIQUE uq_users_email`), `password_hash`, `role` (`ENUM('student','admin')`), `is_super_admin` (`BOOLEAN`), `is_active` (`BOOLEAN`), `created_at`, `updated_at`. Index: `idx_users_role`.
2. **`student_profiles`**: `user_id` (PK, FK → `users.id` CASCADE), `usn` (`VARCHAR(20)`, `UNIQUE uq_profiles_usn`), `college`, `department`, `semester`, `academic_year`, `learning_goals`, `about`, `avatar_path`, `updated_at`. Index: `idx_profiles_dept_sem`.
3. **`skills`**: `id` (PK), `name`, `category` (`ENUM('language','technical')`). Unique: `uq_skills_name_category`.
4. **`student_skills`**: Composite PK `(user_id, skill_id)`, FKs → `users.id`, `skills.id` (CASCADE).
5. **`interests`**: `id` (PK), `name` (`UNIQUE uq_interests_name`).
6. **`student_interests`**: Composite PK `(user_id, interest_id)`, FKs → `users.id`, `interests.id` (CASCADE).
7. **`student_projects`**: `id` (PK), `user_id` (FK → `users.id` CASCADE), `title`, `description`, `tech_stack`, `created_at`. Index: `idx_projects_user`.
8. **`categories`**: `id` (PK), `name` (`UNIQUE uq_categories_name`), `icon`, `description`, `is_active`, `created_at`.
9. **`resources`**: `id` (PK), `title`, `description`, `department`, `semester`, `subject`, `category_id` (FK → `categories.id` RESTRICT), `file_type`, `file_name`, `file_path` (stores Supabase key `resources/<uid>/...` or local `uploads/resources/...`), `file_size`, `keywords` (`JSON`), `visibility` (`ENUM('Public','Department Only','Private')`), `status` (`ENUM('Published','Removed')`), `downloads`, `uploaded_by` (FK → `users.id` CASCADE), `created_at`, `updated_at`. Indexes: `idx_resources_dept_sem`, `idx_resources_category`, `idx_resources_uploader`, `idx_resources_status_vis`, `FULLTEXT ftx_resources_search`.
10. **`bookmarks`**: Composite PK `(user_id, resource_id)`, `created_at`, FKs → `users.id`, `resources.id` (CASCADE).
11. **`connections`**: `id` (PK), `from_user_id` (FK), `to_user_id` (FK), `status` (`ENUM('pending','accepted')`), `created_at`, `updated_at`. Unique: `uq_connections_pair (from_user_id, to_user_id)`. Index: `idx_connections_to_status`.
12. **`reports`**: `id` (PK), `report_type` (`ENUM('resource','student')`), `resource_id` (FK → `resources.id` SET NULL), `resource_title` (nullable), `reported_user_id` (FK → `users.id` SET NULL), `reported_by` (FK → `users.id` SET NULL), `reason`, `status` (`ENUM('Pending','Dismissed','Resolved (Removed)','Resolved (Blocked)')`), `pending_dedup_key` (`VARCHAR(100) GENERATED ALWAYS AS (...) VIRTUAL`, `UNIQUE KEY uq_reports_pending_dedup`), `created_at`, `resolved_at`. Indexes: `idx_reports_status`, `idx_reports_type_status`, `idx_reports_reported_user`, `idx_reports_duplicate_check`.
13. **`notifications`**: `id` (PK), `user_id` (FK), `text`, `type`, `is_read`, `link`, `created_at`. Index: `idx_notifications_user_read`.
14. **`activities`**: `id` (PK), `user_id` (FK), `text`, `icon`, `created_at`. Index: `idx_activities_user_date`.

---

## 9. Authentication and Security

- **Password Hashing:** `bcrypt.hash(password, 10)` on registration and `initAdmin.ts`; `bcrypt.compare()` on login. Plaintext passwords and `password_hash` are never returned in API responses.
- **JWT & HTTP-Only Cookies:** `signAuthToken({ userId, role }, expiresIn)` signs tokens with `JWT_SECRET` (`7d` when `rememberMe !== false`, `1d` otherwise). Stored in cookie `pp_token` (`httpOnly: true`, `sameSite: 'lax'`, `secure: NODE_ENV === 'production'`, `path: '/'`).
- **Session Verification (`requireAuth`):** Extracts `pp_token` (or `Bearer` header), verifies JWT signature, and queries TiDB `users` to confirm the user exists and `is_active = TRUE` (blocking suspended accounts immediately).
- **Role-Based Access:**
  - Public `/register` always forces `role = 'student'`.
  - `requireRole('admin')` protects all `/api/v1/admin/*` routes.
  - `requireSuperAdmin` protects `/admin/admins`, `/admin/users/:userId/promote`, and `/admin/users/:userId/demote`, preventing self-demotion and protecting the Super Admin account.
- **Rate Limiting (`rateLimit.middleware.ts`):** `loginRateLimiter` (`10` failed attempts / 15 min per IP, `skipSuccessfulRequests: true`) and `registerRateLimiter` (`10` attempts / hour per IP).
- **SQL & Path Safety:** 100% parameterized `?` queries; `..`, `/`, and `\` rejected in filenames/object paths; local file reads verified inside `RESOURCE_UPLOAD_DIR`.
- **Supabase Security:** `SUPABASE_SECRET_KEY` is used strictly on the server with `persistSession: false, autoRefreshToken: false`; the `peer-connect-resources` bucket remains private.

---

## 10. File Upload, Storage, Preview and Download

### Why Supabase Storage Instead of Local Disk or Database BLOBs
1. **Vercel Ephemeral Filesystem:** Serverless functions run on a read-only bundle (`/var/task`) and ephemeral `/tmp`; local Multer files would vanish on redeployment or between instances.
2. **Vercel 4.5 MB Payload Limit:** Direct browser-to-Supabase signed `PUT` uploads allow up to **10 MB** files without passing binary payloads through Express on Vercel.
3. **Database Performance:** Storing large binaries as `BLOB`s bloats TiDB backups and slows queries; storing only the compact `file_path` key (`resources/<userId>/res_<timestamp>_<hex>.<ext>`) keeps TiDB fast.

### Step-by-Step Lifecycle
1. **Authorize (`POST /api/v1/resources/upload-url`):** Authenticated student sends JSON metadata (`fileName`, `fileSize`, `mimeType`, `title`, `description`, `department`, `semester`, `subject`, `category`/`categoryId`, `visibility`, `keywords`). Backend validates extension (`pdf`, `doc`, `docx`, `ppt`, `pptx`), extension-to-MIME match (`EXTENSION_MIME_MAP`), `0 < fileSize <= 10 MB`, and active category, generates `resources/${req.user.id}/res_${Date.now()}_${hex}.${ext}`, and returns `{ signedUrl, token, objectPath, fileType, maxFileBytes }`.
2. **Upload (`PUT signedUrl`):** Browser sends the file directly to Supabase Storage.
3. **Confirm (`POST /api/v1/resources/confirm`):** Backend verifies `objectPath` starts with `resources/${req.user.id}/`, checks for duplicate `file_path` (`409`), calls `getObjectMetadata(objectPath)` to verify the file exists in Supabase with valid size (`<= 10 MB`) and MIME type (deleting invalid objects if violated), inserts into TiDB `resources` (deleting the Supabase object if DB insert fails), and logs an activity.
4. **Preview (`GET /api/v1/resources/:id/preview`):** Enforces `requireAuth`, `checkResourceAccess`, and PDF-only (`415` otherwise); returns `{ ok: true, mode: 'signed-url', url, fileName }` (60s expiry).
5. **Download (`GET /api/v1/resources/:id/download`):** Enforces `requireAuth` and `checkResourceAccess`, issues a 60s signed URL with `{ download: row.file_name }`, and increments `downloads = downloads + 1` in TiDB.
6. **Delete (`DELETE /api/v1/resources/:id`):** Verifies `row.uploaded_by === req.user.id`, commits the TiDB `DELETE` + activity log transaction **first**, and then calls `deleteStorageObject(row.file_path)` (logging a warning if cleanup fails so a deleted resource never leaves a dangling DB pointer).

---

## 11. Important Algorithms and Technical Logic

Peer Connect does **not** use graph algorithms (BFS/DFS/Dijkstra) or machine learning. Instead, it uses clear, deterministic matching, batch hydration, atomic SQL transitions, and parameterized filtering:

### 11.1 Weighted Skill & Interest Peer Matching (`calculatePeerMatch`)
- **Location:** `Backend/src/utils/peerHelper.ts` (and mirrored in `Frontend/js/storage.js`).
- **Purpose:** Computes a transparent `0–100%` compatibility score and returns the exact `matchedSkills` and `matchedInterests` arrays.
- **Step-by-Step Working:**
  1. Combine `programmingLanguages` and `technicalSkills` for both `baseStudent` and `candidateStudent`.
  2. Normalize each tag with `normalizeTag()` (`trim().toLowerCase()`, mapping `'dsa'` → `'data structures and algorithms'`), storing unique tags in `Map<string, string>`.
  3. Build `Map<string, string>` for `interests` of both students.
  4. Count intersections (`matchedSkills`, `matchedInterests`) via `O(1)` `Map.has()` lookups.
  5. Compute weighted score: `SKILL_WEIGHT = 1.2`, `INT_WEIGHT = 1.0`:
     `totalBaseWeight = baseSkills.size * 1.2 + baseInts.size * 1.0`
     `matchedWeight = matchedSkills.length * 1.2 + matchedInterests.length * 1.0`
     `percentage = totalBaseWeight === 0 ? 0 : Math.min(100, Math.round((matchedWeight / totalBaseWeight) * 100))`
- **Complexity:** For `S` skills and `I` interests per student: **Time `O(S + I)`**, **Space `O(S + I)`** per candidate comparison (using `Map` lookups avoids `O((S+I)^2)` nested array loops). Across `N` candidate peers, total matching time is `O(N * (S + I))`, plus sorting `O(N log N)`.

### 11.2 Batch Profile Hydration (`hydratePublicProfiles`)
- **Location:** `Backend/src/utils/peerHelper.ts`.
- **Purpose:** Eliminates N+1 SQL queries when loading `N` peer profiles.
- **Step-by-Step Working:** Collects all `userIds` from `studentRows`, runs **2** batch queries (`WHERE ss.user_id IN (...)` and `WHERE si.user_id IN (...)`), groups results into `Map<number, string[]>` by `user_id`, and merges them in `O(N + K)` time (where `K` is total skill/interest rows).

### 11.3 Dynamic Parameterized Resource & Peer Filtering
- **Location:** `Backend/src/routes/resource.routes.ts` (`GET /`) and `Backend/src/routes/peer.routes.ts` (`GET /`).
- **Purpose:** Combines optional search (`LIKE ?`), `department`, `semester`, `subject`, `category`, `days` (`DATE_SUB(NOW(), INTERVAL ? DAY)`), and `EXISTS (...)` subqueries (preventing duplicate rows when multiple skills/interests match) using parameterized `?` arrays and whitelisted `ORDER BY` sorting (`newest`, `oldest`, `downloads`, `title`).

### 11.4 Atomic Connection Acceptance & Rejection (`affectedRows` Guard)
- **Location:** `Backend/src/routes/connection.routes.ts`.
- **Purpose:** Prevents duplicate notifications/activities if two `accept` or `reject` requests arrive concurrently.
- **Step-by-Step Working:** Executes conditional `UPDATE connections SET status = 'accepted' WHERE id = ? AND to_user_id = ? AND status = 'pending'` inside a transaction; only if `affectedRows === 1` does it insert notifications and `fa-handshake` activities and commit (otherwise rolls back and returns `404`/`403`/`409`).

### 11.5 Sliding/Fixed-Window Rate Limiting (`express-rate-limit`)
- **Location:** `Backend/src/middleware/rateLimit.middleware.ts`.
- **Purpose:** Protects `/auth/login` (`10` failed attempts / 15 min, `skipSuccessfulRequests: true`) and `/auth/register` (`10` attempts / hour) using per-IP in-memory counters (`O(1)` lookup/update per request).

---

## 12. Complete Feature-by-Feature Explanation

| Feature | User Interaction | Frontend Files | Backend Route(s) | DB / Storage | Execution Flow |
| --- | --- | --- | --- | --- | --- |
| **Student Registration** | Fill `signup.html` form, optionally upload avatar, select skill/interest chips, submit | `signup.html`, `auth.js`, `storage.js` | `POST /api/v1/auth/register/avatar-upload-url`, `POST /api/v1/auth/register` | `users`, `student_profiles`, `skills`, `interests`, `activities`, Supabase (`avatars/`) | Validate USN (`01FE25BCS022`) & fields → optional signed avatar upload → check duplicate email/USN (`409`) → `bcrypt.hash` → transaction inserts user (`role='student'`) + profile + tags → `201`. |
| **Student Login & Logout** | Enter Email/USN + password on `login.html`; click Logout in sidebar/topbar | `login.html`, `auth.js`, `main.js`, `storage.js` | `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` | `users`, `student_profiles` | Verify active user + `bcrypt.compare` → sign JWT → set `pp_token` `HttpOnly` cookie → redirect to `dashboard.html`; logout clears cookie. |
| **Student Dashboard** | View KPIs, recent resources, suggested peers, incoming requests, notifications | `dashboard.html`, `dashboard.js`, `main.js` | `GET /resources`, `/resources/mine`, `/bookmarks`, `/peers`, `/peers/suggestions`, `/connections/requests`, `/notifications` | `resources`, `bookmarks`, `connections`, `notifications` | Parallel `Promise.all` fetches student's live stats, renders cards, and wires quick accept/reject/bookmark actions. |
| **Profile & Avatar Management** | View/edit own profile (`profile.html`), upload/remove avatar, or view peer (`?id=...`); add/remove skills, interests, projects | `profile.html`, `profile.js`, `storage.js` | `GET/PUT /profiles/me`, `POST /profiles/me/avatar/upload-url`, `PUT/DELETE /profiles/me/avatar`, `GET /profiles/:userId/avatar`, `GET /profiles/:userId`, `POST/DELETE /profiles/me/skills\|interests`, `POST/PUT/DELETE /profiles/me/projects` | `users`, `student_profiles`, `skills`, `interests`, `student_projects`, Supabase (`avatars/`) | Loads `/profiles/me` (or public `/:userId`), uploads avatars (`<= 5 MB` `PNG`/`JPG`/`JPEG`/`WEBP`) via signed URLs, persists updates, refreshes UI. |
| **Resource Library** | Search, click category pills, filter by dept/sem/subject/date, sort, bookmark, preview | `resources.html`, `resources.js`, `main.js` | `GET /categories`, `GET /resources`, `GET /resources/:id`, `GET /bookmarks` | `resources`, `categories`, `bookmarks` | Debounced search + filter dropdowns build query params → backend enforces visibility (`Public`, `Department Only`, `Private`) → renders cards. |
| **Resource Upload** | Drag-drop or pick file (<= 10 MB), fill metadata, submit | `upload-resource.html`, `upload.js`, `storage.js` | `POST /resources/upload-url`, `PUT` Supabase, `POST /resources/confirm` | Supabase `peer-connect-resources` + TiDB `resources`, `activities` | Request signed upload URL → direct `PUT` to Supabase → confirm verifies object & inserts TiDB row. |
| **Preview & Download** | Click Preview (modal) or Download button on any resource card | `main.js`, `storage.js` | `GET /resources/:id/preview`, `GET /resources/:id/download` | Supabase signed URL + TiDB `resources.downloads` | Backend checks `checkResourceAccess` → issues 60s signed URL (`415` on non-PDF preview; increments `downloads` on download) → browser fetches blob. |
| **My Uploads** | View own uploads table, edit metadata modal, delete resource | `my-uploads.html`, `my-uploads.js`, `storage.js` | `GET /resources/mine`, `PUT /resources/:id`, `DELETE /resources/:id` | TiDB `resources` + Supabase Storage | Loads owner's `Published` & `Removed` uploads; `PUT` updates metadata; `DELETE` commits DB delete then removes Supabase object. |
| **Bookmarks** | Click bookmark icon on cards; manage saved items on `bookmarks.html` | `bookmarks.html`, `bookmarks.js`, `resources.js` | `GET /bookmarks`, `POST/DELETE /bookmarks/:resourceId` | `bookmarks`, `resources` | Adds/removes bookmark with visibility check and `409` duplicate guard; updates sidebar badge. |
| **Peer Connect & Notifications** | Filter peers, inspect match %, send/accept/reject/remove connections, read notifications | `peer-connect.html`, `peers.js`, `main.js` | `GET /peers`, `/peers/suggestions`, `GET/POST/PUT/DELETE /connections*`, `GET/PUT /notifications*` | `users`, `student_profiles`, `connections`, `notifications`, `activities` | Prevents self/duplicate/reverse requests (`409`); atomic accept/reject creates notifications & handshake activities. |
| **Resource & Student Reporting** | Click **Report** on Resource Library card/preview or **Report Student** on Profile/Peer Details modal | `resources.js`, `profile.js`, `peers.js`, `main.js`, `storage.js` | `POST /api/v1/reports/resources/:resourceId`, `POST /api/v1/reports/students/:userId` | TiDB `reports` (`uq_reports_pending_dedup`) | Validates reason (5–500 chars) + optional details (`<= 1000`), blocks self-reporting/admins, enforces 1 `Pending` report per `(reporter, type, target)` (`409` on duplicates/concurrent races). |
| **Admin & Super Admin Console** | Sign in at `admin.html`; manage students, resources, categories, unified resource/student reports, and admins | `admin.html`, `admin.js`, `storage.js` | `/api/v1/admin/*` | `users`, `resources`, `categories`, `reports` | `requireRole('admin')` protects console; block/unblock sets `users.is_active`; approve/reject sets `resources.status`; report moderation (`Dismissed`, `Resolved (Removed)`, `Resolved (Blocked)`); `requireSuperAdmin` gates promote/demote. |

---

## 13. API Documentation (`/api/v1`)

### Health (`Backend/src/routes/health.routes.ts`)
| Method | Endpoint | Auth | Purpose & Response |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Server uptime check → `200 { ok: true, status: 'up', service, environment, timestamp }` |
| `GET` | `/api/v1/health/db` | Public | Runs `SELECT 1` on pool → `200 { ok: true, database: 'connected', dbName }` or `503` |

### Authentication (`Backend/src/routes/auth.routes.ts`)
| Method | Endpoint | Auth | Request / Response |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register/avatar-upload-url` | Public + `registerRateLimiter` | Validates registration fields + avatar metadata (`<= 5 MB` `png/jpg/jpeg/webp`) → returns signed Supabase upload URL & signed `avatarUploadToken` |
| `POST` | `/api/v1/auth/register` | Public + `registerRateLimiter` | Body: `fullName, usn, email, password, college, department, semester, academicYear, programmingLanguages[], technicalSkills[], interests[], learningGoals?, about?, avatarObjectPath?, avatarUploadToken?` → `201 { ok, message, user }` |
| `POST` | `/api/v1/auth/login` | Public + `loginRateLimiter` | Body: `identifier` (Email or USN), `password`, `rememberMe?` → `200 { ok, message, user, token }` + `Set-Cookie: pp_token` |
| `POST` | `/api/v1/auth/logout` | Public | Clears `pp_token` cookie → `200 { ok: true, message }` |
| `GET` | `/api/v1/auth/me` | `requireAuth` | Returns current active user profile → `200 { ok: true, user }` |

### Profiles (`Backend/src/routes/profile.routes.ts`)
| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/profiles/me` | `requireAuth` | Get own complete profile, skills, interests, projects |
| `PUT` | `/api/v1/profiles/me` | `requireAuth` + `student` | Update `fullName, college, department, semester, academicYear, learningGoals, about` |
| `POST` | `/api/v1/profiles/me/avatar/upload-url` | `requireAuth` + `student` | Issues signed upload URL for `avatars/u_<id>_...` (`<= 5 MB` `png/jpg/jpeg/webp`) |
| `PUT` | `/api/v1/profiles/me/avatar` | `requireAuth` + `student` | Verifies Supabase avatar object, updates `avatar_path`, deletes previous avatar |
| `DELETE` | `/api/v1/profiles/me/avatar` | `requireAuth` + `student` | Clears `avatar_path` and removes avatar from Supabase Storage |
| `GET` | `/api/v1/profiles/:userId/avatar` | `requireAuth` | Redirects authenticated users to a 300s signed Supabase avatar URL |
| `POST` | `/api/v1/profiles/me/skills` | `requireAuth` + `student` | Add skill (`{ name, category: 'language' \| 'technical' }`) |
| `DELETE` | `/api/v1/profiles/me/skills/:skillId` | `requireAuth` + `student` | Remove own skill |
| `POST` | `/api/v1/profiles/me/interests` | `requireAuth` + `student` | Add interest (`{ name }`) |
| `DELETE` | `/api/v1/profiles/me/interests/:interestId` | `requireAuth` + `student` | Remove own interest |
| `POST` | `/api/v1/profiles/me/projects` | `requireAuth` + `student` | Create project (`{ title, description, techStack? }`) |
| `PUT` | `/api/v1/profiles/me/projects/:projectId` | `requireAuth` + `student` | Update own project |
| `DELETE` | `/api/v1/profiles/me/projects/:projectId` | `requireAuth` + `student` | Delete own project |
| `GET` | `/api/v1/profiles/:userId` | `requireAuth` | View another active student's public profile (omits `email`) |

### Resources (`Backend/src/routes/resource.routes.ts`)
| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/resources/upload-url` | `requireAuth` + `student` | Validate metadata/file info & return Supabase signed upload URL |
| `POST` | `/api/v1/resources/confirm` | `requireAuth` + `student` | Verify Supabase object & insert resource into TiDB (`201`) |
| `POST` | `/api/v1/resources` | `requireAuth` + `student` | Legacy local Multer upload (`multipart/form-data`, `file` field) |
| `GET` | `/api/v1/resources` | `optionalAuth` | Search/filter (`q, dept, sem, subject, category, days, sort`) |
| `GET` | `/api/v1/resources/mine` | `requireAuth` + `student` | List authenticated student's own uploads (`Published` & `Removed`) |
| `GET` | `/api/v1/resources/:resourceId` | `optionalAuth` | Get resource details (respecting visibility) |
| `PUT` | `/api/v1/resources/:resourceId` | `requireAuth` + `student` | Owner-only metadata update |
| `GET` | `/api/v1/resources/:resourceId/preview` | `requireAuth` | PDF-only (`415` otherwise) inline preview signed URL or local file |
| `GET` | `/api/v1/resources/:resourceId/download` | `requireAuth` | Signed download URL or local download + increments `downloads` |
| `DELETE` | `/api/v1/resources/:resourceId` | `requireAuth` + `student` | Owner-only delete from TiDB & Supabase/disk |

### Bookmarks, Peers, Connections, Notifications, Categories, Stats
- **Bookmarks (`bookmark.routes.ts`, `requireAuth` + `student`):** `GET /api/v1/bookmarks`, `POST /api/v1/bookmarks/:resourceId`, `DELETE /api/v1/bookmarks/:resourceId`.
- **Peers (`peer.routes.ts`, `requireAuth` + `student`):** `GET /api/v1/peers` (`q, department, semester, language, skill, interest, sort`), `GET /api/v1/peers/suggestions`.
- **Connections (`connection.routes.ts`, `requireAuth` + `student`):** `GET /api/v1/connections`, `GET /api/v1/connections/requests`, `POST /api/v1/connections/:userId`, `PUT /api/v1/connections/:connectionId/accept`, `PUT /api/v1/connections/:connectionId/reject`, `DELETE /api/v1/connections/:connectionId`.
- **Notifications (`notification.routes.ts`, `requireAuth`):** `GET /api/v1/notifications`, `PUT /api/v1/notifications/:notificationId/read`.
- **Categories (`category.routes.ts`, Public):** `GET /api/v1/categories`.
- **Stats (`stats.routes.ts`, Public):** `GET /api/v1/stats/public`.

### Reporting (`Backend/src/routes/report.routes.ts` — `requireAuth` + `requireRole('student')`)
- `POST /api/v1/reports/resources/:resourceId` — Reports a `Published` resource (validates reason 5–500 chars & optional details `<= 1000`, blocks self-reports & unauthorized `Private`/`Department Only` targets, returns `409` on duplicate/concurrent `Pending` reports).
- `POST /api/v1/reports/students/:userId` — Reports an active student account (blocks self-reports and admin targets with `400`/`403`, returns `409` on duplicate/concurrent `Pending` reports).

### Admin (`Backend/src/routes/admin.routes.ts` — `requireAuth` + `requireRole('admin')`)
- `GET /api/v1/admin/dashboard`
- `GET /api/v1/admin/resources`, `GET /api/v1/admin/resources/pending`, `PUT /api/v1/admin/resources/:resourceId/approve`, `PUT /api/v1/admin/resources/:resourceId/reject`
- `GET /api/v1/admin/reports`, `GET /api/v1/admin/reports/:reportId`, `PUT /api/v1/admin/reports/:reportId`
- `GET /api/v1/admin/categories`, `POST /api/v1/admin/categories`, `PUT /api/v1/admin/categories/:categoryId`, `DELETE /api/v1/admin/categories/:categoryId`
- `GET /api/v1/admin/students`, `PUT /api/v1/admin/users/:userId/block`, `PUT /api/v1/admin/users/:userId/unblock`
- **Super Admin only (`requireSuperAdmin`):** `GET /api/v1/admin/admins`, `PUT /api/v1/admin/users/:userId/promote`, `PUT /api/v1/admin/users/:userId/demote`

---

## 14. Deployment and Hosting

- **GitHub:** Hosts `main` and `backend-development` branches.
- **Backend Vercel Project (`https://peer-connect-api.vercel.app`):**
  - Root Directory: `Backend`
  - `Backend/vercel.json` rewrites `/(.*)` → `/api` (`Backend/api/index.ts`).
  - Required Vercel Env Vars: `NODE_ENV=production`, `CLIENT_ORIGIN=https://peerconnect-pi.vercel.app`, `DB_HOST`, `DB_PORT` (`4000`), `DB_USER`, `DB_PASSWORD`, `DB_NAME` (`peer_portal`), `DB_SSL=true`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_BUCKET` (`peer-connect-resources`).
- **Frontend Vercel Project (`https://peerconnect-pi.vercel.app/`):**
  - Root Directory: `Frontend`
  - `Frontend/vercel.json` rewrites `/api/(.*)` → `https://peer-connect-api.vercel.app/api/$1`.
  - Browser calls `/api/v1/...` on `peerconnect-pi.vercel.app`, Vercel proxies it to `peer-connect-api.vercel.app/api/v1/...`, and `pp_token` stays a first-party `HttpOnly; SameSite=Lax; Secure` cookie.
- **Local vs. Production Differences:** Locally, Frontend runs on `http://localhost:5500` (or `127.0.0.1:8080`) calling `http://localhost:5000/api/v1` via `server.ts`, with `DB_SSL` optional (`false` for local MySQL, `true` for TiDB Cloud) and `Secure=false` cookies over HTTP.

---

## 15. Testing and Verification

### Automated Checks & E2E Test Suites
- **Unit test suites:** None (`0` Jest/Vitest `.test.` / `.spec.` files).
- **Selenium WebDriver E2E Suites (`SeleniumTests/`):**
  - `SeleniumTests/test_reporting.py` (`6/6` E2E checks: Report button visibility & own-content hiding across Resource Library, Profile, and Peer Details modal; student & resource report modal submissions; Admin Reports verification).
  - `SeleniumTests/test_peer_connect.py` (core landing, auth validation, responsive layout, dashboard, loading screen, profile/avatar, and resource upload flows; screenshots stored in `SeleniumTests/UI_ss/`).
  - `SeleniumTests/test_form.py` (Selenium practice form verification).
  - Terminal verification screenshots & execution log stored in `SeleniumTests/Terminal_ss/terminal-evidence/selenium-test-results.txt`.
- **TypeScript static typecheck (`npm run typecheck`) & build (`npm run build`):** Passed (`0` errors, outputs `Backend/dist/`).
- **Frontend JS syntax check (`node --check` on all `12` `Frontend/js/*.js` files) & Python `py_compile` (`3` `.py` files):** Passed (`0` errors).
- **Concurrent Reporting Integration Check:** Verified 5-way simultaneous resource and student report submissions against TiDB Cloud (`1 × 201`, `4 × 409`, `1` `Pending` row via `uq_reports_pending_dedup`), multi-reporter submissions, and post-dismissal re-reporting.

### Verified Runtime & Integration Checks (Performed During Development)
- `GET /api/v1/health` and `GET /api/v1/health/db` against TiDB Cloud (`peer_portal`) → `200 OK` (both locally and on `https://peer-connect-api.vercel.app`).
- Supabase Storage bucket connectivity (`getBucket` private `peer-connect-resources`), `POST /resources/upload-url`, direct `PUT`, `POST /resources/confirm`, `GET /preview`, `GET /download` (`downloads` incremented), `DELETE` (DB commit before storage delete), and CORS `OPTIONS` preflight → Passed.
- Rate limiting (`loginRateLimiter` 11th request → `429`; `registerRateLimiter` 11th request → `429`; spoofed `X-Forwarded-For` blocked locally).
- Production Origin validation (`NODE_ENV=production`: untrusted/missing `Origin` → `403`, trusted `CLIENT_ORIGIN` → `200`).
- Connections functional test (`Send: 201`, `Reverse: 409`, `Accept 1/2: 200 / 409`, `Remove: 200`).
- Local browser testing of major user workflows was completed by the project team prior to merging `backend-development` into `main`.

---

## 16. Current Limitations

- **Missing Functionality:**
  - Email-based password reset / forgot-password token flow (modal displays a static notice).
  - Outgoing pending connection request cancellation (`DELETE /connections/:id` only removes `accepted` connections).
  - Resource pagination and file-extension filter dropdown in `resources.html`.
- **Technical Limitations:**
  - `express-rate-limit` uses an in-memory store, so Vercel serverless counters are per warm instance rather than globally shared.
  - `GET /resources/:id/download` increments `downloads` when issuing the signed URL rather than after client download completion.
  - Local Multer `POST /api/v1/resources` is retained for local dev only and cannot persist files on Vercel's ephemeral disk.

---

## 17. Future Scope

1. **Real-Time Messaging / Study Groups:** Add WebSockets or polling-based group chat for accepted peer connections.
2. **Password Recovery & Email Verification:** Integrate an SMTP/transactional email provider (e.g., Resend/Nodemailer) with hashed single-use reset tokens.
3. **Resource Pagination & Filtering:** Add `LIMIT`/`OFFSET` pagination and file-extension filtering in `GET /api/v1/resources`.
4. **Distributed Rate Limiting & Unit Tests:** Add Upstash/Redis store for `express-rate-limit` and Vitest/Supertest unit test suites.

---

## 18. Local Setup and Execution

1. **Clone:** `git clone https://github.com/kollisaisiddu21-dev/Peer_Connect.git && cd Peer_Connect`
2. **Backend Setup:**
   ```bash
   cd Backend
   npm install
   cp .env.example .env
   ```
   Fill in `Backend/.env` with your MySQL/TiDB credentials (`DB_SSL=true` for TiDB Cloud), `JWT_SECRET`, `ADMIN_*`, and `SUPABASE_*` values (never commit `.env`).
3. **Initialize Database & Seed Data (from `Backend/`):**
   ```bash
   npm run db:init
   npm run categories:init
   npm run admin:init
   npm run db:migrate-super-admin
   npm run db:migrate-reports
   ```
4. **Run Backend:** `npm run dev` (dev) or `npm run build && npm start` (prod).
5. **Run Frontend:** `cd ../Frontend && python -m http.server 5500` (or VS Code Live Server on port `5500`), then open `http://localhost:5500`.
6. **Typecheck & Build:** `cd Backend && npm run typecheck && npm run build`.

---

## 19. Project Review and Viva Preparation (Q&A Bank)

1. **Why did we choose TiDB Cloud instead of only local MySQL?**  
   TiDB Cloud is MySQL-wire-compatible (works with `mysql2/promise` and our existing `Database/schema.sql` without rewriting SQL) while giving us a cloud-hosted relational database accessible from Vercel serverless functions over TLS (`DB_SSL=true`).
2. **Why do we use Supabase Storage instead of storing files on Vercel or in TiDB?**  
   Vercel's filesystem is read-only/ephemeral and serverless payloads cap at 4.5 MB, while storing 10 MB PDFs as database BLOBs bloats queries and backups. Supabase Storage stores binaries in a private bucket and keeps only the `file_path` key in TiDB.
3. **How does a signed URL work?**  
   The backend uses `SUPABASE_SECRET_KEY` to generate a temporary, cryptographically signed URL (`createSignedUploadUrl` for `PUT` uploads, `createSignedReadUrl` with `60s` expiry for preview/download). The browser transfers bytes directly to/from Supabase without ever seeing the secret key.
4. **Why TypeScript instead of plain JavaScript on the backend?**  
   TypeScript catches typos, missing properties, and type mismatches across Express requests, MySQL rows, and Supabase responses at compile time (`npm run typecheck`) before deployment.
5. **What is middleware in Express?**  
   Functions that run between receiving a request and sending a response—for example `helmet`, `cors`, `express.json()`, `cookieParser()`, `loginRateLimiter`, `requireAuth`, `requireRole('admin')`, and `requireSuperAdmin`.
6. **What is JWT and why store it in an HTTP-only cookie?**  
   A JSON Web Token (`{ userId, role }`) signed with `JWT_SECRET`. Storing it in an `HttpOnly` cookie prevents JavaScript (`document.cookie` / XSS) from reading the token.
7. **What is CORS and why did we use a Same-Origin API Proxy on Vercel?**  
   CORS controls which origins can read cross-origin API responses. By rewriting `/api/*` on `peerconnect-pi.vercel.app` to `peer-connect-api.vercel.app/api/*`, cookies stay first-party (`SameSite=Lax; Secure`), avoiding third-party cookie blocking in modern browsers.
8. **What happens step-by-step when a student uploads a PDF?**  
   `upload.js` requests `/api/v1/resources/upload-url` → backend validates metadata/type/size ≤ 10 MB and returns a signed upload URL → browser `PUT`s the PDF directly to Supabase → frontend calls `/api/v1/resources/confirm` → backend verifies object existence/size/MIME in Supabase and inserts the metadata into TiDB.
9. **How is Peer Connect matching calculated?**  
   `calculatePeerMatch()` normalizes skills and interests into `Map`s, weights shared skills at `1.2` and shared interests at `1.0`, and computes a `0–100%` score in `O(S + I)` time per candidate.
10. **How are duplicate bookmarks and duplicate connection requests prevented?**  
    Bookmarks use a composite primary key `(user_id, resource_id)` and return `409 Conflict`. Connections check both `(A, B)` and `(B, A)` inside a transaction, handle `ER_DUP_ENTRY`, and check `affectedRows` on `accept`/`reject` before inserting notifications.
11. **How is unauthorized access prevented?**  
    `requireAuth` verifies the JWT and re-checks `users.is_active` in TiDB; `requireRole('admin')` and `requireSuperAdmin` guard admin routes; `checkResourceAccess` enforces `Public`/`Department Only`/`Private`/`Removed`; and `PUT`/`DELETE` verify `uploaded_by === req.user.id`.
12. **What is the purpose of rate limiting?**  
    `express-rate-limit` caps failed logins (`10 / 15 min`) and registrations (`10 / hour`) per IP to slow down brute-force password guessing and spam signups.

---

## 20. PPT Preparation Reference

### Suggested Slide Sequence
1. **Title Slide:** Peer Connect (Peer Portal) — Tagline, Team, Live URL (`https://peerconnect-pi.vercel.app/`).
2. **Problem Statement & Objectives:** Fragmented campus notes + lack of skill-based peer discovery.
3. **System Architecture:** Same-Origin Proxy (`Frontend/vercel.json`) → Express Serverless (`Backend/api/index.ts`) → TiDB Cloud + Supabase Storage.
4. **Technology Stack:** HTML/CSS/JS, Node.js/Express/TypeScript, TiDB Cloud, Supabase Storage, Vercel.
5. **Database Design:** 14-table ER diagram (`users`, `student_profiles`, `skills`, `interests`, `resources`, `bookmarks`, `connections`, `notifications`, `reports`).
6. **Core Workflows (with Sequence Diagrams):** Authentication (`bcrypt` + `HttpOnly` JWT) and 3-step Signed Cloud Upload (`upload-url` → `PUT` → `confirm`).
7. **Peer Matching & Security Highlights:** Weighted `1.2 / 1.0` matching (`O(S+I)`), rate limiting, strict `Origin` check, RBAC + Super Admin.
8. **Live Demo Flow:** Register (`01FE25BCS022`) → Upload PDF → Inline Preview & Download → Bookmark → Peer Connect Request/Accept → Admin Console.
9. **Limitations & Future Scope:** Real-time chat, email password reset, cloud avatars, pagination.
10. **Conclusion & Q&A.**
