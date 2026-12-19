# TW and SL Report — Testing & Update Guide (Peer Connect)

This guide contains everything needed to complete **Expt. 5 (Testing)** and update **Expts. 1–4** in your **Term Work and Self-Learning (TW & SL) Report** based on the latest pulled Peer Connect codebase (`6660bab`) and executed Selenium WebDriver tests.

---

## 1. Report Format Checklist (From TW & SL Sheet)

| Expt. No | Topic | Submission Type | What to Include / Update |
| --- | --- | --- | --- |
| **1** | **Requirement Analysis** | Softcopy | Functional & Non-Functional Requirements including **Profile Avatar Upload** and **Page Loading Screen** (`loader.js`/`loader.css`), TiDB Cloud DB, and Supabase Storage (10 MB limit). |
| **2** | **Sprint Planning** | Softcopy | Sprint goals, User Stories with Story Points & Acceptance Criteria, Sprint Roles & Velocity (aligned with all 4 team members). |
| **3** | **System Modelling** | **Handwritten** | Use Case, Activity, State Transition, and Sequence Diagrams (include the 3-step Supabase signed upload sequence and Authentication sequence). |
| **4** | **System Architecture** | Softcopy | Selected architecture (Same-Origin Vercel Proxy + Express/TS + TiDB Cloud + Supabase Storage) + 2 alternatives (e.g., Monolithic local server with local disk, or Separate-origin API with `SameSite=None` cookies). |
| **5** | **Testing** | **Handwritten** | TDD test cases, Functional/UI/Performance test cases, Equivalence Partitioning & Boundary Value Analysis, **plus executed Selenium scripts, terminal output, and Chrome screenshots**. |

---

## 2. Executed Selenium WebDriver Evidence (Actual Runs)

### A. Practice Form Test (`SeleniumTests/test_form.py`)
- **Command Run:** `SeleniumTests\.venv\Scripts\python.exe SeleniumTests\test_form.py`
- **Input Used:** `"Prathamesh"`
- **Terminal Output:**
  ```text
  TEST PASSED: Form submitted and success message verified.
  ```
- **Screenshot Saved:** `SeleniumTests/screenshots/practice_form_result.png`

### B. Peer Connect Automated Test Suite (`SeleniumTests/test_peer_connect.py`)
- **Target URL:** `https://peerconnect-pi.vercel.app`
- **Command Run:** `SeleniumTests\.venv\Scripts\python.exe SeleniumTests\test_peer_connect.py` (with `PEER_DEMO_USN` and `PEER_DEMO_PASS` supplied via runtime environment variables only—never stored in source code or logs)
- **Actual Terminal Output:**
  ```text
  Running Peer Connect Selenium Tests against: https://peerconnect-pi.vercel.app
  PASS [TC-01]: Landing page loaded in 1165 ms (Title: Peer Portal — Learn Together. Share Knowledge. Grow Together.)
  PASS [TC-02]: Unauthenticated guest redirected from dashboard.html to login.html
  PASS [TC-03]: Login empty-input validation verified -> 'Please enter your registered Email or USN.'
  PASS [TC-04a]: Invalid legacy USN rejected -> 'Invalid USN format. Example: 01FE25BCS022'
  PASS [TC-04b]: Valid USN '01FE25BCS022' accepted by frontend validation
  PASS [TC-05]: Resource Library search & filter rendered -> 'Showing 0 resources'
  PASS [TC-06]: Mobile responsive check (390x844) passed with zero horizontal overflow
  PASS [TC-07]: Demo login succeeded & Dashboard rendered
  PASS [TC-08]: Loading screen observed (#pp-page-loader) & Profile page rendered
  PASS [TC-09]: Existing avatar preserved; invalid avatar file rejected by validation
  PASS [TC-10a]: Resource uploaded via Supabase signed URL & redirected to resources.html
  PASS [TC-10b]: Temporary test resource deleted cleanly from My Uploads
  ALL PEER CONNECT SELENIUM TESTS PASSED.
  ```
- **Screenshots Saved in `SeleniumTests/screenshots/` (each captured after a 10-second render wait):**
  - `01_landing_page.png`
  - `02_login_validation.png`
  - `03_signup_usn_validation.png`
  - `04_resources_library.png`
  - `05_mobile_responsive.png`
  - `06_dashboard_authenticated.png`
  - `07_loading_screen.png`
  - `08_profile_page.png`
  - `09_avatar_validation.png`
  - `10_resource_uploaded.png`

---

## 3. Ready-to-Write Test Cases for Expt. 5 (Handwritten)

### 3.1 TDD (Test-Driven Development) Test Cases
| Test ID | Feature | Red (Initial Failing Test) | Green (Implementation Pass) | Status |
| --- | --- | --- | --- | --- |
| TDD-01 | USN Validation | `isValidUSN("01FE25BCS022")` failed against old `1RV` 1-digit prefix regex. | Updated `auth.js` to `S.isValidUSN()` using `^[0-9]{2}[A-Z]{2}[0-9]{2}[A-Z]{3}[0-9]{3}$`. | **PASS** |
| TDD-02 | Duplicate Bookmark | Second `POST /api/v1/bookmarks/:id` could fail with unhandled SQL PK error. | Added explicit check returning HTTP `409 Conflict`. | **PASS** |
| TDD-03 | Concurrent Accept | Concurrent `PUT /connections/:id/accept` risked duplicate notifications. | Added conditional `UPDATE ... WHERE status='pending'` + `affectedRows` check. | **PASS** |
| TDD-04 | Auth Rate Limiting | Repeated failed logins had no request cap. | Added `loginRateLimiter` (`10` failed attempts / 15 min → HTTP `429`). | **PASS** |

