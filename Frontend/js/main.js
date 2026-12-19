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
     Avatar Renderer Helper (with graceful broken-image fallback to initials)
     -------------------------------------------------------------------------- */
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !img.hasAttribute('data-avatar-fallback')) return;
      const box = img.closest('.avatar');
      if (!box) return;
      const initials = box.getAttribute('data-avatar-initials') || 'PP';
      box.textContent = initials;
    },
    true
  );

  function renderAvatarHTML(student, sizeClass = '') {
    const name = student ? student.fullName : 'Guest';
    const initials = S.getInitials(name);
    const resolvedAvatar = student && student.avatar && typeof S.resolveAvatarUrl === 'function'
      ? S.resolveAvatarUrl(student.avatar)
      : (student && student.avatar) || '';

    if (resolvedAvatar) {
      return `<div class="avatar ${sizeClass}" data-avatar-initials="${S.escapeHTML(initials)}"><img src="${S.escapeHTML(resolvedAvatar)}" alt="${S.escapeHTML(name)}" data-avatar-fallback="1"></div>`;
    }
    return `<div class="avatar ${sizeClass}" data-avatar-initials="${S.escapeHTML(initials)}">${S.escapeHTML(initials)}</div>`;
  }

  /* --------------------------------------------------------------------------
     Public Navbar (index.html, about.html)
     -------------------------------------------------------------------------- */
  async function initPublicNavbar() {
    const loader = global.PeerPortalLoader;
    if (loader) loader.holdInitialLoad('public-nav');
    try {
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

      // Update nav auth buttons if a user is already signed in via backend session
      const user = await S.fetchCurrentUser();
      const navActions = document.getElementById('public-nav-actions');
      const mobileActions = document.getElementById('mobile-nav-actions');
      const targetDashboard = user && user.role === 'admin' ? 'admin.html' : 'dashboard.html';
      const targetLabel = user && user.role === 'admin' ? 'Admin Portal' : 'Dashboard';

      // Hide protected navigation links for guests
      if (!user) {
        document
          .querySelectorAll(
            '.nav-links a[href="peer-connect.html"], .mobile-menu a[href="peer-connect.html"], .footer-links a[href="peer-connect.html"], .footer-links a[href="upload-resource.html"], .footer-links a[href="bookmarks.html"], .footer-links a[href="dashboard.html"]'
          )
          .forEach((link) => {
            const li = link.closest('li');
            if (li) li.classList.add('hidden');
            else link.classList.add('hidden');
          });
      }

      if (user && navActions) {
        navActions.innerHTML = `
          <a href="${targetDashboard}" class="btn btn-outline btn-sm">
            <i class="fa-solid fa-gauge-high"></i> ${targetLabel}
          </a>
          <button type="button" class="btn btn-primary btn-sm" id="public-logout-btn">
            <i class="fa-solid fa-right-from-bracket"></i> Logout
          </button>
        `;
        const logoutBtn = document.getElementById('public-logout-btn');
        if (logoutBtn) {
          logoutBtn.addEventListener('click', async () => {
            await S.logoutUser();
            showToast('Logged out successfully.', 'success');
            setTimeout(() => {
              if (loader) loader.showPageLoader('Signing out...', { animateIn: true });
              window.location.href = 'index.html';
            }, 500);
          });
        }
      }

      if (user && mobileActions) {
        mobileActions.innerHTML = `
          <a href="${targetDashboard}" class="btn btn-primary btn-block">Go to ${targetLabel} (${S.escapeHTML(user.fullName.split(' ')[0])})</a>
        `;
      }
    } finally {
      if (loader) loader.releaseInitialLoad('public-nav');
    }
  }

  /* --------------------------------------------------------------------------
     Authenticated App Shell (Sidebar + Topbar)
     -------------------------------------------------------------------------- */
  async function requireAuth(redirectBack = true) {
    const user = await S.fetchCurrentUser();
    if (!user) {
      if (redirectBack) {
        const page = window.location.pathname.split('/').pop() || 'dashboard.html';
        window.location.replace(`login.html?redirect=${encodeURIComponent(page)}`);
      }
      return null;
    }
    return user;
  }

  let pageshowBound = false;

  async function initAppShell(activeNavKey, options = {}) {
    const loader = global.PeerPortalLoader;
    let redirecting = false;
    if (loader) loader.holdInitialLoad('app-shell');

    try {
      const appShell = document.querySelector('.app-shell');
      if (!options.allowGuest && appShell) {
        appShell.style.visibility = 'hidden';
      }

      const user = options.allowGuest ? await S.fetchCurrentUser() : await requireAuth(true);
      if (!options.allowGuest && !user) {
        redirecting = true;
        return null;
      }

      if (appShell) {
        appShell.style.visibility = 'visible';
      }

      // Re-check authentication when restored from browser Back/Forward cache (bfcache)
      if (!pageshowBound && !options.allowGuest) {
        pageshowBound = true;
        window.addEventListener('pageshow', async (event) => {
          if (event.persisted && appShell) {
            appShell.style.visibility = 'hidden';
          }
          const activeUser = await S.fetchCurrentUser();
          if (!activeUser) {
            const page = window.location.pathname.split('/').pop() || 'dashboard.html';
            window.location.replace(`login.html?redirect=${encodeURIComponent(page)}`);
            return;
          }
          if (appShell) {
            appShell.style.visibility = 'visible';
          }
          if (loader) loader.hidePageLoader(true);
        });
      }

    const sidebarEl = document.getElementById('app-sidebar');
    const topbarEl = document.getElementById('app-topbar');

    let incomingCount = 0;
    let bookmarksCount = 0;
    let notifications = [];

    if (user) {
      if (user.role === 'student') {
        const [reqsRes, bmRes, notifRes] = await Promise.all([
          S.fetchIncomingConnectionRequests().catch(() => []),
          S.fetchBookmarks().catch(() => []),
          S.fetchNotifications().catch(() => [])
        ]);
        incomingCount = reqsRes.length;
        bookmarksCount = bmRes.length;
        notifications = notifRes;
      } else {
        notifications = await S.fetchNotifications().catch(() => []);
      }
    }

    if (sidebarEl) {
      const navItems = user
        ? [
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
          ]
        : [
            { key: 'resources', label: 'Academic Resources', href: 'resources.html', icon: 'fa-book' }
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
              <a href="${item.href}" class="sidebar-link ${activeNavKey === item.key ? 'active' : ''}" title="${item.label}">
                <i class="fa-solid ${item.icon}"></i>
                <span>${item.label}</span>
                ${item.badge !== '' && item.badge !== undefined ? `<span class="nav-badge">${item.badge}</span>` : ''}
              </a>`
            )
            .join('')}
          <div class="sidebar-section-label" style="margin-top:10px;">Explore</div>
          <a href="index.html" class="sidebar-link" title="Home Page"><i class="fa-solid fa-globe"></i><span>Home Page</span></a>
          <a href="about.html" class="sidebar-link" title="About Project"><i class="fa-solid fa-circle-info"></i><span>About Project</span></a>
        </nav>
        <div class="sidebar-footer">
          ${
            user
              ? `<button type="button" class="sidebar-logout" id="sidebar-logout-btn" title="Logout">
                   <i class="fa-solid fa-right-from-bracket"></i>
                   <span>Logout</span>
                 </button>`
              : `<a href="login.html" class="sidebar-link active" title="Student Login">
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
      const unreadCount = notifications.filter((n) => !n.read).length;

      topbarEl.innerHTML = `
        <div class="topbar-left">
          <button type="button" class="sidebar-toggle-btn" id="sidebar-toggle-btn" aria-label="Toggle navigation menu" aria-expanded="true">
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
                              <a href="${S.escapeHTML(n.link || 'dashboard.html')}" class="dropdown-item ${n.read ? '' : 'unread'}" data-notif-id="${S.escapeHTML(n.id)}">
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
                    <span style="font-size:0.76rem; font-weight:500; color:var(--text-secondary);">${S.escapeHTML(user.usn || (user.role === 'admin' ? 'ADMIN' : ''))} • ${S.escapeHTML(user.department || (user.role === 'admin' ? 'Administration' : ''))}</span>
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

    // Bind sidebar drawer & desktop compact toggle events
    const shellEl = document.querySelector('.app-shell');
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    const closeBtn = document.getElementById('sidebar-close-btn');
    const isDesktopViewport = () => window.innerWidth > 960;

    const syncToggleAria = () => {
      if (!toggleBtn) return;
      if (isDesktopViewport()) {
        const collapsed = shellEl ? shellEl.classList.contains('sidebar-collapsed') : false;
        toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        toggleBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
      } else {
        const open = sidebarEl ? sidebarEl.classList.contains('open') : false;
        toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        toggleBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
      }
    };

    if (shellEl && localStorage.getItem('pp_sidebar_collapsed') === '1') {
      shellEl.classList.add('sidebar-collapsed');
    }
    syncToggleAria();

    const closeSidebar = () => {
      if (sidebarEl) sidebarEl.classList.remove('open');
      if (overlay) overlay.classList.remove('open');
      syncToggleAria();
    };

    if (toggleBtn && sidebarEl) {
      toggleBtn.addEventListener('click', () => {
        if (isDesktopViewport() && shellEl) {
          const collapsed = shellEl.classList.toggle('sidebar-collapsed');
          localStorage.setItem('pp_sidebar_collapsed', collapsed ? '1' : '0');
          syncToggleAria();
          return;
        }
        const willOpen = !sidebarEl.classList.contains('open');
        sidebarEl.classList.toggle('open', willOpen);
        if (overlay) overlay.classList.toggle('open', willOpen);
        syncToggleAria();
      });
    }
    if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
    if (overlay) overlay.addEventListener('click', closeSidebar);
    if (sidebarEl) {
      sidebarEl.querySelectorAll('.sidebar-link').forEach((link) => {
        link.addEventListener('click', () => {
          if (!isDesktopViewport()) closeSidebar();
        });
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebarEl && sidebarEl.classList.contains('open')) {
        closeSidebar();
      }
    });
    window.addEventListener('resize', () => {
      if (isDesktopViewport() && sidebarEl && sidebarEl.classList.contains('open')) {
        closeSidebar();
      } else {
        syncToggleAria();
      }
    });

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

    const notifListEl = document.getElementById('notif-dropdown-list');
    if (notifListEl && user) {
      notifListEl.addEventListener('click', async (e) => {
        const item = e.target.closest('[data-notif-id]');
        if (!item) return;
        const notifId = item.getAttribute('data-notif-id');
        if (!notifId || !item.classList.contains('unread')) return;
        try {
          await S.markNotificationRead(notifId);
          item.classList.remove('unread');
          const remaining = notifListEl.querySelectorAll('.dropdown-item.unread').length;
          const badge = document.getElementById('notif-unread-badge');
          if (badge) {
            if (remaining > 0) badge.textContent = remaining;
            else badge.remove();
          }
        } catch {
          // Ignore mark-read failure on navigation
        }
      });
    }

    const markReadBtn = document.getElementById('mark-notifs-read-btn');
    if (markReadBtn && user) {
      markReadBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const unreadItems = Array.from(
          document.querySelectorAll('#notif-dropdown-list .dropdown-item.unread[data-notif-id]')
        );
        if (unreadItems.length === 0) {
          showToast('All notifications are already read.', 'info');
          return;
        }
        try {
          await Promise.all(
            unreadItems.map((el) => S.markNotificationRead(el.getAttribute('data-notif-id')))
          );
          unreadItems.forEach((el) => el.classList.remove('unread'));
          const badge = document.getElementById('notif-unread-badge');
          if (badge) badge.remove();
          showToast('All notifications marked as read.', 'success');
        } catch (err) {
          showToast((err && err.message) || 'Failed to mark notifications as read.', 'error');
        }
      });
    }

    // Logout handlers
    const handleLogout = async () => {
      await S.logoutUser();
      showToast('You have been logged out.', 'success');
      setTimeout(() => {
        if (loader) loader.showPageLoader('Signing out...', { animateIn: true });
        window.location.href = 'login.html';
      }, 450);
    };
    const sidebarLogout = document.getElementById('sidebar-logout-btn');
    const topbarLogout = document.getElementById('topbar-logout-btn');
    if (sidebarLogout) sidebarLogout.addEventListener('click', handleLogout);
    if (topbarLogout) topbarLogout.addEventListener('click', handleLogout);

    return user;
    } finally {
      if (loader && !redirecting) loader.releaseInitialLoad('app-shell');
    }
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
            <button type="button" class="btn btn-ghost btn-sm hidden" id="pp-preview-report-btn" style="margin-right:auto; color:var(--text-secondary);">
              <i class="fa-regular fa-flag"></i> Report Resource
            </button>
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

  function extractFilenameFromDisposition(disposition, fallbackName) {
    if (!disposition) return fallbackName;
    const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (utf8Match && utf8Match[1]) {
      try {
        return decodeURIComponent(utf8Match[1].trim());
      } catch {
        // fallback below
      }
    }
    const asciiMatch = disposition.match(/filename="?([^";]+)"?/i);
    if (asciiMatch && asciiMatch[1]) {
      return asciiMatch[1].trim();
    }
    return fallbackName;
  }

  function revokePreviewIframeUrl(modal) {
    if (!modal) return;
    const iframe = modal.querySelector('iframe');
    if (iframe && iframe.dataset.objUrl) {
      URL.revokeObjectURL(iframe.dataset.objUrl);
      delete iframe.dataset.objUrl;
    }
  }

  async function previewResource(resourceId) {
    const currentUser = await S.fetchCurrentUser();
    if (!currentUser) {
      showToast('Please log in to preview academic resources.', 'warning');
      setTimeout(() => {
        const page = window.location.pathname.split('/').pop() || 'resources.html';
        window.location.href = `login.html?redirect=${encodeURIComponent(page)}`;
      }, 450);
      return;
    }

    const modal = ensurePreviewModal();
    revokePreviewIframeUrl(modal);

    const titleEl = document.getElementById('pp-preview-title');
    const subEl = document.getElementById('pp-preview-subtitle');
    const bodyEl = document.getElementById('pp-preview-body');
    const dlBtn = document.getElementById('pp-preview-download-btn');
    const reportBtn = document.getElementById('pp-preview-report-btn');

    if (reportBtn) {
      reportBtn.classList.add('hidden');
      reportBtn.onclick = null;
    }

    titleEl.textContent = 'Loading Resource Preview...';
    subEl.textContent = '';
    bodyEl.innerHTML = `
      <div class="preview-box" style="text-align:center; padding:36px;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size:1.6rem; color:var(--primary-red); margin-bottom:10px;"></i>
        <div style="color:var(--text-secondary);">Fetching resource details...</div>
      </div>
    `;
    if (dlBtn) {
      dlBtn.disabled = true;
      dlBtn.innerHTML = '<i class="fa-solid fa-download"></i> Download File';
    }
    modal.classList.add('open');

    let resource = null;
    try {
      resource = await S.fetchResourceById(resourceId);
    } catch (err) {
      const msg = (err && err.message) || 'Failed to load resource.';
      titleEl.textContent = 'Preview Unavailable';
      bodyEl.innerHTML = `
        <div class="preview-box" style="text-align:center; padding:28px;">
          <i class="fa-solid fa-circle-exclamation" style="font-size:1.8rem; color:var(--primary-red); margin-bottom:10px;"></i>
          <p style="color:var(--text-primary); margin:0;">${S.escapeHTML(msg)}</p>
        </div>
      `;
      showToast(msg, 'error');
      return;
    }

    if (!resource) {
      titleEl.textContent = 'Resource Not Found';
      bodyEl.innerHTML = `
        <div class="preview-box" style="text-align:center; padding:28px;">
          <p style="margin:0;">Resource not found.</p>
        </div>
      `;
      showToast('Resource not found.', 'error');
      return;
    }

    titleEl.textContent = resource.title;
    subEl.textContent = `${resource.subject} • Sem ${resource.semester} • ${resource.department} • Uploaded by ${resource.uploadedByName}`;

    let previewAreaHTML = '';
    try {
      const { blob } = await S.fetchResourcePreviewBlob(resource.id);
      const url = URL.createObjectURL(blob);
      previewAreaHTML = `
        <div class="preview-box">
          <iframe class="preview-iframe" src="${url}" data-obj-url="${url}" title="PDF Preview"></iframe>
        </div>
      `;
    } catch (err) {
      const status = err && err.status;
      const msg =
        status === 415
          ? `Inline browser preview is only supported for PDF files (${S.escapeHTML(resource.fileType)}). Click Download File below to view it.`
          : (err && err.message) || 'Preview is unavailable for this file.';
      previewAreaHTML = `
        <div class="preview-box">
          <div style="display:flex; align-items:center; gap:12px;">
            <i class="fa-solid fa-file-lines" style="font-size:2rem; color:var(--primary-red);"></i>
            <div>
              <strong>${S.escapeHTML(resource.fileName)} (${S.formatFileSize(resource.fileSize)})</strong>
              <div class="form-hint" style="margin-top:4px;">${S.escapeHTML(msg)}</div>
            </div>
          </div>
        </div>
      `;
      if (status && status !== 415) {
        showToast(msg, 'error');
      }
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

    if (dlBtn) {
      dlBtn.disabled = false;
      dlBtn.onclick = () => {
        downloadResource(resource.id);
      };
    }

    if (
      reportBtn &&
      currentUser &&
      currentUser.role === 'student' &&
      Number(resource.uploadedById) !== Number(currentUser.id)
    ) {
      reportBtn.classList.remove('hidden');
      reportBtn.onclick = () => {
        openReportModal({
          type: 'resource',
          targetId: resource.id,
          targetLabel: resource.title
        });
      };
    }
  }

  /* --------------------------------------------------------------------------
     Shared Report Modal (Resource & Student Reporting)
     -------------------------------------------------------------------------- */
  function ensureReportModal() {
    let modal = document.getElementById('pp-report-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'pp-report-modal';
      modal.className = 'modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'pp-report-title');
      modal.innerHTML = `
        <div class="modal modal-sm">
          <div class="modal-header">
            <h3 class="modal-title" id="pp-report-title">Report Content</h3>
            <button type="button" class="modal-close" id="pp-report-close" aria-label="Close">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
          <form id="pp-report-form" novalidate>
            <div class="modal-body">
              <p id="pp-report-subtitle" style="font-size:0.88rem; color:var(--text-secondary); margin-bottom:14px;"></p>
              <div class="form-group">
                <label for="pp-report-reason" class="form-label">Reason <span class="required">*</span></label>
                <select id="pp-report-reason" class="form-select" required>
                  <option value="">Select a reason</option>
                  <option value="Inappropriate content">Inappropriate content</option>
                  <option value="Copyright violation">Copyright violation</option>
                  <option value="Incorrect or misleading information">Incorrect or misleading information</option>
                  <option value="Spam or duplicate resource">Spam or duplicate resource</option>
                  <option value="Broken or inaccessible resource">Broken or inaccessible resource</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div class="form-group" style="margin-bottom:8px;">
                <label for="pp-report-details" class="form-label">Additional Details (Optional)</label>
                <textarea id="pp-report-details" class="form-textarea" rows="3" maxlength="1000" placeholder="Share helpful context for the administrator..."></textarea>
              </div>
              <div class="error-text" id="pp-report-error"></div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline btn-sm" id="pp-report-cancel">Cancel</button>
              <button type="submit" class="btn btn-primary btn-sm" id="pp-report-submit">
                <i class="fa-solid fa-flag"></i> Submit Report
              </button>
            </div>
          </form>
        </div>
      `;
      document.body.appendChild(modal);

      const closeReport = () => closeModal('pp-report-modal');
      document.getElementById('pp-report-close').onclick = closeReport;
      document.getElementById('pp-report-cancel').onclick = closeReport;
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeReport();
      });
    }
    return modal;
  }

  async function openReportModal({ type, targetId, targetLabel }) {
    const currentUser = await S.fetchCurrentUser();
    if (!currentUser) {
      showToast('Please log in to submit a report.', 'warning');
      setTimeout(() => {
        const page = window.location.pathname.split('/').pop() || 'resources.html';
        window.location.href = `login.html?redirect=${encodeURIComponent(page)}`;
      }, 450);
      return;
    }

    if (currentUser.role !== 'student') {
      showToast('Only student accounts can submit reports.', 'warning');
      return;
    }

    ensureReportModal();
    const form = document.getElementById('pp-report-form');
    const titleEl = document.getElementById('pp-report-title');
    const subEl = document.getElementById('pp-report-subtitle');
    const reasonEl = document.getElementById('pp-report-reason');
    const detailsEl = document.getElementById('pp-report-details');
    const errEl = document.getElementById('pp-report-error');
    const submitBtn = document.getElementById('pp-report-submit');

    const isStudentReport = type === 'student';
    titleEl.textContent = isStudentReport ? 'Report Student' : 'Report Resource';
    subEl.textContent = isStudentReport
      ? `Reporting student profile: ${targetLabel || 'Student'}`
      : `Reporting resource: ${targetLabel || 'Academic Resource'}`;
    reasonEl.value = '';
    detailsEl.value = '';
    errEl.textContent = '';
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<i class="fa-solid fa-flag"></i> Submit Report';

    let isSubmitting = false;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (isSubmitting) return;
      errEl.textContent = '';

      const reason = reasonEl.value.trim();
      const details = detailsEl.value.trim();
      if (!reason) {
        errEl.textContent = 'Please select a reporting reason.';
        return;
      }

      isSubmitting = true;
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';

      try {
        if (isStudentReport) {
          await S.submitStudentReport(targetId, { reason, details });
        } else {
          await S.submitResourceReport(targetId, { reason, details });
        }
        closeModal('pp-report-modal');
        showToast('Report submitted for administrator review.', 'success');
      } catch (err) {
        const msg = (err && err.message) || 'Failed to submit report.';
        errEl.textContent = msg;
        showToast(msg, err && err.status === 409 ? 'warning' : 'error');
      } finally {
        isSubmitting = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-flag"></i> Submit Report';
      }
    };

    openModal('pp-report-modal');
  }

  async function downloadResource(resourceId) {
    const currentUser = await S.fetchCurrentUser();
    if (!currentUser) {
      showToast('Please log in to download academic resources.', 'warning');
      setTimeout(() => {
        window.location.href = 'login.html?redirect=resources.html';
      }, 450);
      return;
    }

    try {
      const { blob, contentDisposition } = await S.fetchResourceDownloadBlob(resourceId);
      const downloadName = extractFilenameFromDisposition(
        contentDisposition,
        `resource_${resourceId}`
      );

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      showToast(`Downloading "${downloadName}"`, 'success');
      setTimeout(() => {
        document.dispatchEvent(new CustomEvent('pp:resources-updated'));
      }, 200);
    } catch (err) {
      showToast((err && err.message) || 'Failed to download resource.', 'error');
    }
  }

  /* --------------------------------------------------------------------------
     Home Page Initialization (index.html)
     -------------------------------------------------------------------------- */
  async function initHomePage() {
    const statsEls = {
      resources: document.getElementById('home-stat-resources'),
      students: document.getElementById('home-stat-students'),
      skills: document.getElementById('home-stat-skills'),
      connections: document.getElementById('home-stat-connections')
    };

    if (!statsEls.resources) return;

    const loader = global.PeerPortalLoader;
    if (loader) loader.holdInitialLoad('home-page');

    try {
      // Reset placeholder numbers while loading from backend
      statsEls.resources.textContent = '0';
      statsEls.students.textContent = '0';
      statsEls.skills.textContent = '0';
      statsEls.connections.textContent = '0';

      const [currentUser, publicStats, categories] = await Promise.all([
        S.fetchCurrentUser(),
        S.fetchPublicStats().catch(() => null),
        S.fetchCategories().catch(() => null)
      ]);

      if (publicStats) {
        statsEls.resources.textContent = publicStats.totalResources ?? 0;
        statsEls.students.textContent = publicStats.totalStudents ?? 0;
        statsEls.skills.textContent = publicStats.totalSkills ?? 0;
        statsEls.connections.textContent = publicStats.totalConnections ?? 0;
      }

      // Render up to 6 Active Resource Categories from backend
      const catGrid = document.getElementById('home-categories-grid');
      if (catGrid) {
        if (!categories) {
          catGrid.innerHTML = `
            <div class="card" style="grid-column: 1 / -1; text-align:center; padding:28px;">
              <p style="color:var(--text-secondary); margin:0;">Unable to load resource categories right now.</p>
            </div>
          `;
        } else {
          catGrid.innerHTML = categories
            .slice(0, 6)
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
      }

      // Render Sample Peer Connect Cards only for authenticated students; guests see a login prompt
      const peersGrid = document.getElementById('home-peers-grid');
      if (peersGrid) {
        if (!currentUser || currentUser.role !== 'student') {
          peersGrid.innerHTML = `
            <div class="card" style="grid-column: 1 / -1; text-align:center; padding:32px;">
              <div class="icon-box" style="margin:0 auto 14px;"><i class="fa-solid fa-lock"></i></div>
              <h3 style="font-size:1.15rem; margin-bottom:8px;">Student Profiles &amp; Peer Discovery Require Sign In</h3>
              <p style="color:var(--text-secondary); font-size:0.92rem; max-width:520px; margin:0 auto 18px;">
                Sign in or create a student account to view peer profiles, skill matches, and send collaboration requests.
              </p>
              <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
                <a href="login.html" class="btn btn-primary btn-sm">Student Login</a>
                <a href="signup.html" class="btn btn-outline btn-sm">Create Account</a>
              </div>
            </div>
          `;
        } else {
          let samplePeers = [];
          try {
            samplePeers = (await S.fetchPeerSuggestions()).slice(0, 3);
          } catch {
            samplePeers = [];
          }

          if (samplePeers.length === 0) {
            peersGrid.innerHTML = `
              <div class="card" style="grid-column: 1 / -1; text-align:center; padding:28px;">
                <p style="color:var(--text-secondary); margin:0;">No peer suggestions available yet. Explore Peer Connect to discover students.</p>
              </div>
            `;
          } else {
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
      }
    } finally {
      if (loader) loader.releaseInitialLoad('home-page');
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
    downloadResource,
    openReportModal
  };
})(window);
