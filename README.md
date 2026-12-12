# Peer Connect (Peer Portal)

> **Learn Together. Share Knowledge. Grow Together.**

Peer Connect (branded as **Peer Portal** in the UI) is a full-stack academic resource sharing and peer collaboration platform built for college students. It combines a structured academic resource library with skill- and interest-based peer discovery, connection management, notifications, and role-based administrative moderation.

---

## 1. Project Overview

Students frequently rely on scattered chat groups and unindexed drives to share lecture notes, question papers, and lab manuals, while struggling to find classmates with complementary technical skills for projects and hackathons. Peer Connect centralizes verified academic resources and structured student profiles into a single web application backed by a TypeScript/Express REST API and a relational MySQL database.

---

## 2. Problem Statement

- Academic materials (notes, previous-year question papers, tutorials, lab records) are fragmented across informal messaging channels with no department, semester, or subject indexing.
- Students lack a dedicated campus directory to discover peers by branch, semester, programming languages, technical skills, and learning goals.
- Informal resource sharing lacks moderation, reporting, visibility controls, and download tracking.

---

## 3. Objectives

1. Provide a centralized, searchable, and filterable Academic Resource Library scoped by department, semester, subject, category, and visibility.
2. Enable students to upload, preview (PDF), download, bookmark, edit, and manage their own study materials safely.
3. Build structured student profiles showcasing academic metadata, programming languages, technical skills, interests, and projects.
4. Offer transparent skill- and interest-based peer discovery, suggested matches, and mutual connection requests.
5. Enforce secure server-side authentication, authorization, and role-based moderation for Administrators and a protected Super Admin.

---

## 4. Main Features

- **Authentication & Session Security:** Student registration with USN format validation, login via email or USN, HTTP-only cookie JWT sessions, and browser back-forward cache (`pageshow`) protection on protected pages.
- **Student Profiles:** Editable personal/academic profile, skills, interests, and CRUD management for student projects.
- **Academic Resource Library:** Live search, multi-filter discovery (department, semester, subject, category, date range, sort), PDF inline preview, tracked file downloads, and personal bookmarks.
- **My Uploads:** Manage personal uploads, edit metadata, and delete owned resources.
- **Peer Connect & Notifications:** Searchable student directory, backend-computed peer suggestions, incoming/outgoing connection requests (send, accept, reject, remove), and unread notification tracking.
- **Admin & Super Admin Console:** Overview statistics, student account block/unblock, resource moderation (approve/reject), category CRUD, report resolution, and Super Admin-only administrator promotion/demotion.

---

## 5. User Roles

| Role | Access & Capabilities |
| --- | --- |
| **Guest** | View landing page (`index.html`), public platform statistics, About page (`about.html`), and public resources in read-only browse mode. Cannot view student profiles, download/preview protected resources, upload, bookmark, or connect with peers. |
| **Student** | Full access to Student Dashboard, Resource Library, Upload Resource, My Uploads, Bookmarks, Peer Connect, Notifications, and own Profile management. |
| **Administrator** | Access Admin Console (`admin.html`) to view dashboard metrics, block/unblock student accounts, approve/reject pending resources, manage categories, and resolve/dismiss reports. |
| **Super Admin** | Designated project-owner administrator (`is_super_admin = true`) with all Admin capabilities plus exclusive permission to promote students to Admin or demote existing Admins. |

---

## 6. Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript, Font Awesome 6, Google Fonts (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`)
- **Backend:** Node.js, Express.js, TypeScript
- **Database:** MySQL (`mysql2/promise`)
- **Security & Auth:** `bcrypt` password hashing, `jsonwebtoken` (JWT) stored in HTTP-only cookies, `cookie-parser`, `helmet`, `cors`
- **File Uploads:** `multer` with local disk storage (`Backend/uploads/resources/`)

---

## 7. System Architecture & Request Flow

1. **Static Frontend (`Frontend/`):** Multi-page HTML/CSS/JS application served on `http://localhost:5500` during development.
2. **API Client (`Frontend/js/storage.js`):** Sends asynchronous `fetch()` requests with `credentials: 'include'` to `http://localhost:5000/api/v1`.
3. **Express API (`Backend/src/app.ts`):** Validates CORS origins, parses JSON and cookies, enforces Helmet security headers, routes requests to `/api/v1/*` handlers, and handles Multer/application errors centrally.
4. **Auth & Role Middleware (`Backend/src/middleware/auth.middleware.ts`):** Verifies the HTTP-only JWT cookie (`requireAuth`, `optionalAuth`, `requireRole('admin')`, `requireSuperAdmin`) and checks `users.is_active` in MySQL.
5. **MySQL Database (`Database/schema.sql`):** Stores all relational records via parameterized `mysql2/promise` queries.

---

## 8. Project Directory Structure

