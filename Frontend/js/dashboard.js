/**
 * ============================================================================
 * PEER PORTAL — STUDENT DASHBOARD (dashboard.js)
 * ============================================================================
 * Fetches live student KPIs, recent resources, suggested peers, incoming
 * connection requests, and recent notifications from the backend REST APIs.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await UI.initAppShell('dashboard');
    if (!user) return;

    if (user.role === 'admin') {
      document.querySelector('.app-content').innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i class="fa-solid fa-shield-halved"></i></div>
          <h3>Administrator Account</h3>
          <p>You are signed in as an administrator. Use the Admin Console to manage the platform.</p>
          <a href="admin.html" class="btn btn-primary btn-sm">Open Admin Console</a>
        </div>
      `;
      return;
    }

    let bookmarkedIds = new Set();

    function syncSidebarCounts(bookmarksCount, incomingCount) {
      const bmLink = document.querySelector('.sidebar-link[href="bookmarks.html"]');
      if (bmLink) {
        let badge = bmLink.querySelector('.nav-badge');
        if (bookmarksCount > 0) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'nav-badge';
            bmLink.appendChild(badge);
          }
          badge.textContent = bookmarksCount;
        } else if (badge) {
          badge.remove();
        }
      }

      const peerLink = document.querySelector('.sidebar-link[href="peer-connect.html"]');
      if (peerLink) {
        let badge = peerLink.querySelector('.nav-badge');
        if (incomingCount > 0) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'nav-badge';
            peerLink.appendChild(badge);
          }
          badge.textContent = incomingCount;
        } else if (badge) {
          badge.remove();
        }
      }
    }

    async function renderDashboard() {
      const welcomeTitle = document.getElementById('dash-welcome-title');
      if (welcomeTitle) {
        welcomeTitle.textContent = `Welcome Back, ${user.fullName}!`;
      }

      const metaEl = document.getElementById('dash-student-meta');
      if (metaEl) {
        metaEl.innerHTML = `<span class="badge badge-red">${S.escapeHTML(user.usn || '')} • ${S.escapeHTML(user.department || '')} • Sem ${S.escapeHTML(user.semester || '')}</span>`;
      }

      const recentResourcesEl = document.getElementById('dash-recent-resources');
      const recommendedEl = document.getElementById('dash-recommended-peers');
      const reqEl = document.getElementById('dash-incoming-requests');
      const actEl = document.getElementById('dash-activity-list');

      recentResourcesEl.innerHTML = `<div style="padding:18px; color:var(--text-secondary); font-size:0.88rem;"><i class="fa-solid fa-spinner fa-spin"></i> Loading recent resources...</div>`;
      recommendedEl.innerHTML = `<div style="padding:18px; color:var(--text-secondary); font-size:0.88rem;"><i class="fa-solid fa-spinner fa-spin"></i> Loading peer suggestions...</div>`;

      let resources = [];
      let myUploads = [];
      let bookmarks = [];
      let peers = [];
      let suggestions = [];
      let requests = [];
      let notifications = [];

      try {
        [resources, myUploads, bookmarks, peers, suggestions, requests, notifications] =
          await Promise.all([
            S.fetchResources({ sort: 'newest' }),
            S.fetchMyUploads(),
            S.fetchBookmarks(),
            S.fetchPeers({}),
            S.fetchPeerSuggestions(),
            S.fetchIncomingConnectionRequests(),
            S.fetchNotifications()
          ]);
      } catch (err) {
        const msg = (err && err.message) || 'Failed to load dashboard data.';
        UI.showToast(msg, 'error');
        recentResourcesEl.innerHTML = `<div class="empty-state" style="padding:24px;"><p style="margin:0;">${S.escapeHTML(msg)}</p></div>`;
        recommendedEl.innerHTML = `<div class="empty-state" style="padding:24px;"><p style="margin:0;">Unable to load suggestions.</p></div>`;
        reqEl.innerHTML = `<p style="font-size:0.86rem; color:var(--text-secondary);">Unable to load requests.</p>`;
        actEl.innerHTML = `<p style="font-size:0.86rem; color:var(--text-secondary);">Unable to load recent activity.</p>`;
        return;
      }

      bookmarkedIds = new Set(bookmarks.map((b) => String(b.resourceId ?? b.id)));
      syncSidebarCounts(bookmarks.length, requests.length);

      // KPI Cards
      document.getElementById('kpi-total-resources').textContent = resources.length;
      document.getElementById('kpi-my-uploads').textContent = myUploads.length;
      document.getElementById('kpi-bookmarks').textContent = bookmarks.length;
      document.getElementById('kpi-students').textContent = peers.length;

      // Recent Academic Resources (latest 4)
      const latestResources = resources.slice(0, 4);
      if (latestResources.length === 0) {
        recentResourcesEl.innerHTML = `<div class="empty-state" style="padding:24px;"><p style="margin:0;">No academic resources available yet.</p></div>`;
      } else {
        recentResourcesEl.innerHTML = latestResources
          .map((res) => {
            const bookmarked = bookmarkedIds.has(String(res.id));
            return `
              <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; padding:14px; border:1px solid var(--border-color); border-radius:var(--radius-md); background:var(--bg-light); flex-wrap:wrap;">
                <div style="min-width:200px; flex:1;">
                  <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
                    <span class="badge badge-red">${S.escapeHTML(res.category)}</span>
                    <span class="badge badge-gray">${S.escapeHTML(res.fileType)}</span>
                  </div>
                  <div style="font-weight:700; font-size:0.95rem; color:var(--secondary-black);">${S.escapeHTML(res.title)}</div>
                  <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:2px;">
                    ${S.escapeHTML(res.subject)} • ${S.escapeHTML(res.department)} Sem ${S.escapeHTML(res.semester)} • by ${S.escapeHTML(res.uploadedByName)}
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <button type="button" class="btn btn-outline btn-sm" data-preview-res="${res.id}">
                    <i class="fa-regular fa-eye"></i> Preview
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" data-download-res="${res.id}">
                    <i class="fa-solid fa-download"></i>
                  </button>
                  <button type="button" class="bookmark-btn ${bookmarked ? 'bookmarked' : ''}" data-bookmark-res="${res.id}" title="${bookmarked ? 'Remove Bookmark' : 'Bookmark'}">
                    <i class="${bookmarked ? 'fa-solid' : 'fa-regular'} fa-bookmark"></i>
                  </button>
                </div>
              </div>
            `;
          })
          .join('');
      }

      // Recommended Peers (top 4 from backend /peers/suggestions)
      const connStatusMap = new Map(
        peers.map((p) => [String(p.id), { status: p.connectionStatus, id: p.connectionId }])
      );
      const topPeers = suggestions.slice(0, 4);

      if (topPeers.length === 0) {
        recommendedEl.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1; padding:24px;"><p style="margin:0;">No peer suggestions available yet.</p></div>`;
      } else {
        recommendedEl.innerHTML = topPeers
          .map((student) => {
            const match = student.match || { percentage: 0, matchedSkills: [], matchedInterests: [] };
            const conn = connStatusMap.get(String(student.id)) || { status: 'none', id: null };
            const allMatched = new Set(
              [...match.matchedSkills, ...match.matchedInterests].map((x) => x.toLowerCase())
            );
            const topSkills = [
              ...(student.programmingLanguages || []),
              ...(student.technicalSkills || [])
            ].slice(0, 4);

            return `
              <div style="border:1px solid var(--border-color); border-radius:var(--radius-md); padding:16px; display:flex; flex-direction:column; gap:10px; background:var(--white);">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                  <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                    ${UI.renderAvatarHTML(student, 'avatar-sm')}
                    <div style="min-width:0;">
                      <div style="font-weight:700; font-size:0.93rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${S.escapeHTML(student.fullName)}</div>
                      <div style="font-size:0.76rem; color:var(--text-secondary);">${S.escapeHTML(student.department)} • Sem ${S.escapeHTML(student.semester)}</div>
                    </div>
                  </div>
                  <span class="match-badge ${match.percentage >= 60 ? 'high' : ''}">${match.percentage}% Match</span>
                </div>
                <div class="tag-list">
                  ${topSkills
                    .map((sk) => `<span class="skill-tag ${allMatched.has(sk.toLowerCase()) ? 'matched' : ''}">${S.escapeHTML(sk)}</span>`)
                    .join('')}
                </div>
                <div style="display:flex; gap:8px; margin-top:auto;">
                  <a href="profile.html?id=${encodeURIComponent(student.id)}" class="btn btn-outline btn-sm" style="flex:1;">Profile</a>
                  ${
                    conn.status === 'connected'
                      ? `<span class="badge badge-success" style="padding:6px 10px;"><i class="fa-solid fa-check"></i> Connected</span>`
                      : conn.status === 'pending_sent'
                      ? `<span class="badge badge-gray" style="padding:6px 10px;">Pending</span>`
                      : conn.status === 'pending_received'
                      ? `<button type="button" class="btn btn-primary btn-sm" data-accept-conn="${conn.id}" style="flex:1;">Accept</button>`
                      : `<button type="button" class="btn btn-primary btn-sm" data-connect-peer="${student.id}" style="flex:1;">Connect</button>`
                  }
                </div>
              </div>
            `;
          })
          .join('');
      }

      // Incoming Connection Requests
      document.getElementById('dash-req-count').textContent = requests.length;
      if (requests.length === 0) {
        reqEl.innerHTML = `<p style="font-size:0.86rem; color:var(--text-secondary);">No pending incoming connection requests.</p>`;
      } else {
        reqEl.innerHTML = requests
          .map(
            (req) => `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 0; border-bottom:1px solid var(--bg-light);">
              <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                ${UI.renderAvatarHTML(req.sender, 'avatar-sm')}
                <div style="min-width:0;">
                  <a href="profile.html?id=${encodeURIComponent(req.sender.id)}" style="font-weight:600; font-size:0.88rem;">${S.escapeHTML(req.sender.fullName)}</a>
                  <div style="font-size:0.75rem; color:var(--text-secondary);">${S.escapeHTML(req.sender.department)} • Sem ${S.escapeHTML(req.sender.semester)}</div>
                </div>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-primary btn-sm" data-accept-conn="${req.connectionId}">Accept</button>
                <button type="button" class="btn btn-outline btn-sm" data-reject-conn="${req.connectionId}">Reject</button>
              </div>
            </div>
          `
          )
          .join('');
      }

      // Recent Activity / Notifications Feed (from GET /api/v1/notifications)
      if (notifications.length === 0) {
        actEl.innerHTML = `<p style="font-size:0.86rem; color:var(--text-secondary);">No recent notifications or activity yet.</p>`;
      } else {
        actEl.innerHTML = notifications
          .slice(0, 6)
          .map(
            (n) => `
            <div class="activity-item">
              <div class="activity-dot"><i class="fa-solid ${n.type === 'connection' ? 'fa-user-group' : 'fa-bell'}"></i></div>
              <div style="flex:1;">
                <div>${S.escapeHTML(n.text)}</div>
                <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">${S.formatDate(n.createdAt)}</div>
              </div>
            </div>
          `
          )
          .join('');
      }
    }

    // Delegated Action Handlers
    document.addEventListener('click', async (e) => {
      const prevBtn = e.target.closest('[data-preview-res]');
      if (prevBtn) {
        UI.previewResource(prevBtn.dataset.previewRes);
        return;
      }

      const dlBtn = e.target.closest('[data-download-res]');
      if (dlBtn) {
        UI.downloadResource(dlBtn.dataset.downloadRes);
        return;
      }

      const bmBtn = e.target.closest('[data-bookmark-res]');
      if (bmBtn) {
        if (bmBtn.disabled) return;
        bmBtn.disabled = true;
        const resId = String(bmBtn.dataset.bookmarkRes);
        try {
          if (bookmarkedIds.has(resId)) {
            await S.removeBookmark(resId);
            UI.showToast('Removed from bookmarks.', 'info');
          } else {
            await S.addBookmark(resId);
            UI.showToast('Saved to bookmarks.', 'success');
          }
          await renderDashboard();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to update bookmark.', 'error');
          bmBtn.disabled = false;
        }
        return;
      }

      const connBtn = e.target.closest('[data-connect-peer]');
      if (connBtn) {
        if (connBtn.disabled) return;
        connBtn.disabled = true;
        try {
          await S.sendPeerConnectionRequest(connBtn.dataset.connectPeer);
          UI.showToast('Connection request sent!', 'success');
          await renderDashboard();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to send request.', 'error');
          connBtn.disabled = false;
        }
        return;
      }

      const acceptBtn = e.target.closest('[data-accept-conn]');
      if (acceptBtn) {
        if (acceptBtn.disabled) return;
        acceptBtn.disabled = true;
        try {
          await S.acceptConnectionRequest(acceptBtn.dataset.acceptConn);
          UI.showToast('Peer connection accepted!', 'success');
          await renderDashboard();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to accept request.', 'error');
          acceptBtn.disabled = false;
        }
        return;
      }

      const rejectBtn = e.target.closest('[data-reject-conn]');
      if (rejectBtn) {
        if (rejectBtn.disabled) return;
        rejectBtn.disabled = true;
        try {
          await S.rejectConnectionRequest(rejectBtn.dataset.rejectConn);
          UI.showToast('Connection request declined.', 'info');
          await renderDashboard();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to reject request.', 'error');
          rejectBtn.disabled = false;
        }
      }
    });

    document.addEventListener('pp:resources-updated', renderDashboard);
    await renderDashboard();
  });
})();
