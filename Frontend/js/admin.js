/**
 * ============================================================================
 * PEER PORTAL — ADMIN DASHBOARD CONTROLLER (admin.js)
 * ============================================================================
 * Connected to backend /api/v1/admin/* APIs.
 * Supports Overview, Student Management (Block/Unblock), Resource Moderation,
 * Category CRUD, Report Management, and Super Admin Role Management.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', () => {
    const gate = document.getElementById('admin-gate');
    const shell = document.getElementById('admin-shell');
    const loginForm = document.getElementById('admin-login-form');
    const tabContent = document.getElementById('admin-tab-content');
    const sidebar = document.getElementById('admin-sidebar');
    const overlay = document.getElementById('admin-sidebar-overlay');
    const adminNavBtn = document.getElementById('admin-nav-admins');
    const roleBadge = document.getElementById('admin-role-badge');

    let currentTab = 'overview';
    let studentSearchQuery = '';
    let resourceStatusFilter = '';
    let reportTypeFilter = '';
    let currentAdminUser = null;
    let latestDashboardData = null;

    async function syncAuthView() {
      const loader = window.PeerPortalLoader;
      if (loader) loader.holdInitialLoad('admin-init');
      try {
        const user = await S.fetchCurrentUser();
        const errEl = document.getElementById('admin-login-error');

        if (user && user.role === 'admin') {
          currentAdminUser = user;
          gate.classList.add('hidden');
          shell.classList.remove('hidden');

          if (adminNavBtn) {
            if (user.isSuperAdmin) {
              adminNavBtn.classList.remove('hidden');
            } else {
              adminNavBtn.classList.add('hidden');
              if (currentTab === 'admins') currentTab = 'overview';
            }
          }

          if (roleBadge) {
            roleBadge.innerHTML = user.isSuperAdmin
              ? '<i class="fa-solid fa-crown"></i> Super Admin'
              : '<i class="fa-solid fa-shield-halved"></i> Admin';
          }

          await renderAll();
        } else {
          currentAdminUser = null;
          gate.classList.remove('hidden');
          shell.classList.add('hidden');
          if (adminNavBtn) adminNavBtn.classList.add('hidden');
          if (user && user.role !== 'admin' && errEl && !errEl.textContent) {
            errEl.textContent = 'Access denied: administrator privileges are required.';
          }
        }
      } finally {
        if (loader) loader.releaseInitialLoad('admin-init');
      }
    }

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('admin-email').value.trim().toLowerCase();
      const pw = document.getElementById('admin-password').value;
      const errEl = document.getElementById('admin-login-error');
      errEl.textContent = '';

      if (!email || !pw) {
        errEl.textContent = 'Administrator email and password are required.';
        return;
      }

      const submitBtn = loginForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        const result = await S.loginUser(email, pw, true);
        if (!result || !result.user || result.user.role !== 'admin') {
          await S.logoutUser();
          errEl.textContent = 'Access denied: this account does not have administrator privileges.';
          UI.showToast('Access denied: administrator privileges required.', 'error');
          return;
        }
        UI.showToast('Signed in to Admin Console.', 'success');
        await syncAuthView();
      } catch (err) {
        errEl.textContent = (err && err.message) || 'Invalid administrator credentials.';
        UI.showToast(errEl.textContent, 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    document.getElementById('admin-logout-btn').addEventListener('click', async () => {
      await S.logoutUser();
      UI.showToast('Logged out of Admin Console.', 'info');
      await syncAuthView();
    });

    // Responsive Sidebar Drawer & Desktop Compact Toggle
    const adminShell = document.getElementById('admin-shell');
    const adminToggleBtn = document.getElementById('admin-sidebar-toggle');
    const isDesktopViewport = () => window.innerWidth > 960;

    const syncAdminToggleAria = () => {
      if (!adminToggleBtn) return;
      if (isDesktopViewport()) {
        const collapsed = adminShell ? adminShell.classList.contains('sidebar-collapsed') : false;
        adminToggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        adminToggleBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
      } else {
        const open = sidebar.classList.contains('open');
        adminToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        adminToggleBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
      }
    };

    if (adminShell && localStorage.getItem('pp_sidebar_collapsed') === '1') {
      adminShell.classList.add('sidebar-collapsed');
    }
    syncAdminToggleAria();

    const closeDrawer = () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('open');
      syncAdminToggleAria();
    };

    adminToggleBtn.addEventListener('click', () => {
      if (isDesktopViewport() && adminShell) {
        const collapsed = adminShell.classList.toggle('sidebar-collapsed');
        localStorage.setItem('pp_sidebar_collapsed', collapsed ? '1' : '0');
        syncAdminToggleAria();
        return;
      }
      const willOpen = !sidebar.classList.contains('open');
      sidebar.classList.toggle('open', willOpen);
      overlay.classList.toggle('open', willOpen);
      syncAdminToggleAria();
    });
    document.getElementById('admin-sidebar-close').addEventListener('click', closeDrawer);
    overlay.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar.classList.contains('open')) {
        closeDrawer();
      }
    });
    window.addEventListener('resize', () => {
      if (isDesktopViewport() && sidebar.classList.contains('open')) {
        closeDrawer();
      } else {
        syncAdminToggleAria();
      }
    });

    // Tab Navigation
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextTab = btn.dataset.adminTab;
        if (nextTab === 'admins' && (!currentAdminUser || !currentAdminUser.isSuperAdmin)) {
          UI.showToast('Forbidden: Super Admin access required.', 'error');
          return;
        }
        document.querySelectorAll('[data-admin-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentTab = nextTab;
        closeDrawer();
        await renderTab();
      });
    });

    async function updateKPIs() {
      try {
        const dash = await S.fetchAdminDashboard();
        latestDashboardData = dash;
        const stats = dash.stats || {};
        const depts = Array.isArray(dash.studentsByDepartment)
          ? dash.studentsByDepartment.length
          : 0;

        document.getElementById('admin-stat-students').textContent = stats.totalStudents ?? 0;
        document.getElementById('admin-stat-resources').textContent = stats.totalResources ?? 0;
        document.getElementById('admin-stat-depts').textContent = depts;
        document.getElementById('admin-stat-reports').textContent = stats.pendingReports ?? 0;
        document.getElementById('admin-pending-badge').textContent = stats.pendingReports ?? 0;
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to load dashboard statistics.', 'error');
      }
    }

    async function renderOverview() {
      if (!latestDashboardData) {
        await updateKPIs();
      }
      const dash = latestDashboardData || {};
      const deptRows = Array.isArray(dash.studentsByDepartment) ? dash.studentsByDepartment : [];
      const catRows = Array.isArray(dash.resourcesByCategory) ? dash.resourcesByCategory : [];
      const stats = dash.stats || {};

      const maxDept = Math.max(1, ...deptRows.map((d) => Number(d.count) || 0));
      const maxCat = Math.max(1, ...catRows.map((c) => Number(c.count) || 0));

      tabContent.innerHTML = `
        <div class="dashboard-grid">
          <div class="panel-card">
            <div class="panel-header">
              <h2 class="panel-title"><i class="fa-solid fa-building-columns"></i> Students by Department</h2>
            </div>
            ${
              deptRows.length
                ? deptRows
                    .map(
                      (d) => `
                      <div style="margin-bottom:14px;">
                        <div style="display:flex; justify-content:space-between; font-size:0.88rem; font-weight:600;">
                          <span>${S.escapeHTML(d.department)}</span>
                          <span>${d.count} student${d.count === 1 ? '' : 's'}</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((d.count / maxDept) * 100)}%;"></div></div>
                      </div>`
                    )
                    .join('')
                : '<p style="color:var(--text-secondary); font-size:0.88rem;">No registered students yet.</p>'
            }
          </div>

          <div class="panel-card">
            <div class="panel-header">
              <h2 class="panel-title"><i class="fa-solid fa-layer-group"></i> Resources by Category</h2>
              <span class="badge badge-gray">Published: ${stats.publishedResources ?? 0} • Removed: ${stats.removedResources ?? 0}</span>
            </div>
            ${
              catRows.length
                ? catRows
                    .map(
                      (c) => `
                      <div style="margin-bottom:14px;">
                        <div style="display:flex; justify-content:space-between; font-size:0.88rem; font-weight:600;">
                          <span>${S.escapeHTML(c.category)}</span>
                          <span>${c.count}</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.count / maxCat) * 100)}%; background:var(--secondary-black);"></div></div>
                      </div>`
                    )
                    .join('')
                : '<p style="color:var(--text-secondary); font-size:0.88rem;">No categories configured yet.</p>'
            }
          </div>
        </div>
      `;
    }

    async function renderStudentsTab() {
      let students = [];
      try {
        students = await S.fetchAdminStudents(studentSearchQuery);
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to load students.', 'error');
      }

      tabContent.innerHTML = `
        <div class="table-card">
          <div class="table-toolbar">
            <h2 style="font-size:1.1rem;">Students Management (${students.length})</h2>
            <input type="search" id="admin-student-search" class="form-control" style="max-width:320px;" placeholder="Search student name, USN, email, branch..." value="${S.escapeHTML(studentSearchQuery)}">
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>USN</th>
                  <th>Email</th>
                  <th>Department</th>
                  <th>Account Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${
                  students.length
                    ? students
                        .map(
                          (st) => `
                        <tr>
                          <td>
                            <div style="display:flex; align-items:center; gap:10px;">
                              ${UI.renderAvatarHTML(st, 'avatar-sm')}
                              <div>
                                <div style="font-weight:700;">${S.escapeHTML(st.fullName)}</div>
                                <div style="font-size:0.78rem; color:var(--text-secondary);">Joined ${S.formatDate(st.joinedAt)}</div>
                              </div>
                            </div>
                          </td>
                          <td class="mono">${S.escapeHTML(st.usn)}</td>
                          <td>${S.escapeHTML(st.email)}</td>
                          <td>${S.escapeHTML(st.department)} • Sem ${S.escapeHTML(st.semester)}</td>
                          <td>
                            <span class="badge ${st.isActive ? 'badge-success' : 'badge-warning'}">
                              ${st.isActive ? 'Active' : 'Blocked'}
                            </span>
                          </td>
                          <td>
                            ${
                              st.isActive
                                ? `<button type="button" class="btn btn-danger btn-sm" data-block-student="${st.id}" data-student-name="${S.escapeHTML(st.fullName)}">Block Student</button>`
                                : `<button type="button" class="btn btn-outline btn-sm" data-unblock-student="${st.id}" data-student-name="${S.escapeHTML(st.fullName)}">Unblock Student</button>`
                            }
                          </td>
                        </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="6" style="text-align:center; padding:28px; color:var(--text-secondary);">No matching students found.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      `;

      const searchInput = document.getElementById('admin-student-search');
      if (searchInput) {
        searchInput.focus();
        searchInput.setSelectionRange(studentSearchQuery.length, studentSearchQuery.length);
        searchInput.addEventListener('input', (e) => {
          studentSearchQuery = e.target.value;
          renderStudentsTab();
        });
      }
    }

    async function renderResourcesTab() {
      let resources = [];
      let pendingCount = 0;
      try {
        const [allList, pendingList] = await Promise.all([
          resourceStatusFilter === 'pending'
            ? S.fetchAdminPendingResources()
            : S.fetchAdminResources(resourceStatusFilter),
          S.fetchAdminPendingResources(),
        ]);
        resources = allList;
        pendingCount = pendingList.length;
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to load resources.', 'error');
      }

      tabContent.innerHTML = `
        <div class="table-card">
          <div class="table-toolbar" style="flex-wrap:wrap; gap:10px;">
            <h2 style="font-size:1.1rem;">Academic Resources Moderation (${resources.length})</h2>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm ${resourceStatusFilter === '' ? 'btn-primary' : 'btn-outline'}" data-res-filter="">All</button>
              <button type="button" class="btn btn-sm ${resourceStatusFilter === 'Published' ? 'btn-primary' : 'btn-outline'}" data-res-filter="Published">Published</button>
              <button type="button" class="btn btn-sm ${resourceStatusFilter === 'Removed' ? 'btn-primary' : 'btn-outline'}" data-res-filter="Removed">Removed</button>
              <button type="button" class="btn btn-sm ${resourceStatusFilter === 'pending' ? 'btn-primary' : 'btn-outline'}" data-res-filter="pending">Flagged / Moderation (${pendingCount})</button>
            </div>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Dept / Sem</th>
                  <th>Uploaded By</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${
                  resources.length
                    ? resources
                        .map(
                          (res) => `
                        <tr>
                          <td>
                            <div style="font-weight:700;">${S.escapeHTML(res.title)}</div>
                            <div style="font-size:0.77rem; color:var(--text-secondary);">${S.escapeHTML(res.subject)} • ${S.escapeHTML(res.fileType)}</div>
                          </td>
                          <td><span class="badge badge-gray">${S.escapeHTML(res.category)}</span></td>
                          <td>${S.escapeHTML(res.department)} • Sem ${S.escapeHTML(res.semester)}</td>
                          <td>${S.escapeHTML(res.uploadedByName)}</td>
                          <td>
                            <span class="badge ${res.status === 'Published' ? 'badge-success' : 'badge-warning'}">
                              ${S.escapeHTML(res.status)}
                            </span>
                          </td>
                          <td>
                            <div class="table-actions">
                              <button type="button" class="btn btn-outline btn-sm" data-admin-preview="${res.id}">View</button>
                              ${
                                res.status === 'Removed'
                                  ? `<button type="button" class="btn btn-primary btn-sm" data-admin-approve-res="${res.id}">Approve</button>`
                                  : `<button type="button" class="btn btn-danger btn-sm" data-admin-reject-res="${res.id}">Reject</button>`
                              }
                            </div>
                          </td>
                        </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="6" style="text-align:center; padding:28px; color:var(--text-secondary);">No resources found.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    async function renderCategoriesTab() {
      let categories = [];
      try {
        categories = await S.fetchAdminCategories();
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to load categories.', 'error');
      }

      tabContent.innerHTML = `
        <div class="panel-card">
          <div class="panel-header">
            <h2 class="panel-title"><i class="fa-solid fa-plus-circle"></i> Add Resource Category</h2>
          </div>
          <form id="admin-add-cat-form" style="display:flex; gap:12px; flex-wrap:wrap; align-items:end;">
            <div class="form-group" style="flex:1; min-width:220px; margin-bottom:0;">
              <label for="new-cat-name" class="form-label">Category Name</label>
              <input type="text" id="new-cat-name" class="form-control" placeholder="e.g., Project Reports" required>
            </div>
            <div class="form-group" style="flex:2; min-width:260px; margin-bottom:0;">
              <label for="new-cat-desc" class="form-label">Description</label>
              <input type="text" id="new-cat-desc" class="form-control" placeholder="Short description of this category" required>
            </div>
            <button type="submit" class="btn btn-primary">Add Category</button>
          </form>
        </div>

        <div class="admin-category-grid">
          ${categories
            .map(
              (cat) => `
              <div class="card">
                <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; gap:8px;">
                  <span class="badge ${cat.active ? 'badge-success' : 'badge-gray'}">
                    ${cat.active ? 'Active' : 'Disabled'}
                  </span>
                  <div style="display:flex; gap:6px;">
                    <button type="button" class="btn btn-outline btn-sm" data-toggle-cat="${cat.id}" data-cat-active="${cat.active}">
                      ${cat.active ? 'Disable' : 'Enable'}
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" data-delete-cat="${cat.id}" data-cat-name="${S.escapeHTML(cat.name)}">Delete</button>
                  </div>
                </div>
                <h3 style="font-size:1.05rem; margin-bottom:6px;">${S.escapeHTML(cat.name)}</h3>
                <p style="font-size:0.85rem; color:var(--text-secondary);">${S.escapeHTML(cat.description)}</p>
              </div>`
            )
            .join('')}
        </div>
      `;

      document.getElementById('admin-add-cat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('new-cat-name').value.trim();
        const description = document.getElementById('new-cat-desc').value.trim();
        if (!name || !description) return;

        try {
          await S.createAdminCategory({ name, description });
          UI.showToast(`Category "${name}" added.`, 'success');
          await renderAll();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to add category.', 'error');
        }
      });
    }

    async function renderReportsTab() {
      let reports = [];
      try {
        reports = await S.fetchAdminReports('', reportTypeFilter);
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to load reports.', 'error');
      }

      tabContent.innerHTML = `
        <div class="table-card">
          <div class="table-toolbar" style="flex-wrap:wrap; gap:12px;">
            <h2 style="font-size:1.1rem;">Moderation Reports (${reports.length})</h2>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn ${reportTypeFilter === '' ? 'btn-primary' : 'btn-outline'} btn-sm" data-report-filter="">All Reports</button>
              <button type="button" class="btn ${reportTypeFilter === 'resource' ? 'btn-primary' : 'btn-outline'} btn-sm" data-report-filter="resource">Resource Reports</button>
              <button type="button" class="btn ${reportTypeFilter === 'student' ? 'btn-primary' : 'btn-outline'} btn-sm" data-report-filter="student">Student Reports</button>
            </div>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Reported Target</th>
                  <th>Reported By</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${
                  reports.length
                    ? reports
                        .map((rep) => {
                          const isStudent = rep.reportType === 'student';
                          const targetTitle = isStudent
                            ? S.escapeHTML(rep.reportedUserName || 'Unknown Student')
                            : S.escapeHTML(rep.resourceTitle || 'Unknown Resource');
                          const targetSub = isStudent && rep.reportedUserUsn
                            ? `<span class="mono">${S.escapeHTML(rep.reportedUserUsn)}</span> • `
                            : '';
                          const actionBtn = isStudent
                            ? `<button type="button" class="btn btn-danger btn-sm" data-block-reported="${rep.id}" data-target-name="${S.escapeHTML(rep.reportedUserName || 'this student')}">Block Student</button>`
                            : `<button type="button" class="btn btn-danger btn-sm" data-remove-reported="${rep.id}">Remove Resource</button>`;

                          return `
                            <tr>
                              <td>
                                <span class="badge ${isStudent ? 'badge-red' : 'badge-gray'}">
                                  ${isStudent ? 'Student' : 'Resource'}
                                </span>
                              </td>
                              <td>
                                <strong>${targetTitle}</strong>
                                <div style="font-size:0.76rem; color:var(--text-secondary);">${targetSub}${S.formatDate(rep.reportedAt)}</div>
                              </td>
                              <td>${S.escapeHTML(rep.reportedBy)}</td>
                              <td style="max-width:260px;">${S.escapeHTML(rep.reason)}</td>
                              <td><span class="badge ${rep.status === 'Pending' ? 'badge-warning' : rep.status === 'Dismissed' ? 'badge-gray' : 'badge-success'}">${S.escapeHTML(rep.status)}</span></td>
                              <td>
                                <div class="table-actions">
                                  <button type="button" class="btn btn-outline btn-sm" data-view-report="${rep.id}">Details</button>
                                  ${
                                    rep.status === 'Pending'
                                      ? `<button type="button" class="btn btn-outline btn-sm" data-dismiss-report="${rep.id}">Dismiss</button>
                                         ${actionBtn}`
                                      : `<span class="text-muted" style="font-size:0.82rem;">Resolved</span>`
                                  }
                                </div>
                              </td>
                            </tr>`;
                        })
                        .join('')
                    : `<tr><td colspan="6" style="text-align:center; padding:28px; color:var(--text-secondary);">No moderation reports found.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    async function renderAdminsTab() {
      if (!currentAdminUser || !currentAdminUser.isSuperAdmin) {
        tabContent.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fa-solid fa-lock"></i></div>
            <h3>Super Admin Access Required</h3>
            <p>Only the designated Super Admin can manage administrator roles.</p>
          </div>
        `;
        return;
      }

      let admins = [];
      let students = [];
      try {
        [admins, students] = await Promise.all([
          S.fetchAdminsList(),
          S.fetchAdminStudents(''),
        ]);
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to load admin management data.', 'error');
      }

      const eligibleStudents = students.filter((s) => s.isActive);

      tabContent.innerHTML = `
        <div class="table-card" style="margin-bottom:24px;">
          <div class="table-toolbar">
            <h2 style="font-size:1.1rem;"><i class="fa-solid fa-user-shield text-red"></i> Current Administrators (${admins.length})</h2>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Joined</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${admins
                  .map(
                    (adm) => `
                  <tr>
                    <td><strong>${S.escapeHTML(adm.fullName)}</strong></td>
                    <td>${S.escapeHTML(adm.email)}</td>
                    <td>
                      ${
                        adm.isSuperAdmin
                          ? '<span class="badge badge-red"><i class="fa-solid fa-crown"></i> Super Admin</span>'
                          : '<span class="badge badge-dark">Admin</span>'
                      }
                    </td>
                    <td>${S.formatDate(adm.createdAt)}</td>
                    <td>
                      ${
                        adm.isSuperAdmin
                          ? '<span class="text-muted" style="font-size:0.82rem;">Protected Owner</span>'
                          : `<button type="button" class="btn btn-danger btn-sm" data-demote-admin="${adm.id}" data-admin-name="${S.escapeHTML(adm.fullName)}">Demote to Student</button>`
                      }
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="table-card">
          <div class="table-toolbar">
            <h2 style="font-size:1.1rem;"><i class="fa-solid fa-user-plus"></i> Eligible Students for Promotion (${eligibleStudents.length})</h2>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>USN</th>
                  <th>Email</th>
                  <th>Department</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${
                  eligibleStudents.length
                    ? eligibleStudents
                        .map(
                          (st) => `
                        <tr>
                          <td><strong>${S.escapeHTML(st.fullName)}</strong></td>
                          <td class="mono">${S.escapeHTML(st.usn)}</td>
                          <td>${S.escapeHTML(st.email)}</td>
                          <td>${S.escapeHTML(st.department)} • Sem ${S.escapeHTML(st.semester)}</td>
                          <td>
                            <button type="button" class="btn btn-primary btn-sm" data-promote-student="${st.id}" data-student-name="${S.escapeHTML(st.fullName)}">Promote to Admin</button>
                          </td>
                        </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="5" style="text-align:center; padding:24px; color:var(--text-secondary);">No eligible active students found.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    async function renderTab() {
      if (currentTab === 'overview') await renderOverview();
      else if (currentTab === 'students') await renderStudentsTab();
      else if (currentTab === 'resources') await renderResourcesTab();
      else if (currentTab === 'categories') await renderCategoriesTab();
      else if (currentTab === 'reports') await renderReportsTab();
      else if (currentTab === 'admins') await renderAdminsTab();
    }

    async function renderAll() {
      await updateKPIs();
      await renderTab();
    }

    tabContent.addEventListener('click', async (e) => {
      // Student Block / Unblock
      const blockBtn = e.target.closest('[data-block-student]');
      if (blockBtn) {
        const userId = blockBtn.dataset.blockStudent;
        const name = blockBtn.dataset.studentName || 'this student';
        UI.confirmDialog({
          title: 'Block Student Account',
          message: `Are you sure you want to block "${name}"? They will not be able to sign in or access Peer Portal until unblocked.`,
          confirmLabel: 'Block Student',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.blockStudent(userId);
              UI.showToast(`${name} has been blocked.`, 'success');
              await renderStudentsTab();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to block student.', 'error');
            }
          }
        });
        return;
      }

      const unblockBtn = e.target.closest('[data-unblock-student]');
      if (unblockBtn) {
        const userId = unblockBtn.dataset.unblockStudent;
        const name = unblockBtn.dataset.studentName || 'this student';
        try {
          await S.unblockStudent(userId);
          UI.showToast(`${name} has been unblocked.`, 'success');
          await renderStudentsTab();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to unblock student.', 'error');
        }
        return;
      }

      // Resource Moderation Filters & Actions
      const filterBtn = e.target.closest('[data-res-filter]');
      if (filterBtn) {
        resourceStatusFilter = filterBtn.dataset.resFilter;
        await renderResourcesTab();
        return;
      }

      const prevBtn = e.target.closest('[data-admin-preview]');
      if (prevBtn) {
        UI.previewResource(prevBtn.dataset.adminPreview);
        return;
      }

      const approveBtn = e.target.closest('[data-admin-approve-res]');
      if (approveBtn) {
        try {
          await S.approveAdminResource(approveBtn.dataset.adminApproveRes);
          UI.showToast('Resource approved and published.', 'success');
          await renderAll();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to approve resource.', 'error');
        }
        return;
      }

      const rejectBtn = e.target.closest('[data-admin-reject-res]');
      if (rejectBtn) {
        const resId = rejectBtn.dataset.adminRejectRes;
        UI.confirmDialog({
          title: 'Reject Resource',
          message: 'Mark this resource as Removed so students can no longer access it?',
          confirmLabel: 'Reject Resource',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.rejectAdminResource(resId);
              UI.showToast('Resource rejected and removed.', 'success');
              await renderAll();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to reject resource.', 'error');
            }
          }
        });
        return;
      }

      // Categories
      const toggleCat = e.target.closest('[data-toggle-cat]');
      if (toggleCat) {
        const catId = toggleCat.dataset.toggleCat;
        const currentlyActive = toggleCat.dataset.catActive === 'true';
        try {
          await S.updateAdminCategory(catId, { active: !currentlyActive });
          UI.showToast('Category status updated.', 'success');
          await renderCategoriesTab();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to update category.', 'error');
        }
        return;
      }

      const deleteCat = e.target.closest('[data-delete-cat]');
      if (deleteCat) {
        const catId = deleteCat.dataset.deleteCat;
        const catName = deleteCat.dataset.catName || 'this category';
        UI.confirmDialog({
          title: 'Delete Category',
          message: `Delete category "${catName}"? Categories referenced by existing resources cannot be deleted.`,
          confirmLabel: 'Delete',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.deleteAdminCategory(catId);
              UI.showToast('Category deleted.', 'success');
              await renderAll();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to delete category.', 'error');
            }
          }
        });
        return;
      }

      // Reports
      const filterRepBtn = e.target.closest('[data-report-filter]');
      if (filterRepBtn) {
        reportTypeFilter = filterRepBtn.dataset.reportFilter || '';
        await renderReportsTab();
        return;
      }

      const viewRep = e.target.closest('[data-view-report]');
      if (viewRep) {
        try {
          const rep = await S.fetchAdminReportById(viewRep.dataset.viewReport);
          if (rep) {
            const label = rep.reportedTarget || rep.resourceTitle || rep.reportedUserName || 'Target';
            UI.showToast(
              `[${rep.reportType === 'student' ? 'Student' : 'Resource'}] Report #${rep.id}: "${label}" — ${rep.reason} (${rep.status})`,
              'info',
              6000
            );
          }
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to load report details.', 'error');
        }
        return;
      }

      const dismissRep = e.target.closest('[data-dismiss-report]');
      if (dismissRep) {
        if (dismissRep.disabled) return;
        dismissRep.disabled = true;
        try {
          await S.resolveAdminReport(dismissRep.dataset.dismissReport, 'Dismissed');
          UI.showToast('Report dismissed.', 'info');
          await renderAll();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to dismiss report.', 'error');
          dismissRep.disabled = false;
        }
        return;
      }

      const removeRep = e.target.closest('[data-remove-reported]');
      if (removeRep) {
        const repId = removeRep.dataset.removeReported;
        UI.confirmDialog({
          title: 'Remove Reported Resource',
          message: 'This will mark the reported resource as Removed and resolve the report.',
          confirmLabel: 'Remove Resource',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.resolveAdminReport(repId, 'Resolved (Removed)');
              UI.showToast('Reported resource removed and report resolved.', 'success');
              await renderAll();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to resolve report.', 'error');
            }
          }
        });
        return;
      }

      const blockRep = e.target.closest('[data-block-reported]');
      if (blockRep) {
        const repId = blockRep.dataset.blockReported;
        const targetName = blockRep.dataset.targetName || 'this student';
        UI.confirmDialog({
          title: 'Block Reported Student',
          message: `Block "${targetName}"? Their account will be deactivated (is_active = false) so they cannot log in, and this report will be marked as Resolved (Blocked).`,
          confirmLabel: 'Block Student',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.resolveAdminReport(repId, 'Resolved (Blocked)');
              UI.showToast('Reported student blocked and report resolved.', 'success');
              await renderAll();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to block reported student.', 'error');
            }
          }
        });
        return;
      }

      // Super Admin Role Management
      const promoteBtn = e.target.closest('[data-promote-student]');
      if (promoteBtn) {
        const userId = promoteBtn.dataset.promoteStudent;
        const name = promoteBtn.dataset.studentName || 'this student';
        UI.confirmDialog({
          title: 'Promote Student to Admin',
          message: `Promote "${name}" to Administrator? They will gain normal admin moderation permissions (not Super Admin).`,
          confirmLabel: 'Promote to Admin',
          confirmClass: 'btn-primary',
          onConfirm: async () => {
            try {
              await S.promoteToAdmin(userId);
              UI.showToast(`${name} promoted to Admin.`, 'success');
              await renderAll();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to promote student.', 'error');
            }
          }
        });
        return;
      }

      const demoteBtn = e.target.closest('[data-demote-admin]');
      if (demoteBtn) {
        const userId = demoteBtn.dataset.demoteAdmin;
        const name = demoteBtn.dataset.adminName || 'this admin';
        UI.confirmDialog({
          title: 'Demote Administrator',
          message: `Demote "${name}" back to a Student account?`,
          confirmLabel: 'Demote to Student',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.demoteAdmin(userId);
              UI.showToast(`${name} demoted to Student.`, 'success');
              await renderAll();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to demote administrator.', 'error');
            }
          }
        });
      }
    });

    window.addEventListener('pageshow', (event) => {
      if (event.persisted) {
        shell.classList.add('hidden');
      }
      syncAuthView();
    });

    syncAuthView();
  });
})();
