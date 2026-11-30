/**
 * ============================================================================
 * PEER PORTAL — ADMIN DASHBOARD CONTROLLER (admin.js)
 * ============================================================================
 * Separate mock admin authentication & moderation console for managing
 * students, academic resources, categories, and reported content.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  const DEMO_ADMIN_EMAIL = 'admin@peerportal.edu';
  const DEMO_ADMIN_PW = 'Admin@123';

  document.addEventListener('DOMContentLoaded', () => {
    const gate = document.getElementById('admin-gate');
    const shell = document.getElementById('admin-shell');
    const loginForm = document.getElementById('admin-login-form');
    const fillBtn = document.getElementById('fill-demo-admin-btn');
    const tabContent = document.getElementById('admin-tab-content');
    const sidebar = document.getElementById('admin-sidebar');
    const overlay = document.getElementById('admin-sidebar-overlay');

    let currentTab = 'overview';
    let studentSearchQuery = '';

    function syncAuthView() {
      const session = S.getAdminSession();
      if (session && session.role === 'admin') {
        gate.classList.add('hidden');
        shell.classList.remove('hidden');
        renderAll();
      } else {
        gate.classList.remove('hidden');
        shell.classList.add('hidden');
      }
    }

    if (fillBtn) {
      fillBtn.addEventListener('click', () => {
        document.getElementById('admin-email').value = DEMO_ADMIN_EMAIL;
        document.getElementById('admin-password').value = DEMO_ADMIN_PW;
        document.getElementById('admin-login-error').textContent = '';
      });
    }

    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = document.getElementById('admin-email').value.trim().toLowerCase();
      const pw = document.getElementById('admin-password').value;
      const errEl = document.getElementById('admin-login-error');
      errEl.textContent = '';

      if (email !== DEMO_ADMIN_EMAIL || pw !== DEMO_ADMIN_PW) {
        errEl.textContent = 'Invalid admin credentials. Use demo admin credentials below.';
        return;
      }

      S.setAdminSession(email);
      UI.showToast('Signed in to Admin Console.', 'success');
      syncAuthView();
    });

    document.getElementById('admin-logout-btn').addEventListener('click', () => {
      S.clearAdminSession();
      UI.showToast('Logged out of Admin Console.', 'info');
      syncAuthView();
    });

    // Responsive Sidebar Drawer
    document.getElementById('admin-sidebar-toggle').addEventListener('click', () => {
      sidebar.classList.add('open');
      overlay.classList.add('open');
    });
    const closeDrawer = () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('open');
    };
    document.getElementById('admin-sidebar-close').addEventListener('click', closeDrawer);
    overlay.addEventListener('click', closeDrawer);

    // Tab Navigation
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-admin-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentTab = btn.dataset.adminTab;
        closeDrawer();
        renderTab();
      });
    });

    function updateKPIs() {
      const students = S.getAllStudents();
      const resources = S.getAllResources();
      const reports = S.getData(S.STORAGE_KEYS.REPORTS, []);
      const depts = new Set(students.map((s) => s.department).filter(Boolean));
      const pendingReports = reports.filter((r) => r.status === 'Pending').length;

      document.getElementById('admin-stat-students').textContent = students.length;
      document.getElementById('admin-stat-resources').textContent = resources.length;
      document.getElementById('admin-stat-depts').textContent = depts.size;
      document.getElementById('admin-stat-reports').textContent = pendingReports;
      document.getElementById('admin-pending-badge').textContent = pendingReports;
    }

    function renderOverview() {
      const students = S.getAllStudents();
      const resources = S.getAllResources();
      const deptCounts = {};
      students.forEach((s) => {
        deptCounts[s.department] = (deptCounts[s.department] || 0) + 1;
      });
      const catCounts = {};
      resources.forEach((r) => {
        catCounts[r.category] = (catCounts[r.category] || 0) + 1;
      });

      const maxDept = Math.max(1, ...Object.values(deptCounts));
      const maxCat = Math.max(1, ...Object.values(catCounts));

      tabContent.innerHTML = `
        <div class="dashboard-grid">
          <div class="panel-card">
            <div class="panel-header">
              <h2 class="panel-title"><i class="fa-solid fa-building-columns"></i> Students by Department</h2>
            </div>
            ${Object.entries(deptCounts)
              .map(
                ([dept, count]) => `
                <div style="margin-bottom:14px;">
                  <div style="display:flex; justify-content:space-between; font-size:0.88rem; font-weight:600;">
                    <span>${S.escapeHTML(dept)}</span>
                    <span>${count} student${count === 1 ? '' : 's'}</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((count / maxDept) * 100)}%;"></div></div>
                </div>`
              )
              .join('')}
          </div>

          <div class="panel-card">
            <div class="panel-header">
              <h2 class="panel-title"><i class="fa-solid fa-layer-group"></i> Resources by Category</h2>
            </div>
            ${Object.entries(catCounts)
              .map(
                ([cat, count]) => `
                <div style="margin-bottom:14px;">
                  <div style="display:flex; justify-content:space-between; font-size:0.88rem; font-weight:600;">
                    <span>${S.escapeHTML(cat)}</span>
                    <span>${count}</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((count / maxCat) * 100)}%; background:var(--secondary-black);"></div></div>
                </div>`
              )
              .join('')}
          </div>
        </div>
      `;
    }

    function renderStudentsTab() {
      const students = S.getAllStudents().filter((st) => {
        if (!studentSearchQuery) return true;
        const q = studentSearchQuery.toLowerCase();
        return (
          st.fullName.toLowerCase().includes(q) ||
          st.usn.toLowerCase().includes(q) ||
          st.department.toLowerCase().includes(q) ||
          st.email.toLowerCase().includes(q)
        );
      });

      tabContent.innerHTML = `
        <div class="table-card">
          <div class="table-toolbar">
            <h2 style="font-size:1.1rem;">Registered Students (${students.length})</h2>
            <input type="search" id="admin-student-search" class="form-control" style="max-width:320px;" placeholder="Search student name, USN, branch..." value="${S.escapeHTML(studentSearchQuery)}">
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>USN</th>
                  <th>Department</th>
                  <th>Semester</th>
                  <th>Top Skills</th>
                  <th>Joined</th>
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
                                <div style="font-size:0.78rem; color:var(--text-secondary);">${S.escapeHTML(st.email)}</div>
                              </div>
                            </div>
                          </td>
                          <td class="mono">${S.escapeHTML(st.usn)}</td>
                          <td>${S.escapeHTML(st.department)}</td>
                          <td>Sem ${S.escapeHTML(st.semester)}</td>
                          <td>${[...(st.programmingLanguages || []), ...(st.technicalSkills || [])].slice(0, 3).map((x) => `<span class="skill-tag">${S.escapeHTML(x)}</span>`).join(' ')}</td>
                          <td>${S.formatDate(st.joinedAt)}</td>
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

    function renderResourcesTab() {
      const resources = S.getAllResources();
      tabContent.innerHTML = `
        <div class="table-card">
          <div class="table-toolbar">
            <h2 style="font-size:1.1rem;">Academic Resources Moderation (${resources.length})</h2>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Dept / Sem</th>
                  <th>Uploaded By</th>
                  <th>Downloads</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${resources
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
                      <td>${res.downloads || 0}</td>
                      <td>
                        <div class="table-actions">
                          <button type="button" class="btn btn-outline btn-sm" data-admin-preview="${res.id}">View</button>
                          <button type="button" class="btn btn-danger btn-sm" data-admin-delete-res="${res.id}">Delete</button>
                        </div>
                      </td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    function renderCategoriesTab() {
      const categories = S.getData(S.STORAGE_KEYS.CATEGORIES, []);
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
                <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px;">
                  <span class="badge ${cat.active !== false ? 'badge-success' : 'badge-gray'}">
                    ${cat.active !== false ? 'Active' : 'Disabled'}
                  </span>
                  <button type="button" class="btn btn-outline btn-sm" data-toggle-cat="${cat.id}">
                    ${cat.active !== false ? 'Disable' : 'Enable'}
                  </button>
                </div>
                <h3 style="font-size:1.05rem; margin-bottom:6px;">${S.escapeHTML(cat.name)}</h3>
                <p style="font-size:0.85rem; color:var(--text-secondary);">${S.escapeHTML(cat.description)}</p>
              </div>`
            )
            .join('')}
        </div>
      `;

      document.getElementById('admin-add-cat-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('new-cat-name').value.trim();
        const desc = document.getElementById('new-cat-desc').value.trim();
        if (!name || !desc) return;

        S.updateData(
          S.STORAGE_KEYS.CATEGORIES,
          (list) => [
            ...(list || []),
            { id: 'cat_' + Date.now(), name, icon: 'fa-folder', description: desc, active: true }
          ],
          []
        );
        UI.showToast(`Category "${name}" added.`, 'success');
        renderCategoriesTab();
      });
    }

    function renderReportsTab() {
      const reports = S.getData(S.STORAGE_KEYS.REPORTS, []);
      tabContent.innerHTML = `
        <div class="table-card">
          <div class="table-toolbar">
            <h2 style="font-size:1.1rem;">Reported Academic Content (${reports.length})</h2>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Reported Resource</th>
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
                        .map(
                          (rep) => `
                        <tr>
                          <td><strong>${S.escapeHTML(rep.resourceTitle)}</strong><div style="font-size:0.76rem; color:var(--text-secondary);">${S.formatDate(rep.reportedAt)}</div></td>
                          <td>${S.escapeHTML(rep.reportedBy)}</td>
                          <td>${S.escapeHTML(rep.reason)}</td>
                          <td><span class="badge ${rep.status === 'Pending' ? 'badge-warning' : 'badge-success'}">${S.escapeHTML(rep.status)}</span></td>
                          <td>
                            <div class="table-actions">
                              ${
                                rep.status === 'Pending'
                                  ? `<button type="button" class="btn btn-outline btn-sm" data-dismiss-report="${rep.id}">Dismiss</button>
                                     <button type="button" class="btn btn-danger btn-sm" data-remove-reported="${rep.id}" data-res-id="${rep.resourceId}">Remove Resource</button>`
                                  : `<span class="text-muted" style="font-size:0.82rem;">Resolved</span>`
                              }
                            </div>
                          </td>
                        </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="5" style="text-align:center; padding:28px; color:var(--text-secondary);">No content reports found.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    function renderTab() {
      if (currentTab === 'overview') renderOverview();
      else if (currentTab === 'students') renderStudentsTab();
      else if (currentTab === 'resources') renderResourcesTab();
      else if (currentTab === 'categories') renderCategoriesTab();
      else if (currentTab === 'reports') renderReportsTab();
    }

    function renderAll() {
      updateKPIs();
      renderTab();
    }

    tabContent.addEventListener('click', (e) => {
      const prevBtn = e.target.closest('[data-admin-preview]');
      if (prevBtn) {
        UI.previewResource(prevBtn.dataset.adminPreview);
        return;
      }

      const delBtn = e.target.closest('[data-admin-delete-res]');
      if (delBtn) {
        const resId = delBtn.dataset.adminDeleteRes;
        UI.confirmDialog({
          title: 'Remove Resource',
          message: 'Delete this resource from the platform permanently?',
          confirmLabel: 'Delete',
          onConfirm: () => {
            S.updateData(S.STORAGE_KEYS.RESOURCES, (list) => (list || []).filter((r) => r.id !== resId), []);
            UI.showToast('Resource removed by admin.', 'success');
            renderAll();
          }
        });
        return;
      }

      const toggleCat = e.target.closest('[data-toggle-cat]');
      if (toggleCat) {
        const catId = toggleCat.dataset.toggleCat;
        S.updateData(
          S.STORAGE_KEYS.CATEGORIES,
          (list) => (list || []).map((c) => (c.id === catId ? { ...c, active: c.active === false } : c)),
          []
        );
        UI.showToast('Category status updated.', 'success');
        renderCategoriesTab();
        return;
      }

      const dismissRep = e.target.closest('[data-dismiss-report]');
      if (dismissRep) {
        const repId = dismissRep.dataset.dismissReport;
        S.updateData(
          S.STORAGE_KEYS.REPORTS,
          (list) => (list || []).map((r) => (r.id === repId ? { ...r, status: 'Dismissed' } : r)),
          []
        );
        UI.showToast('Report dismissed.', 'info');
        renderAll();
        return;
      }

      const removeRep = e.target.closest('[data-remove-reported]');
      if (removeRep) {
        const repId = removeRep.dataset.removeReported;
        const resId = removeRep.dataset.resId;
        UI.confirmDialog({
          title: 'Remove Reported Resource',
          message: 'This will delete the reported resource and mark the report resolved.',
          confirmLabel: 'Remove Resource',
          onConfirm: () => {
            S.updateData(S.STORAGE_KEYS.RESOURCES, (list) => (list || []).filter((r) => r.id !== resId), []);
            S.updateData(
              S.STORAGE_KEYS.REPORTS,
              (list) => (list || []).map((r) => (r.id === repId ? { ...r, status: 'Resolved (Removed)' } : r)),
              []
            );
            UI.showToast('Reported resource removed.', 'success');
            renderAll();
          }
        });
      }
    });

    syncAuthView();
  });
})();
