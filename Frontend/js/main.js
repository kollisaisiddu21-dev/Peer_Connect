/**
 * ============================================================================
 * PEER PORTAL — SHARED UI, NAVIGATION & RESOURCE ACTIONS (main.js)
 * ============================================================================
 */

(function (global) {
  'use strict';

  const S = global.PeerPortalStorage;

  /* --------------------------------------------------------------------------
     Toast Notifications
     -------------------------------------------------------------------------- */
  function ensureToastContainer() {
    let container = document.getElementById('pp-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'pp-toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(message, type = 'info', duration = 3400) {
    const container = ensureToastContainer();
    const iconMap = {
      success: 'fa-circle-check',
      error: 'fa-circle-exclamation',
      warning: 'fa-triangle-exclamation',
      info: 'fa-circle-info'
    };
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
      <i class="fa-solid ${iconMap[type] || iconMap.info}" style="margin-top:2px;"></i>
      <div style="flex:1;">${S.escapeHTML(message)}</div>
    `;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(16px)';
      toast.style.transition = 'all 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  /* --------------------------------------------------------------------------
     Reusable Modal & Confirmation Dialog
     -------------------------------------------------------------------------- */
  function openModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.add('open');
  }

  function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.remove('open');
  }

  function bindModalCloseHandlers() {
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(btn.getAttribute('data-close-modal'));
      });
    });
  }

  function confirmDialog({ title, message, confirmLabel = 'Confirm', confirmClass = 'btn-danger', onConfirm }) {
    let backdrop = document.getElementById('pp-confirm-modal');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'pp-confirm-modal';
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal modal-sm" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h3 class="modal-title" id="pp-confirm-title">Confirm Action</h3>
            <button type="button" class="modal-close" id="pp-confirm-x" aria-label="Close">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
          <div class="modal-body">
            <p id="pp-confirm-msg" style="color:var(--text-primary); font-size:0.95rem;"></p>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline btn-sm" id="pp-confirm-cancel">Cancel</button>
            <button type="button" class="btn btn-sm" id="pp-confirm-ok">Confirm</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
    }

    document.getElementById('pp-confirm-title').textContent = title || 'Confirm Action';
    document.getElementById('pp-confirm-msg').textContent = message || 'Are you sure?';
    const okBtn = document.getElementById('pp-confirm-ok');
    okBtn.textContent = confirmLabel;
    okBtn.className = `btn btn-sm ${confirmClass}`;

    const cleanup = () => backdrop.classList.remove('open');
    document.getElementById('pp-confirm-x').onclick = cleanup;
    document.getElementById('pp-confirm-cancel').onclick = cleanup;
    backdrop.onclick = (e) => {
      if (e.target === backdrop) cleanup();
    };
    okBtn.onclick = () => {
      cleanup();
      if (typeof onConfirm === 'function') onConfirm();
    };

    backdrop.classList.add('open');
  }

  /* --------------------------------------------------------------------------
     Avatar Renderer Helper
     -------------------------------------------------------------------------- */
  function renderAvatarHTML(student, sizeClass = '') {
    const name = student ? student.fullName : 'Guest';
    if (student && student.avatar) {
      return `<div class="avatar ${sizeClass}"><img src="${S.escapeHTML(student.avatar)}" alt="${S.escapeHTML(name)}"></div>`;
    }
    return `<div class="avatar ${sizeClass}">${S.escapeHTML(S.getInitials(name))}</div>`;
  }

  /* --------------------------------------------------------------------------
     Public Navbar (index.html, about.html)
     -------------------------------------------------------------------------- */
  function initPublicNavbar() {
    const hamburger = document.getElementById('hamburger-btn');
    const mobileMenu = document.getElementById('mobile-menu');

    if (hamburger && mobileMenu) {
      hamburger.addEventListener('click', () => {
        const isOpen = mobileMenu.classList.toggle('open');
        hamburger.setAttribute('aria-expanded', String(isOpen));
        hamburger.innerHTML = isOpen
          ? '<i class="fa-solid fa-xmark"></i>'
          : '<i class="fa-solid fa-bars"></i>';
      });
    }

    // Update nav auth buttons if a student is already signed in
    const user = S.getCurrentUser();
    const navActions = document.getElementById('public-nav-actions');
    const mobileActions = document.getElementById('mobile-nav-actions');

    if (user && navActions) {
      navActions.innerHTML = `
        <a href="dashboard.html" class="btn btn-outline btn-sm">
          <i class="fa-solid fa-gauge-high"></i> Dashboard
        </a>
        <button type="button" class="btn btn-primary btn-sm" id="public-logout-btn">
          <i class="fa-solid fa-right-from-bracket"></i> Logout
        </button>
      `;
      const logoutBtn = document.getElementById('public-logout-btn');
      if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
          S.clearUserSession();
          showToast('Logged out successfully.', 'success');
          setTimeout(() => {
            window.location.href = 'index.html';
          }, 500);
        });
      }
    }

    if (user && mobileActions) {
      mobileActions.innerHTML = `
        <a href="dashboard.html" class="btn btn-primary btn-block">Go to Dashboard (${S.escapeHTML(user.fullName.split(' ')[0])})</a>
      `;
    }
  }

  /* --------------------------------------------------------------------------
     Authenticated App Shell (Sidebar + Topbar)
     -------------------------------------------------------------------------- */
  function requireAuth(redirectBack = true) {
    const user = S.getCurrentUser();
    if (!user) {
      if (redirectBack) {
        const page = window.location.pathname.split('/').pop() || 'dashboard.html';
        window.location.href = `login.html?redirect=${encodeURIComponent(page)}`;
      }
      return null;
    }
    return user;
  }

  function initAppShell(activeNavKey, options = {}) {
    const user = options.allowGuest ? S.getCurrentUser() : requireAuth(true);
    if (!options.allowGuest && !user) return null;

    const sidebarEl = document.getElementById('app-sidebar');
    const topbarEl = document.getElementById('app-topbar');

    const incomingCount = user ? S.getIncomingRequests(user.id).length : 0;
    const bookmarksCount = user ? S.getUserBookmarks(user.id).length : 0;

    if (sidebarEl) {
      const navItems = [
        { key: 'dashboard', label: 'Dashboard', href: 'dashboard.html', icon: 'fa-house' },
        { key: 'resources', label: 'Academic Resources', href: 'resources.html', icon: 'fa-book' },
        {
          key: 'peers',
          label: 'Peer Connect',
          href: 'peer-connect.html',
          icon: 'fa-user-group',
          badge: incomingCount > 0 ? incomingCount : ''
        },
        { key: 'upload', label: 'Upload Resource', href: 'upload-resource.html', icon: 'fa-cloud-arrow-up' },
        {
          key: 'bookmarks',
          label: 'My Bookmarks',
          href: 'bookmarks.html',
          icon: 'fa-bookmark',
          badge: bookmarksCount > 0 ? bookmarksCount : ''
        },
        { key: 'my-uploads', label: 'My Uploads', href: 'my-uploads.html', icon: 'fa-folder-open' },
        { key: 'profile', label: 'My Profile', href: 'profile.html', icon: 'fa-id-card' }
      ];

      sidebarEl.innerHTML = `
        <div class="sidebar-header">
          <a href="index.html" class="brand-logo">
            <span class="brand-mark">P</span>
            <span>Peer <em>Portal</em></span>
          </a>
          <button type="button" class="sidebar-close-btn" id="sidebar-close-btn" aria-label="Close sidebar">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
        <nav class="sidebar-nav" aria-label="Student Navigation">
          <div class="sidebar-section-label">Student Workspace</div>
          ${navItems
            .map(
              (item) => `
              <a href="${item.href}" class="sidebar-link ${activeNavKey === item.key ? 'active' : ''}">
                <i class="fa-solid ${item.icon}"></i>
                <span>${item.label}</span>
                ${item.badge !== '' && item.badge !== undefined ? `<span class="nav-badge">${item.badge}</span>` : ''}
              </a>`
            )
            .join('')}
          <div class="sidebar-section-label" style="margin-top:10px;">Explore</div>
          <a href="index.html" class="sidebar-link"><i class="fa-solid fa-globe"></i><span>Home Page</span></a>
          <a href="about.html" class="sidebar-link"><i class="fa-solid fa-circle-info"></i><span>About Project</span></a>
        </nav>
        <div class="sidebar-footer">
          ${
            user
              ? `<button type="button" class="sidebar-logout" id="sidebar-logout-btn">
                   <i class="fa-solid fa-right-from-bracket"></i>
                   <span>Logout</span>
                 </button>`
              : `<a href="login.html" class="sidebar-link active">
                   <i class="fa-solid fa-right-to-bracket"></i>
                   <span>Student Login</span>
                 </a>`
          }
        </div>
      `;
    }

    // Sidebar Overlay for Mobile
    let overlay = document.getElementById('sidebar-overlay');
    if (!overlay && sidebarEl) {
      overlay = document.createElement('div');
      overlay.id = 'sidebar-overlay';
      overlay.className = 'sidebar-overlay';
      document.body.appendChild(overlay);
    }

    if (topbarEl) {
      const notifications = user ? S.getNotifications(user.id) : [];
      const unreadCount = notifications.filter((n) => !n.read).length;

      topbarEl.innerHTML = `
        <div class="topbar-left">
          <button type="button" class="sidebar-toggle-btn" id="sidebar-toggle-btn" aria-label="Open menu">
            <i class="fa-solid fa-bars"></i>
          </button>
          <form class="topbar-search" id="topbar-search-form">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input type="search" id="topbar-search-input" placeholder="Quick search resources, subjects, or peers..." aria-label="Quick search">
          </form>
        </div>
        <div class="topbar-right">
          ${
            user
              ? `
                <button type="button" class="icon-btn" id="notif-bell-btn" aria-label="Notifications">
                  <i class="fa-regular fa-bell"></i>
                  ${unreadCount > 0 ? `<span class="notif-count" id="notif-unread-badge">${unreadCount}</span>` : ''}
                </button>
                <div class="dropdown-panel" id="notif-dropdown">
                  <div class="dropdown-header">
                    <span>Notifications</span>
                    <button type="button" class="link-red" id="mark-notifs-read-btn" style="font-size:0.78rem;">Mark all read</button>
                  </div>
                  <div class="dropdown-list" id="notif-dropdown-list">
                    ${
                      notifications.length
                        ? notifications
                            .map(
                              (n) => `
                              <a href="${S.escapeHTML(n.link || 'dashboard.html')}" class="dropdown-item ${n.read ? '' : 'unread'}">
                                <i class="fa-solid ${n.type === 'connection' ? 'fa-user-group' : 'fa-book'}" style="color:var(--primary-red); margin-top:3px;"></i>
                                <div>
                                  <div>${S.escapeHTML(n.text)}</div>
                                  <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:3px;">${S.formatDate(n.createdAt)}</div>
                                </div>
                              </a>`
                            )
                            .join('')
                        : `<div style="padding:20px; text-align:center; color:var(--text-secondary); font-size:0.85rem;">No notifications yet.</div>`
                    }
                  </div>
                </div>

                <button type="button" class="user-menu-trigger" id="profile-menu-btn">
                  ${renderAvatarHTML(user, 'avatar-sm')}
                  <span class="user-menu-name">${S.escapeHTML(user.fullName)}</span>
                  <i class="fa-solid fa-chevron-down" style="font-size:0.72rem; color:var(--text-secondary);"></i>
                </button>
                <div class="dropdown-panel profile-dropdown" id="profile-dropdown">
                  <div class="dropdown-header" style="flex-direction:column; align-items:flex-start; gap:2px;">
                    <span>${S.escapeHTML(user.fullName)}</span>
                    <span style="font-size:0.76rem; font-weight:500; color:var(--text-secondary);">${S.escapeHTML(user.usn)} • ${S.escapeHTML(user.department)}</span>
                  </div>
                  <a href="profile.html"><i class="fa-solid fa-id-card"></i> View Profile</a>
                  <a href="bookmarks.html"><i class="fa-solid fa-bookmark"></i> My Bookmarks</a>
                  <a href="my-uploads.html"><i class="fa-solid fa-folder-open"></i> My Uploads</a>
                  <button type="button" id="topbar-logout-btn"><i class="fa-solid fa-right-from-bracket"></i> Logout</button>
                </div>
              `
              : `
                <a href="login.html" class="btn btn-outline btn-sm">Login</a>
                <a href="signup.html" class="btn btn-primary btn-sm">Sign Up</a>
              `
          }
        </div>
      `;
    }

    // Bind sidebar drawer events
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    const closeBtn = document.getElementById('sidebar-close-btn');
    const closeSidebar = () => {
      if (sidebarEl) sidebarEl.classList.remove('open');
      if (overlay) overlay.classList.remove('open');
    };
    if (toggleBtn && sidebarEl) {
      toggleBtn.addEventListener('click', () => {
        sidebarEl.classList.add('open');
        if (overlay) overlay.classList.add('open');
      });
    }
    if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
    if (overlay) overlay.addEventListener('click', closeSidebar);

    // Topbar quick search
    const topSearchForm = document.getElementById('topbar-search-form');
    if (topSearchForm) {
      topSearchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = document.getElementById('topbar-search-input').value.trim();
        if (q) {
          window.location.href = `resources.html?q=${encodeURIComponent(q)}`;
        }
      });
    }

    // Notifications & Profile dropdowns
    const bellBtn = document.getElementById('notif-bell-btn');
    const notifDropdown = document.getElementById('notif-dropdown');
    const profileBtn = document.getElementById('profile-menu-btn');
    const profileDropdown = document.getElementById('profile-dropdown');

    if (bellBtn && notifDropdown) {
      bellBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (profileDropdown) profileDropdown.classList.remove('open');
        notifDropdown.classList.toggle('open');
      });
    }

    if (profileBtn && profileDropdown) {
      profileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (notifDropdown) notifDropdown.classList.remove('open');
        profileDropdown.classList.toggle('open');
      });
    }

    document.addEventListener('click', () => {
      if (notifDropdown) notifDropdown.classList.remove('open');
      if (profileDropdown) profileDropdown.classList.remove('open');
    });

    const markReadBtn = document.getElementById('mark-notifs-read-btn');
    if (markReadBtn && user) {
      markReadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        S.markAllNotificationsRead(user.id);
        const badge = document.getElementById('notif-unread-badge');
        if (badge) badge.remove();
        document.querySelectorAll('#notif-dropdown-list .dropdown-item').forEach((el) => {
          el.classList.remove('unread');
        });
        showToast('All notifications marked as read.', 'success');
      });
    }

    // Logout handlers
    const handleLogout = () => {
      S.clearUserSession();
      showToast('You have been logged out.', 'success');
      setTimeout(() => {
        window.location.href = 'login.html';
      }, 450);
    };
    const sidebarLogout = document.getElementById('sidebar-logout-btn');
    const topbarLogout = document.getElementById('topbar-logout-btn');
    if (sidebarLogout) sidebarLogout.addEventListener('click', handleLogout);
    if (topbarLogout) topbarLogout.addEventListener('click', handleLogout);

    return user;
  }

  /* --------------------------------------------------------------------------
     Shared Resource Preview & Real Download Handler
     -------------------------------------------------------------------------- */
  function ensurePreviewModal() {
    let modal = document.getElementById('pp-resource-preview-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'pp-resource-preview-modal';
      modal.className = 'modal-backdrop';
      modal.innerHTML = `
        <div class="modal modal-lg" role="dialog" aria-modal="true">
          <div class="modal-header">
            <div>
              <h3 class="modal-title" id="pp-preview-title">Resource Preview</h3>
              <div id="pp-preview-subtitle" style="font-size:0.82rem; color:var(--text-secondary); margin-top:2px;"></div>
            </div>
            <button type="button" class="modal-close" id="pp-preview-close" aria-label="Close preview">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
          <div class="modal-body" id="pp-preview-body"></div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline btn-sm" id="pp-preview-close-btn">Close</button>
            <button type="button" class="btn btn-primary btn-sm" id="pp-preview-download-btn">
              <i class="fa-solid fa-download"></i> Download File
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      const closeFn = () => {
        modal.classList.remove('open');
        const iframe = modal.querySelector('iframe');
        if (iframe && iframe.dataset.objUrl) {
          URL.revokeObjectURL(iframe.dataset.objUrl);
        }
      };
      document.getElementById('pp-preview-close').onclick = closeFn;
      document.getElementById('pp-preview-close-btn').onclick = closeFn;
      modal.onclick = (e) => {
        if (e.target === modal) closeFn();
      };
    }
    return modal;
  }

  async function previewResource(resourceId) {
    const resource = S.getAllResources().find((r) => r.id === resourceId);
    if (!resource) {
      showToast('Resource not found.', 'error');
      return;
    }

    const modal = ensurePreviewModal();
    document.getElementById('pp-preview-title').textContent = resource.title;
    document.getElementById('pp-preview-subtitle').textContent =
      `${resource.subject} • Sem ${resource.semester} • ${resource.department} • Uploaded by ${resource.uploadedByName}`;

    const bodyEl = document.getElementById('pp-preview-body');
    let previewAreaHTML = '';

    if (resource.hasStoredBlob) {
      try {
        const record = await S.FileVault.getFileBlob(resource.id);
        if (record && record.blob) {
          const isPdf =
            resource.fileType === 'PDF' ||
            (record.type && record.type.includes('pdf'));
          if (isPdf) {
            const url = URL.createObjectURL(record.blob);
            previewAreaHTML = `
              <div class="preview-box">
                <iframe class="preview-iframe" src="${url}" data-obj-url="${url}" title="PDF Preview"></iframe>
              </div>
            `;
          } else {
            previewAreaHTML = `
              <div class="preview-box">
                <div style="display:flex; align-items:center; gap:12px;">
                  <i class="fa-solid fa-file-lines" style="font-size:2rem; color:var(--primary-red);"></i>
                  <div>
                    <strong>${S.escapeHTML(record.name)}</strong>
                    <div class="form-hint">Stored in browser IndexedDB (${S.formatFileSize(record.size)}). Click Download File to open ${S.escapeHTML(resource.fileType)} in your viewer.</div>
                  </div>
                </div>
              </div>
            `;
          }
        }
      } catch (err) {
        console.warn('IndexedDB preview fallback:', err);
      }
    }

    if (!previewAreaHTML) {
      previewAreaHTML = `
        <div class="preview-box">
          <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; gap:10px; flex-wrap:wrap;">
            <span class="badge badge-dark"><i class="fa-solid fa-file"></i> ${S.escapeHTML(resource.fileName)} (${S.formatFileSize(resource.fileSize)})</span>
            <span class="badge badge-gray">Demonstration Outline Preview</span>
          </div>
          <pre style="white-space:pre-wrap; font-family:var(--font-body); font-size:0.9rem; color:var(--text-primary); background:var(--white); padding:16px; border-radius:8px; border:1px solid var(--border-color); line-height:1.6;">${S.escapeHTML(resource.previewSummary || resource.description)}</pre>
        </div>
      `;
    }

    bodyEl.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px;">
        <span class="badge badge-red">${S.escapeHTML(resource.category)}</span>
        <span class="badge badge-gray">${S.escapeHTML(resource.fileType)}</span>
        <span class="badge badge-gray">${S.escapeHTML(resource.department)} • Sem ${S.escapeHTML(resource.semester)}</span>
        <span class="badge badge-gray"><i class="fa-solid fa-download"></i> ${resource.downloads || 0} downloads</span>
        <span class="badge badge-gray">${S.formatDate(resource.uploadDate)}</span>
      </div>
      <p style="color:var(--text-primary); font-size:0.94rem; margin-bottom:12px;">${S.escapeHTML(resource.description)}</p>
      ${
        resource.keywords && resource.keywords.length
          ? `<div class="tag-list" style="margin-bottom:8px;">${resource.keywords
              .map((k) => `<span class="skill-tag">#${S.escapeHTML(k)}</span>`)
              .join('')}</div>`
          : ''
      }
      ${previewAreaHTML}
    `;

    document.getElementById('pp-preview-download-btn').onclick = () => {
      downloadResource(resource.id);
    };

    modal.classList.add('open');
  }

  async function downloadResource(resourceId) {
    const resources = S.getAllResources();
    const resource = resources.find((r) => r.id === resourceId);
    if (!resource) {
      showToast('Resource not found.', 'error');
      return;
    }

    let blob = null;
    let downloadName = resource.fileName || `${resource.title}.txt`;

    if (resource.hasStoredBlob) {
      try {
        const record = await S.FileVault.getFileBlob(resource.id);
        if (record && record.blob) {
          blob = record.blob;
          downloadName = record.name || downloadName;
        }
      } catch (err) {
        console.warn('IndexedDB download fallback:', err);
      }
    }

    if (!blob) {
      const content = [
        'PEER PORTAL — ACADEMIC RESOURCE DEMONSTRATION FILE',
        '==================================================',
        `Title:       ${resource.title}`,
        `Subject:     ${resource.subject}`,
        `Category:    ${resource.category}`,
        `Department:  ${resource.department} (Semester ${resource.semester})`,
        `Uploaded By: ${resource.uploadedByName}`,
        `Upload Date: ${resource.uploadDate}`,
        '',
        'DESCRIPTION',
        '-----------',
        resource.description,
        '',
        'RESOURCE OUTLINE / NOTES',
        '------------------------',
        resource.previewSummary || resource.description,
        '',
        '(Note: Seeded sample resources export a study-outline summary file; files uploaded via Upload Resource store and download the actual binary file via IndexedDB.)'
      ].join('\n');

      blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      downloadName = downloadName.replace(/\.(pdf|docx?|pptx?)$/i, '') + '_StudyOutline.txt';
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    // Increment download counter in localStorage
    S.updateData(
      S.STORAGE_KEYS.RESOURCES,
      (list) =>
        (list || []).map((r) =>
          r.id === resourceId ? { ...r, downloads: (r.downloads || 0) + 1 } : r
        ),
      []
    );

    showToast(`Downloading "${downloadName}"`, 'success');
    document.dispatchEvent(new CustomEvent('pp:resources-updated'));
  }

  /* --------------------------------------------------------------------------
     Home Page Initialization (index.html)
     -------------------------------------------------------------------------- */
  function initHomePage() {
    const statsEls = {
      resources: document.getElementById('home-stat-resources'),
      students: document.getElementById('home-stat-students'),
      skills: document.getElementById('home-stat-skills'),
      connections: document.getElementById('home-stat-connections')
    };

    if (!statsEls.resources) return;

    const students = S.getAllStudents();
    const resources = S.getAllResources().filter((r) => r.visibility !== 'Private');
    const connections = S.getConnections().filter((c) => c.status === 'accepted');

    const uniqueSkills = new Set();
    students.forEach((st) => {
      S.getCombinedSkills(st).forEach((_, k) => uniqueSkills.add(k));
    });

    statsEls.resources.textContent = resources.length;
    statsEls.students.textContent = students.length;
    statsEls.skills.textContent = uniqueSkills.size;
    statsEls.connections.textContent = connections.length + 24;

    // Render 6 Academic Resource Categories
    const catGrid = document.getElementById('home-categories-grid');
    if (catGrid) {
      const categories = S.getActiveCategories().slice(0, 6);
      catGrid.innerHTML = categories
        .map(
          (cat) => `
          <article class="card card-hover" style="display:flex; flex-direction:column;">
            <div class="icon-box"><i class="fa-solid ${S.escapeHTML(cat.icon || 'fa-book')}"></i></div>
            <h3 style="font-size:1.15rem; margin-bottom:8px;">${S.escapeHTML(cat.name)}</h3>
            <p style="color:var(--text-secondary); font-size:0.92rem; margin-bottom:20px; flex:1;">
              ${S.escapeHTML(cat.description)}
            </p>
            <a href="resources.html?category=${encodeURIComponent(cat.name)}" class="btn btn-outline-red btn-sm" style="align-self:flex-start;">
              Explore <i class="fa-solid fa-arrow-right"></i>
            </a>
          </article>
        `
        )
        .join('');
    }

    // Render Sample Peer Connect Cards (3 students)
    const peersGrid = document.getElementById('home-peers-grid');
    if (peersGrid) {
      const samplePeers = students.slice(0, 3);
      peersGrid.innerHTML = samplePeers
        .map((st) => {
          const skills = [...(st.programmingLanguages || []), ...(st.technicalSkills || [])].slice(0, 4);
          const interests = (st.interests || []).slice(0, 2);
          return `
            <article class="card card-hover" style="display:flex; flex-direction:column; gap:14px;">
              <div style="display:flex; align-items:center; gap:12px;">
                ${renderAvatarHTML(st, 'avatar-md')}
                <div>
                  <h3 style="font-size:1.06rem;">${S.escapeHTML(st.fullName)}</h3>
                  <div style="font-size:0.82rem; color:var(--text-secondary);">
                    ${S.escapeHTML(st.department)} • Semester ${S.escapeHTML(st.semester)}
                  </div>
                </div>
              </div>
              <div>
                <div class="peer-block-label">Technical Skills</div>
                <div class="tag-list">
                  ${skills.map((sk) => `<span class="skill-tag">${S.escapeHTML(sk)}</span>`).join('')}
                </div>
              </div>
              <div>
                <div class="peer-block-label">Interests</div>
                <div class="tag-list">
                  ${interests.map((it) => `<span class="badge badge-red">${S.escapeHTML(it)}</span>`).join('')}
                </div>
              </div>
              <a href="profile.html?id=${encodeURIComponent(st.id)}" class="btn btn-secondary btn-sm" style="margin-top:auto;">
                View Profile <i class="fa-solid fa-arrow-up-right-from-square"></i>
              </a>
            </article>
          `;
        })
        .join('');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindModalCloseHandlers();
    initPublicNavbar();
    initHomePage();
  });

  global.PeerPortalUI = {
    showToast,
    openModal,
    closeModal,
    confirmDialog,
    renderAvatarHTML,
    requireAuth,
    initAppShell,
    previewResource,
    downloadResource
  };
})(window);
