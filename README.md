# Peer Connect (Peer Portal)

> **Learn Together. Share Knowledge. Grow Together.**

Peer Connect (branded as **Peer Portal** in the UI) is a full-stack academic resource sharing and peer collaboration platform built for college students. It unifies a searchable Academic Resource Library, private cloud file storage, skill- and interest-based peer discovery, connection management, notifications, and role-based administrative moderation.

---

## Live Deployment

- **Frontend Web App:** [https://peerconnect-pi.vercel.app/](https://peerconnect-pi.vercel.app/)
- **Backend API:** `https://peer-connect-api.vercel.app`
- **Backend API Base Path:** `/api/v1` (proxied from the frontend via `/api/*` rewrites)

---

## 1. Project Overview & Problem Statement

### Overview
College students frequently rely on scattered chat groups and unindexed drives to share lecture notes, question papers, and lab manuals, while struggling to find classmates with complementary technical skills for projects and hackathons. Peer Connect centralizes academic resources and structured student profiles into a single web application powered by an Express/TypeScript REST API, **TiDB Cloud** (MySQL-compatible relational database), **Supabase Storage** (private object bucket), and **Vercel**.

### Problem Statement
- Academic materials (notes, previous-year question papers, tutorials, lab manuals) are fragmented across informal messaging channels with no department, semester, or subject indexing.
- Students lack a dedicated campus directory to discover peers by branch, semester, programming languages, technical skills, and learning goals.
- Informal sharing lacks moderation, reporting, visibility controls, and download tracking.

### Objectives
1. Provide a centralized, searchable, and filterable Academic Resource Library scoped by department, semester, subject, category, and visibility.
2. Enable students to upload, preview (PDF), download, bookmark, edit, and manage their own study materials securely with a 10 MB limit.
3. Build structured student profiles showcasing academic metadata, programming languages, technical skills, interests, and portfolio projects.
4. Offer transparent skill- and interest-based peer discovery, suggested matches, and mutual connection requests.
5. Enforce server-side authentication, role-based access control, rate limiting, and moderation for Administrators and a protected Super Admin.

---

## 2. Implemented Features

- **Authentication & Session Security:** Student registration with USN format validation (`^[0-9]{2}[A-Z]{2}[0-9]{2}[A-Z]{3}[0-9]{3}$`), login via Email or USN, `bcrypt` password hashing, JWT tokens in HTTP-only cookies, login/registration rate limiting (`express-rate-limit`), and browser back-forward cache (`pageshow`) checks on protected pages.
- **Student Profiles & Avatars:** Editable personal/academic profile (`college`, `department`, `semester`, `academicYear`, `about`, `learningGoals`), skills (`language` and `technical`), interests, CRUD management for student projects, and private Supabase-hosted profile avatar upload/removal (`<= 5 MB` `PNG`/`JPG`/`JPEG`/`WEBP`) during registration and profile editing.
- **Global Loading Screen (`loader.js` / `loader.css`):** Branded `#pp-page-loader` overlay tracking page transitions and active API requests.
- **Student Dashboard:** Live KPIs (resources, uploads, bookmarks, connections), recent resources, skill-matched peer recommendations, incoming connection requests, and notifications.
- **Academic Resource Library:** Live search (`q`), multi-filter discovery (department, semester, subject, category, date range, sorting), inline PDF preview (`415` handled for non-PDFs), tracked downloads, and visibility enforcement (`Public`, `Department Only`, `Private`, `Removed`).
- **Cloud Resource Uploads (Supabase Storage):** Direct browser-to-Supabase signed uploads up to **10 MB** (`PDF`, `DOC`, `DOCX`, `PPT`, `PPTX`), server-side metadata/size/MIME verification, short-lived (`60s`) signed preview/download URLs, and transactional deletion.
- **My Uploads & Bookmarks:** Manage personal uploads (edit metadata, delete) and save/remove bookmarked resources.
- **Peer Connect & Notifications:** Searchable student directory (department, semester, programming language, skill, interest), backend match suggestions, send/accept/reject/remove connections, and unread notification tracking.
- **Resource & Student Reporting:** Students can report inappropriate or problematic resources and student accounts with a required reason, optional context (`<= 1000` chars), self-report protection, and database-enforced duplicate `Pending`-report prevention (safe under concurrent requests).
- **Admin & Super Admin Console:** Overview statistics, student block/unblock, resource moderation (approve/reject), category CRUD, unified resource/student report moderation (`Dismissed`, `Resolved (Removed)`, `Resolved (Blocked)`), and Super Admin-only admin promotion/demotion.

---

## 3. User Roles

| Role | Access & Capabilities |
| --- | --- |
| **Guest** | View landing page (`index.html`), live public statistics, About page (`about.html`), and public resources in read-only mode. Cannot view student profiles, preview/download protected resources, upload, bookmark, or connect with peers. |
| **Student** | Full access to Student Dashboard, Resource Library, Upload Resource, My Uploads, Bookmarks, Peer Connect, Notifications, and own Profile management. |
| **Administrator** | Access Admin Console (`admin.html`) to view dashboard metrics, block/unblock students, approve/reject pending resources, manage categories, and resolve/dismiss reports. |
| **Super Admin** | Designated project-owner administrator (`is_super_admin = true`) with all Admin permissions plus exclusive access to promote students to Admin or demote ordinary Admins. |

---

## 4. Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript, Font Awesome 6, Google Fonts (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`)
- **Backend:** Node.js, Express.js, TypeScript
- **Database:** TiDB Cloud (MySQL-compatible, via `mysql2/promise` with TLS `ssl: { rejectUnauthorized: true }`)
- **File Storage:** Supabase Storage (`@supabase/supabase-js`, private bucket `peer-connect-resources`)
- **Security & Auth:** `bcrypt`, `jsonwebtoken` (JWT in HTTP-only `pp_token` cookies), `cookie-parser`, `helmet`, `cors`, `express-rate-limit`
- **Local Upload Fallback:** `multer` (local disk storage during local development)
- **Deployment:** Vercel (separate Frontend and Backend projects connected via Same-Origin API Proxy)

---

## 5. System Architecture & Request Flow

1. **Same-Origin API Proxy (Production):**
   - Browser loads the frontend from `https://peerconnect-pi.vercel.app/` and sends API requests to relative `/api/v1/...` paths (`Frontend/js/storage.js`).
   - `Frontend/vercel.json` rewrites `/api/(.*)` to `https://peer-connect-api.vercel.app/api/$1`, so `pp_token` remains a first-party `HttpOnly; SameSite=Lax; Secure` cookie on the frontend domain.
   - In local development (`localhost`, `127.0.0.1`, `file:`), `Frontend/js/storage.js` targets `http://localhost:5000/api/v1` (or `http://127.0.0.1:5000/api/v1`).
2. **Serverless Express Backend (`Backend/api/index.ts` & `Backend/vercel.json`):**
   - `Backend/vercel.json` routes `/(.*)` to `/api`, invoking `Backend/api/index.ts` which exports the Express `app` from `Backend/src/app.ts` (keeping `Backend/src/server.ts` for local `npm run dev` / `npm start`).
   - `Backend/src/app.ts` configures `trust proxy`, `helmet`, `cors` (`CLIENT_ORIGIN`), JSON/cookie parsing, and production-only strict `Origin`/`Referer` validation on `POST`/`PUT`/`PATCH`/`DELETE` requests.
3. **Database Layer (`Backend/src/config/db.ts` & `Database/schema.sql`):**
   - Connects to TiDB Cloud via `mysql2/promise` connection pool (`connectionLimit: 5`, `enableKeepAlive: true`, conditional TLS via `DB_SSL=true`) using parameterized SQL queries.
4. **Direct Cloud Storage Flow (`Backend/src/services/supabaseStorage.ts`):**
   - `POST /api/v1/resources/upload-url` validates metadata and returns a single-use signed upload URL.
   - The browser uploads the file (up to 10 MB) directly to the private Supabase bucket via `PUT`, bypassing Vercel's 4.5 MB serverless payload limit.
   - `POST /api/v1/resources/confirm` verifies object existence, size, and MIME type in Supabase before inserting the record into TiDB.
   - `GET /api/v1/resources/:id/preview` and `/download` issue 60-second signed URLs after verifying permissions.

---

## 6. Project Directory Structure

```text
Peer_Connect/
├── Database/
│   └── schema.sql                       # Normalized MySQL/TiDB schema (14 tables)
├── Backend/
│   ├── .env.example                     # Environment variable template
│   ├── .gitignore                       # Backend ignore rules
│   ├── package.json                     # Dependencies and npm scripts
│   ├── package-lock.json
│   ├── tsconfig.json                    # TypeScript configuration
│   ├── vercel.json                      # Vercel serverless routing (/(.*) -> /api)
│   ├── api/
│   │   └── index.ts                     # Vercel serverless entrypoint exporting app
│   └── src/
│       ├── app.ts                       # Express app, CORS, Helmet, Origin check, routes
│       ├── server.ts                    # Local HTTP server (app.listen)
│       ├── config/
│       │   └── db.ts                    # MySQL/TiDB connection pool (with DB_SSL)
│       ├── database/
│       │   ├── initSchema.ts            # Executes Database/schema.sql
│       │   ├── initCategories.ts        # Seeds 6 default resource categories
│       │   ├── initAdmin.ts             # Initializes protected Super Admin
│       │   ├── migrateReports.ts        # Idempotent reporting & dedup migration
│       │   └── migrateSuperAdmin.ts     # Idempotent Super Admin migration
│       ├── middleware/
│       │   ├── auth.middleware.ts       # JWT, role, and Super Admin middleware
│       │   ├── rateLimit.middleware.ts  # Login & registration rate limiters
│       │   └── upload.middleware.ts     # File validation & local Multer config
│       ├── routes/
│       │   ├── admin.routes.ts
│       │   ├── auth.routes.ts
│       │   ├── bookmark.routes.ts
│       │   ├── category.routes.ts
│       │   ├── connection.routes.ts
│       │   ├── health.routes.ts
│       │   ├── notification.routes.ts
│       │   ├── peer.routes.ts
│       │   ├── profile.routes.ts
│       │   ├── report.routes.ts         # Resource & student report submission
│       │   ├── resource.routes.ts
│       │   └── stats.routes.ts
│       ├── services/
│       │   └── supabaseStorage.ts       # Server-only Supabase Storage helpers
│       └── utils/
│           ├── avatarHelper.ts          # Avatar validation, signed URLs & path checks
│           ├── jwt.ts                   # JWT sign & verify utilities
│           └── peerHelper.ts            # Public profile hydration helpers
├── Frontend/
│   ├── vercel.json                      # Frontend proxy (/api/(.*) -> backend/api/$1)
│   ├── *.html                           # 12 application pages
│   ├── assets/icons/logo.svg            # Brand icon
│   ├── css/                             # 9 modular & responsive stylesheets
│   └── js/                              # 12 modular frontend scripts
├── SeleniumTests/
│   ├── test_form.py                     # Practice form verification script
│   ├── test_peer_connect.py             # Core Peer Connect Selenium suite
│   ├── test_reporting.py                # Reporting UI & admin E2E suite
│   ├── TW_SL_REPORT_GUIDE.md            # Testing & lab report evidence guide
│   ├── UI_ss/                           # Captured UI screenshots (17 PNGs)
│   └── Terminal_ss/
│       └── terminal-evidence/           # Terminal verification screenshots & log
├── .gitignore                           # Root ignore rules
├── PROJECT_DEEP_DIVE.md                 # Full technical architecture reference
└── README.md                            # Project documentation
```

---

## 7. Database Overview (14 Tables)

Defined in [Database/schema.sql](Database/schema.sql):

| Table | Purpose |
| --- | --- |
| `users` | Core accounts (`id`, `full_name`, `email`, `password_hash`, `role`, `is_super_admin`, `is_active`) |
| `student_profiles` | Academic details (`usn`, `college`, `department`, `semester`, `academic_year`, `learning_goals`, `about`, `avatar_path`) |
| `skills` | Master catalog of programming languages and technical skills |
| `student_skills` | Many-to-many mapping between students and skills (`language` / `technical`) |
| `interests` | Master catalog of academic/technical interests |
| `student_interests` | Many-to-many mapping between students and interests |
| `student_projects` | Student portfolio projects (`title`, `description`, `tech_stack`, `project_url`) |
| `categories` | Resource categories (`name`, `icon`, `description`, `is_active`) |
| `resources` | Resource metadata, `visibility`, `status`, `downloads`, and `file_path` |
| `bookmarks` | Saved resources per student |
| `connections` | Peer connection requests and accepted connections (`pending`, `accepted`) |
| `reports` | Resource & student moderation reports (`report_type`, `reported_user_id`, `pending_dedup_key`, `uq_reports_pending_dedup`, statuses `Pending`, `Dismissed`, `Resolved (Removed)`, `Resolved (Blocked)`) |
| `notifications` | In-app notifications for connection and moderation events |
| `activities` | Student activity log entries |

---

## 8. Backend API Modules (`/api/v1`)

| Prefix | Route File | Purpose |
| --- | --- | --- |
| `/api/v1/health` | `health.routes.ts` | Server health (`GET /health`) and database check (`GET /health/db`) |
| `/api/v1/auth` | `auth.routes.ts` | Student registration (with optional `/register/avatar-upload-url`), login (Email/USN), logout, current user (`/me`) |
| `/api/v1/profiles` | `profile.routes.ts` | Own/public profile fetch, profile update, avatar upload/delete/view (`/me/avatar*`, `/:userId/avatar`), skills, interests, projects |
| `/api/v1/resources` | `resource.routes.ts` | Signed upload URL (`/upload-url`), upload confirm (`/confirm`), local upload (`POST /`), search/filter, `/mine`, details, preview, download, update, delete |
| `/api/v1/bookmarks` | `bookmark.routes.ts` | List, add, and remove bookmarks |
| `/api/v1/peers` | `peer.routes.ts` | Peer discovery with filters and skill/interest match suggestions |
| `/api/v1/connections` | `connection.routes.ts` | Send, list, accept, reject, and remove peer connections |
| `/api/v1/notifications` | `notification.routes.ts` | Fetch notifications and mark as read |
| `/api/v1/categories` | `category.routes.ts` | Public active categories listing |
| `/api/v1/reports` | `report.routes.ts` | Student-submitted resource and student moderation reports |
| `/api/v1/admin` | `admin.routes.ts` | Admin dashboard stats, student block/unblock, resource moderation, categories, reports, Super Admin management |
| `/api/v1/stats` | `stats.routes.ts` | Public aggregate counts for the landing page |

---

## 8.1 Reporting System (Frontend, API, Database & Admin Moderation)

### Frontend Reporting UI Placement
All reporting entry points open a shared **Report** modal (`#pp-report-modal` in `Frontend/js/main.js`) requiring a **Reason** (`Inappropriate content`, `Copyright violation`, `Incorrect or misleading information`, `Spam or duplicate resource`, `Broken or inaccessible resource`, or `Other`) and optional **Additional Details** (up to 1,000 characters). On successful submission, the modal closes and displays `"Report submitted for administrator review."`.

| Location | Visual Placement | Who Can See It |
| --- | --- | --- |
| **Resource Library Cards** (`Frontend/js/resources.js`) | Ghost **Report** button (`[data-report-resource]`) in `.resource-author-row` beside the upload date | Logged-in students viewing another user's resource (hidden for guests, admins, and own resources) |
| **Resource Preview Modal** (`Frontend/js/main.js`) | Left-aligned **Report Resource** button (`#pp-preview-report-btn`) in the preview modal footer | Logged-in students previewing another user's resource |
| **Student Profile Page** (`Frontend/js/profile.js`) | Outline **Report Student** button (`#report-student-btn`) in the profile header actions next to the `Skills Match` badge | Logged-in students viewing another student's profile (hidden on own profile, for guests, and for admins) |
| **Peer Details Modal** (`Frontend/js/peers.js`) | Left-aligned **Report Student** button (`#peer-modal-report-btn`) in `#peer-modal-footer` next to `Open Full Profile Page` | Logged-in students opening **View Details** for another student on `peer-connect.html` |

### Reporting & Admin Moderation API Endpoints

| Endpoint | Auth / Role | Validation & Rules | Responses |
| --- | --- | --- | --- |
| `POST /api/v1/reports/resources/:resourceId` | `requireAuth`, `requireRole('student')` | Positive integer `resourceId`; `reason` (5–500 chars), optional `details` (`<= 1000` chars); resource must be `Published`; uploader cannot report own resource; respects `Private` / `Department Only` visibility; prevents duplicate `Pending` reports | `201 Created`, `400`, `403`, `404`, `409 Conflict`, `500` |
| `POST /api/v1/reports/students/:userId` | `requireAuth`, `requireRole('student')` | Positive integer `userId`; cannot self-report; `reason` (5–500 chars), optional `details` (`<= 1000` chars); target must be an active (`is_active = 1`) student (admin accounts return `403`); prevents duplicate `Pending` reports | `201 Created`, `400`, `403`, `404`, `409 Conflict`, `500` |
| `GET /api/v1/admin/reports` | `requireAuth`, `requireRole('admin')` | Optional query filters: `type` (`resource` \| `student`) and `status` (`Pending`, `Dismissed`, `Resolved (Removed)`, `Resolved (Blocked)`) | `200 OK` (`count`, `reports`), `500` |
| `GET /api/v1/admin/reports/:reportId` | `requireAuth`, `requireRole('admin')` | Positive integer `reportId` | `200 OK` (`report`), `400`, `404`, `500` |
| `PUT /api/v1/admin/reports/:reportId` | `requireAuth`, `requireRole('admin')` | Body `{ status }`: `'Dismissed'`, `'Resolved (Removed)'` (resource reports only), or `'Resolved (Blocked)'` (student reports only). Locks report row (`FOR UPDATE`); rejects already-resolved reports (`409`); blocks only active `student` accounts (`403` for admins, `400` for self) | `200 OK`, `400`, `403`, `404`, `409 Conflict`, `500` |

### Database Schema & Concurrency-Safe Migration
- **`reports` Table (`Database/schema.sql`):**
  - `report_type ENUM('resource', 'student') NOT NULL DEFAULT 'resource'`
  - `reported_user_id INT UNSIGNED NULL` (FK to `users.id` `ON DELETE SET NULL`) and nullable `resource_title`
  - `status ENUM('Pending', 'Dismissed', 'Resolved (Removed)', 'Resolved (Blocked)') NOT NULL DEFAULT 'Pending'`
  - `pending_dedup_key VARCHAR(100) GENERATED ALWAYS AS (...) VIRTUAL` + `UNIQUE KEY uq_reports_pending_dedup (pending_dedup_key)`: encodes `<report_type>:<target_id>:<reported_by>` only when `status = 'Pending'` and both `reported_by` and the target ID are non-null, and evaluates to `NULL` otherwise. This guarantees at most one `Pending` report per `(reporter, type, target)` even under concurrent requests, while allowing multiple reporters and re-reporting after resolution.
- **Migration (`npm run db:migrate-reports` -> `Backend/src/database/migrateReports.ts`):**
  - Idempotent across repeat runs and partial states (checks columns, indexes, and foreign keys in `INFORMATION_SCHEMA`).
  - Never deletes or modifies existing reports; if existing duplicate `Pending` rows are found before adding `uq_reports_pending_dedup`, it aborts with a clear diagnostic listing the conflicting report IDs.

### Admin Moderation Workflow (`Frontend/js/admin.js`)
In the **Reports** tab of `admin.html`, administrators can:
- Filter reports by **All**, **Resource Reports**, or **Student Reports**.
- Click **Details** to inspect the target, reporter, reason, and status.
- **Dismiss** any `Pending` report without modifying the target resource or student account (`status = 'Dismissed'`).
- **Remove Resource** on a `Pending` resource report to set the resource's status to `'Removed'` and mark the report `'Resolved (Removed)'`.
- **Block Student** on a `Pending` student report (with confirmation) to deactivate the student account (`is_active = FALSE`) and mark the report `'Resolved (Blocked)'` (admin accounts cannot be blocked).

---

## 9. Local Setup Instructions

### Prerequisites
- **Node.js** (v18+ recommended) and **npm**
- **MySQL** (8.0+ / 9.x) or a **TiDB Cloud** cluster with database `peer_portal`
- A **Supabase** project with a private storage bucket (`peer-connect-resources`)
- **Git**

### 1. Configure Backend Environment Variables

```bash
cd Backend
cp .env.example .env
```

Edit `Backend/.env` with your own local or cloud credentials (never commit `.env`):

```env
PORT=5000
NODE_ENV=development
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_database_password
DB_NAME=peer_portal
# Set DB_SSL=true for cloud MySQL providers requiring TLS (e.g., TiDB Cloud)
DB_SSL=false
CLIENT_ORIGIN=http://localhost:5500

# Authentication (JWT)
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=7d

# Protected Main Administrator Account (used by npm run admin:init)
ADMIN_NAME=Peer Portal Admin
ADMIN_EMAIL=admin@peerportal.edu
ADMIN_PASSWORD=your_strong_admin_password

# Supabase Storage (private bucket for uploaded resources)
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SECRET_KEY=your-supabase-secret-key
SUPABASE_BUCKET=peer-connect-resources
```

### 2. Install Dependencies & Initialize the Database

From `Backend/`:

```bash
npm install
npm run db:init
npm run categories:init
npm run admin:init
npm run db:migrate-super-admin
npm run db:migrate-reports
```

> **Existing MySQL/TiDB Installations:** If your database was initialized before the reporting update, run `npm run db:migrate-reports` from `Backend/` to safely add the reporting columns, indexes, and `uq_reports_pending_dedup` constraint without affecting existing records.

### 3. Run the Backend

Development mode (`tsx watch`):

```bash
cd Backend
npm run dev
```

Production build & start:

```bash
cd Backend
npm run build
npm start
```

### 4. Run the Frontend

Serve `Frontend/` locally (for example on `http://localhost:5500` using VS Code Live Server or Python):

```bash
cd Frontend
python -m http.server 5500
```

Open `http://localhost:5500` in your browser.

---

## 10. File Upload Rules & Security Measures

- **Upload Limits & Formats:** Maximum **10 MB** per file; supported formats are `PDF`, `DOC`, `DOCX`, `PPT`, and `PPTX`.
- **Private Storage:** Supabase bucket `peer-connect-resources` remains private; files are accessed only via server-issued, time-limited signed URLs after `requireAuth` and `checkResourceAccess` checks pass.
- **Authentication & Rate Limiting:** Passwords are hashed with `bcrypt`; JWTs are stored in `HttpOnly; SameSite=Lax` cookies (`Secure=true` in production); `POST /api/v1/auth/login` (10 failed attempts / 15 min) and `POST /api/v1/auth/register` (10 attempts / hour) are rate-limited.
- **SQL & Input Safety:** All database queries use parameterized `mysql2/promise` placeholders; resource ownership, user active status (`is_active`), and admin/Super Admin privileges are enforced on the server.

---

## 11. Verification Commands

```bash
# Backend TypeScript typecheck & production build
cd Backend
npm run typecheck
npm run build

# Verify backend & database health
curl http://localhost:5000/api/v1/health/db
```

```powershell
# Frontend JavaScript syntax check (PowerShell)
Get-ChildItem -Path "Frontend\js\*.js" | ForEach-Object { node --check $_.FullName }
```

---

## 12. Screenshots & Verification Evidence

Reporting workflow UI screenshots (captured using controlled demo test accounts) are stored in [`SeleniumTests/UI_ss/`](SeleniumTests/UI_ss/):
- [`resource-report-button.png`](SeleniumTests/UI_ss/resource-report-button.png) — Resource Library card **Report** button
- [`resource-report-modal.png`](SeleniumTests/UI_ss/resource-report-modal.png) — Shared reporting modal with reason and optional details
- [`student-report-button.png`](SeleniumTests/UI_ss/student-report-button.png) — Student Profile **Report Student** button
- [`peer-details-report-button.png`](SeleniumTests/UI_ss/peer-details-report-button.png) — Peer Details modal **Report Student** action
- [`admin-reports-dashboard.png`](SeleniumTests/UI_ss/admin-reports-dashboard.png) — Admin Reports tab showing resource and student reports
- [`admin-report-details.png`](SeleniumTests/UI_ss/admin-report-details.png) — Admin report details and moderation actions

Terminal verification screenshots and the raw execution log are stored in [`SeleniumTests/Terminal_ss/terminal-evidence/`](SeleniumTests/Terminal_ss/terminal-evidence/) (including [`selenium-test-results.txt`](SeleniumTests/Terminal_ss/terminal-evidence/selenium-test-results.txt)).

---

## 13. Current Limitations & Future Improvements

### Current Limitations
- Password reset / forgot-password email delivery is not implemented (no SMTP integration).
- Real-time peer chat/messaging is not included; peer collaboration uses profile discovery and connection requests.

### Future Improvements
- Real-time study group messaging and resource comments/ratings.
- Email verification and token-based password recovery.
- Resource pagination and expanded moderation audit history.

---

## 14. Team Members & Contributors

Peer Connect was developed collaboratively by the following four-member team:

| Sl. No. | Roll No. | Name | USN | Scrum Role |
| --- | --- | --- | --- | --- |
| 1 | 650 | Raksha Patil | 01FE25BCS408 | Scrum Master / Frontend Developer |
| 2 | 646 | Ritesh Kumar | 01FE25BCS402 | Frontend Developer |
| 3 | 664 | Vedant Kadlaskar | 01FE25BCS424 | Backend Developer / QA Engineer |
| 4 | 658 | Kolli Sai Siddu | 01FE25BCS418 | Backend Developer / Lead Developer |
