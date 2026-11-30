# Peer Portal — Student Academic Resource Sharing & Collaboration Platform

> **Tagline:** *“Learn Together. Share Knowledge. Grow Together.”*

Peer Portal is a complete multi-page frontend web application built with **HTML5, CSS3, Vanilla JavaScript, Font Awesome Icons, and Google Fonts**. It addresses fragmented campus study materials and limited peer discovery by unifying an organized Academic Resource Hub with a skill-matched Peer Connect community.

## Implemented Pages

| Page | File | Purpose |
| --- | --- | --- |
| Home Page | `index.html` | Landing page with hero preview, platform stats, 6 resource categories, sample peer cards, workflow, and footer |
| Login | `login.html` | Student authentication via Email or USN with validation, password toggle, demo reset modal, and quick-fill credentials |
| Student Registration | `signup.html` | Multi-section signup with configurable USN validation, avatar upload, academic details, and multi-select skill chips |
| Student Dashboard | `dashboard.html` | Sidebar + topbar workspace with KPIs, recent resources, skill-matched peer recommendations, quick actions, and activity feed |
| Academic Resources | `resources.html` | Live search, 5 filters (department, semester, subject, type, upload date), sorting, bookmarks, preview modal, and downloads |
| Upload Resource | `upload-resource.html` | Drag-and-drop file uploader (PDF, DOC, DOCX, PPT, PPTX) backed by IndexedDB binary storage + localStorage metadata |
| Peer Connect | `peer-connect.html` | Student discovery with multi-filters, quick skill chips, transparent `Skills Match %`, detailed profile modal, and connection requests |
| Student Profile | `profile.html` | View own or peer profiles (`?id=...`), edit profile/skills/interests/goals, add projects, and view accepted connections |
| My Bookmarks | `bookmarks.html` | View, preview, download, and manage saved academic resources |
| My Uploads | `my-uploads.html` | Manage own uploaded resources with View, Edit, and Delete (with confirmation dialog) |
| Admin Dashboard | `admin.html` | Separate mock admin console to inspect students, moderate resources, manage categories, and resolve reports |
| About Project | `about.html` | Problem statement, 6 project objectives, and solution architecture |

## Folder Structure

```text
├── index.html
├── login.html
├── signup.html
├── dashboard.html
├── resources.html
├── upload-resource.html
├── peer-connect.html
├── profile.html
├── bookmarks.html
├── my-uploads.html
├── admin.html
├── about.html
├── css/
│   ├── style.css
│   ├── auth.css
│   ├── dashboard.css
│   ├── resources.css
│   ├── peers.css
│   ├── profile.css
│   ├── admin.css
│   └── responsive.css
├── js/
│   ├── storage.js
│   ├── main.js
│   ├── auth.js
│   ├── dashboard.js
│   ├── resources.js
│   ├── upload.js
│   ├── peers.js
│   ├── profile.js
│   ├── bookmarks.js
│   ├── my-uploads.js
│   └── admin.js
├── assets/
│   ├── icons/logo.svg
│   ├── images/
│   └── avatars/
└── README.md
```

## Demo Credentials

- **Demo Student**: `aarav@peerportal.edu` (or USN `1RV22CS014`) / `Student@123`
- **Demo Admin** (`admin.html`): `admin@peerportal.edu` / `Admin@123`

## How to Run

1. **Using VS Code Live Server**: Open this folder in VS Code, right-click `index.html`, and select **Open with Live Server**.
2. **Using Python HTTP Server**:
   ```bash
   python3 -m http.server 5500
   ```
   Then open `http://localhost:5500` in your browser.

## Architecture & Future Backend Notes

- **Demonstration Persistence**: Metadata (students, sessions, resources, bookmarks, connection requests, notifications, categories, reports) is stored in `localStorage`, while uploaded binary files are stored in `IndexedDB` (`PeerPortalFileVault`).
- **Security Disclaimer**: Client-side `localStorage` authentication is strictly for academic project demonstration and does not replace server-side password hashing or session tokens.
- **Future Node.js + Express + MySQL Integration**: All persistence logic is centralized in `js/storage.js` with `API_INTEGRATION_CONFIG` endpoints documented for migrating to a REST API.