```text
Peer_Connect/
├── Database/
│   └── schema.sql                  # Normalized MySQL schema (14 tables)
├── Backend/
│   ├── .env.example                # Environment variable template
│   ├── .gitignore                  # Backend ignore rules
│   ├── package.json                # Dependencies and npm scripts
│   ├── package-lock.json
│   ├── tsconfig.json               # TypeScript configuration
│   └── src/
│       ├── app.ts                  # Express app, middleware, route mounting
│       ├── server.ts               # HTTP server bootstrap
│       ├── config/
│       │   └── db.ts               # MySQL connection pool
│       ├── database/
│       │   ├── initSchema.ts       # Executes Database/schema.sql
│       │   ├── initCategories.ts   # Seeds default resource categories
│       │   ├── initAdmin.ts        # Initializes protected Super Admin
│       │   └── migrateSuperAdmin.ts# Idempotent Super Admin migration
│       ├── middleware/
│       │   ├── auth.middleware.ts  # JWT & role verification
│       │   └── upload.middleware.ts# Multer disk storage & file validation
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
│       │   ├── resource.routes.ts
│       │   └── stats.routes.ts
│       └── utils/
│           ├── jwt.ts
│           └── peerHelper.ts
├── Frontend/
│   ├── *.html                      # 12 application pages
│   ├── assets/icons/logo.svg       # Brand icon
│   ├── css/                        # 8 modular & responsive stylesheets
│   └── js/                         # 11 modular frontend scripts
├── .gitignore                      # Root ignore rules
└── README.md                       # Project documentation
```

---

## 9. Database Overview

The MySQL schema in `Database/schema.sql` defines **14 normalized tables**:

| Table | Purpose |
| --- | --- |
| `users` | Core accounts (`id`, `full_name`, `usn`, `email`, `password_hash`, `role`, `is_super_admin`, `is_active`) |
| `student_profiles` | Extended academic details (`college`, `department`, `semester`, `academic_year`, `about`, `learning_goals`) |
| `skills` | Master catalog of programming languages and technical skills |
| `student_skills` | Many-to-many mapping between students and skills (`category`: `language` / `technical`) |
| `interests` | Master catalog of academic/technical interests |
| `student_interests` | Many-to-many mapping between students and interests |
| `student_projects` | Student portfolio projects (`title`, `description`, `tech_stack`, `project_url`) |
| `categories` | Resource categories (`name`, `icon`, `description`, `is_active`) |
| `resources` | Uploaded study materials, metadata, `visibility`, `status`, `download_count`, and `file_path` |
| `bookmarks` | Saved resources per student |
| `connections` | Peer connection requests and accepted relationships (`Pending`, `Accepted`, `Rejected`) |
| `reports` | Resource moderation reports (`Pending`, `Resolved`, `Dismissed`) |
| `notifications` | In-app notifications for connection and moderation events |
| `activities` | Activity log entries |

---

## 10. Backend API Modules (`/api/v1`)

| Prefix | Route File | Purpose |
| --- | --- | --- |
| `/api/v1/health` | `health.routes.ts` | Server health and MySQL connectivity verification |
| `/api/v1/auth` | `auth.routes.ts` | Register, login (email/USN), logout, current user (`/me`) |
| `/api/v1/profiles` | `profile.routes.ts` | Own/public profile fetch, profile update, skills, interests, projects |
| `/api/v1/resources` | `resource.routes.ts` | Search/filter, upload (`POST`), my uploads (`/mine`), details, preview, download, update, delete |
| `/api/v1/bookmarks` | `bookmark.routes.ts` | List, add, and remove bookmarks |
| `/api/v1/peers` | `peer.routes.ts` | Discover peers with filters and skill/interest suggestions |
| `/api/v1/connections` | `connection.routes.ts` | Send, list, accept, reject, and remove peer connections |
| `/api/v1/notifications` | `notification.routes.ts` | Fetch notifications and mark as read |
| `/api/v1/categories` | `category.routes.ts` | Public active categories listing |
| `/api/v1/admin` | `admin.routes.ts` | Admin dashboard stats, student block/unblock, resource moderation, categories, reports, Super Admin management |
| `/api/v1/stats` | `stats.routes.ts` | Public aggregate landing page counts |

---

## 11. Frontend Pages

| Page | File | Purpose |
| --- | --- | --- |
| Landing Page | `Frontend/index.html` | Public overview, live platform stats, categories, and workflow |
| About Page | `Frontend/about.html` | Problem statement, objectives, and architecture overview |
| Login | `Frontend/login.html` | Student login via Email or USN |
| Sign Up | `Frontend/signup.html` | Student registration with USN validation and skill selection |
| Dashboard | `Frontend/dashboard.html` | Authenticated student workspace overview, KPIs, and quick actions |
| Academic Resources | `Frontend/resources.html` | Browse, search, filter, preview, download, and bookmark resources |
| Upload Resource | `Frontend/upload-resource.html` | Multipart resource upload with metadata and visibility controls |
| My Uploads | `Frontend/my-uploads.html` | View, edit metadata, and delete own uploaded resources |
| My Bookmarks | `Frontend/bookmarks.html` | Manage saved academic resources |
| Peer Connect | `Frontend/peer-connect.html` | Discover peers, view match suggestions, and manage connections |
| Student Profile | `Frontend/profile.html` | View/edit own profile or inspect another student's public profile |
| Admin Console | `Frontend/admin.html` | Admin login gate, moderation console, and Super Admin management |