### 3.2 Functional, UI & Performance Test Cases
| Test ID | Category | Test Case Description | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- |
| FT-01 | Functional | Open `dashboard.html` without logging in | Redirect to `login.html` | Redirected to `login.html?redirect=dashboard.html` | **PASS** |
| FT-02 | Functional | Submit empty login form on `login.html` | Display `#login-identifier-error` | `'Please enter your registered Email or USN.'` | **PASS** |
| FT-03 | Functional | Enter invalid USN `1RV22CS014` on `signup.html` | Display `#err-usn` error | `'Invalid USN format. Example: 01FE25BCS022'` | **PASS** |
| FT-04 | Functional | Enter valid USN `01FE25BCS022` on `signup.html` | `#err-usn` error cleared | `#err-usn` empty (accepted) | **PASS** |
| FT-05 | Functional | Search `"Operating"` in `resources.html` | Resource grid updates cleanly | `'Showing 0 resources'` | **PASS** |
| FT-06 | Functional | Log in with demo account on `login.html` | Authenticate & redirect to `dashboard.html` | Authenticated & Dashboard rendered | **PASS** |
| FT-07 | Functional | Navigate to `profile.html` as logged-in user | Profile details & avatar controls render | Profile & `#prof-avatar-controls` rendered | **PASS** |
| FT-08 | Functional | Test invalid file on `#profile-avatar-input` | Reject non-image file without overwriting avatar | Existing avatar preserved; invalid file rejected | **PASS** |
| FT-09 | Functional | Upload temporary PDF on `upload-resource.html` & delete from `my-uploads.html` | Signed upload succeeds, redirects to `resources.html`, and deletes cleanly | Uploaded via Supabase signed URL & deleted cleanly (`TC-10a` / `TC-10b`) | **PASS** |
| UI-01 | UI | Verify `.auth-panel-copy` intro on `signup.html` | Visible on initial load without scrolling | Intro heading `is_displayed() == True` | **PASS** |
| UI-02 | UI | Resize `index.html` to `390x844` mobile | Zero horizontal overflow (`scrollWidth <= innerWidth`) | `overflow == False` | **PASS** |
| UI-03 | UI | Page transition loading screen (`loader.js`) | `#pp-page-loader` appears & clears cleanly | `#pp-page-loader` observed & cleared | **PASS** |
| PF-01 | Performance | Measure landing page load on Vercel | Loads within acceptable web threshold | Loaded in `1077–6593 ms` (cold/warm) | **PASS** |
| PF-02 | Performance | `/api/v1/health/db` TiDB connectivity | Returns HTTP `200` `connected` | Verified `200 OK` | **PASS** |

### 3.3 Equivalence Partitioning & Boundary Value Analysis (BVA)

1. **Resource Upload File Size (Limit: 10 MB = `10,485,760` bytes)**
   - **Equivalence Partitions:**
     - Invalid Partition 1: `size <= 0 bytes` (Empty file → Rejected `400`)
     - Valid Partition: `1 byte <= size <= 10,485,760 bytes` (Accepted)
     - Invalid Partition 2: `size > 10,485,760 bytes` (Oversized → Rejected `413`)
   - **Boundary Values:** `0 B` (Fail), `1 B` (Pass), `10,485,760 B` / `10 MB` (Pass), `10,485,761 B` / `11 MB` (Fail `413`).

2. **Academic Semester (`1` to `8`)**
   - **Equivalence Partitions:** `< 1` (Invalid), `1–8` (Valid), `> 8` (Invalid).
   - **Boundary Values:** `0` (Fail), `1` (Pass), `8` (Pass), `9` (Fail `400`).

3. **Resource Title Length (`4` to `200` characters)**
   - **Equivalence Partitions:** `< 4` chars (Invalid), `4–200` chars (Valid), `> 200` chars (Invalid).
   - **Boundary Values:** `3` chars (Fail), `4` chars (Pass), `200` chars (Pass), `201` chars (Fail).

4. **Account Password Length (Minimum `6` characters)**
   - **Boundary Values:** `5` chars (Fail `400`), `6` chars (Pass), `7` chars (Pass).

---

## 4. Short Viva Questions & Answers (From Selenium Practical Guide)

1. **What is Selenium used for?**
   Selenium is an open-source browser automation tool used for functional and end-to-end testing of web applications by automating real browser actions (opening URLs, typing text, clicking buttons, and verifying outputs).
2. **What is the role of WebDriver?**
   WebDriver acts as the bridge between our Python test script and the Chrome browser, translating Python commands (`get()`, `find_element()`, `click()`) into native browser actions.
3. **What is the difference between `find_element()` and `click()`?**
   `find_element()` locates and returns a DOM element on the webpage using a locator (`By.ID`, `By.NAME`, `By.CSS_SELECTOR`), whereas `click()` triggers a mouse click event on that located element.
4. **Why do we use `assert` in a test script?**
   `assert` checks whether the actual output matches the expected output; if the condition is `False`, Python raises an `AssertionError` so the test fails instead of falsely printing `TEST PASSED`.
5. **Why is `driver.quit()` placed in a `finally` block?**
   Placing `driver.quit()` inside `finally` guarantees that the Chrome browser and WebDriver session close properly even if an error or assertion failure happens during the test.