---

## 12. Prerequisites

- **Node.js** (v18+ recommended) and **npm**
- **MySQL** (8.0+ / 9.x) with an empty database named `peer_portal`
- **Git**

---

## 13. Local Setup Instructions

### 1. Clone and configure environment variables

```bash
cd Backend
cp .env.example .env
```

Edit `Backend/.env` and set your local MySQL credentials, a strong `JWT_SECRET`, and the initial administrator credentials:

```env
PORT=5000
NODE_ENV=development
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=peer_portal
CLIENT_ORIGIN=http://localhost:5500

JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=7d

ADMIN_NAME=Peer Portal Admin
ADMIN_EMAIL=admin@peerportal.edu
ADMIN_PASSWORD=your_strong_admin_password
```

### 2. Install backend dependencies & initialize the database

Make sure MySQL is running and the `peer_portal` database exists (`CREATE DATABASE IF NOT EXISTS peer_portal;`), then run from `Backend/`:

```bash
npm install
npm run db:init
npm run categories:init
npm run admin:init
npm run db:migrate-super-admin
```

### 3. Run the Backend

Development mode (auto-reload with `tsx`):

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

Serve the `Frontend/` folder on `http://localhost:5500` (for example using VS Code Live Server or Python):

```bash
cd Frontend
python -m http.server 5500
```

Then open `http://localhost:5500` in your browser.

---

## 14. File Upload Rules

- **Maximum file size:** **10 MB** (enforced both on the frontend and by Multer on the backend).
- **Supported formats:** `PDF`, `DOC`, `DOCX`, `PPT`, `PPTX`.
- **Local storage:** Files are stored in `Backend/uploads/resources/` with randomized filenames; internal server paths are never exposed in API responses.
- **Preview vs. Download:** PDFs support inline preview (`GET /api/v1/resources/:id/preview`); non-PDF formats return HTTP `415` on preview and are downloaded via `GET /api/v1/resources/:id/download`.

---

## 15. Authentication & Security Measures

- Passwords are hashed with **bcrypt**; plaintext passwords are never stored or returned.
- Sessions use **JWT** tokens stored in **HTTP-only cookies** (`credentials: 'include'`).
- All SQL queries use **parameterized `mysql2` placeholders** to prevent SQL injection.
- **Role enforcement:** Public registration always creates `student` accounts. Admin endpoints require `requireAuth` + `requireRole('admin')`; admin promotion/demotion requires `requireSuperAdmin`.
- **Ownership & visibility checks:** Resource updates, deletions, previews, and downloads verify ownership and visibility (`Public`, `Department Only`, `Private`) on the backend.

---

## 16. Testing & Verification

Run from the repository root / `Backend/`:

```bash
# Backend TypeScript check & production build
cd Backend
npm run typecheck
npm run build

# Verify server & MySQL health (while backend is running)
curl http://localhost:5000/api/v1/health/db
```

For frontend syntax verification (PowerShell):

```powershell
Get-ChildItem -Path "Frontend\js\*.js" | ForEach-Object { node --check $_.FullName }
```

---

## 17. Deployment Considerations

- **Persistent File Storage:** Local disk storage (`Backend/uploads/resources/`) is suitable for local development and single-server VMs. Cloud/container platforms with ephemeral filesystems (e.g., Render, Heroku, Cloud Run) require persistent volumes or object storage (such as S3 or GCS) for uploaded files.
- **Frontend & Backend Separation:** If deploying frontend and backend on different origins, configure `CLIENT_ORIGIN` in the backend environment, update `API_INTEGRATION_CONFIG.baseUrl` in `Frontend/js/storage.js` to point to the production HTTPS API URL, and set `NODE_ENV=production` so secure cookie attributes apply properly.
- **Secrets:** Never commit `Backend/.env` or `Backend/uploads/` to version control.

---

## 18. Current Limitations & Future Improvements

### Current Limitations
- Profile avatar images selected during signup are not persisted on the backend.
- Password reset / forgot-password email delivery is not implemented (no SMTP integration).
- Real-time peer chat/messaging is not included; peer collaboration is limited to profile discovery and connection requests.

### Future Improvements
- Cloud object storage integration (S3 / Google Cloud Storage) for uploaded study materials.
- Email verification and token-based password recovery.
- Real-time study group messaging and resource commenting/ratings.
