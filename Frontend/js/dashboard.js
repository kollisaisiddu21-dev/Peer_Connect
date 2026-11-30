/**
 * ============================================================================
 * PEER PORTAL — STUDENT DASHBOARD (dashboard.js)
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', () => {
    const user = UI.initAppShell('dashboard');
    if (!user) return;

    function renderDashboard() {
      const resources = S.getAllResources().filter(
        (r) => r.visibility !== 'Private' || r.uploadedById === user.id
      );
      const myUploads = S.getAllResources().filter((r) => r.uploadedById === user.id);
      const bookmarks = S.getUserBookmarks(user.id);
      const allStudents = S.getAllStudents().filter((s) => s.id !== user.id);

      // Welcome Banner
      const welcomeTitle = document.getElementById('dash-welcome-title');
      if (welcomeTitle) {
        welcomeTitle.textContent = `Welcome Back, ${user.fullName}!`;
      }

      // KPI Cards
      document.getElementById('kpi-total-resources').textContent = resources.length;
      document.getElementById('kpi-my-uploads').textContent = myUploads.length;
      document.getElementById('kpi-bookmarks').textContent = bookmarks.length;
      document.getElementById('kpi-students').textContent = allStudents.length;

      // Recent Academic Resources (latest 4)
      const recentResourcesEl = document.getElementById('dash-recent-resources');
      const latestResources = [...resources]
        .sort((a, b) => new Date(b.uploadDate) - new Date(a.uploadDate))
        .slice(0, 4);

      if (latestResources.length === 0) {
        recentResourcesEl.innerHTML = `<div class="empty-state" style="padding:24px;"><p style="margin:0;">No academic resources available yet.</p></div>`;
      } else {
        recentResourcesEl.innerHTML = latestResources
          .map((res) => {
            const bookmarked = S.isBookmarked(res.id, user.id);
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

      // Recommended Peers (top 4 by transparent skill match %)
      const recommendedEl = document.getElementById('dash-recommended-peers');
      const rankedPeers = allStudents
        .map((st) => ({
          student: st,
          match: S.calculatePeerMatch(user, st),
          conn: S.getConnectionStatus(user.id, st.id)
        }))
        .sort((a, b) => b.match.percentage - a.match.percentage)
        .slice(0, 4);

      recommendedEl.innerHTML = rankedPeers
        .map(({ student, match, conn }) => {
          const allMatched = new Set([...match.matchedSkills, ...match.matchedInterests].map((x) => x.toLowerCase()));
          const topSkills = [...(student.programmingLanguages || []), ...(student.technicalSkills || [])].slice(0, 4);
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
                    ? `<button type="button" class="btn btn-outline btn-sm" data-cancel-peer="${student.id}">Pending</button>`
                    : `<button type="button" class="btn btn-primary btn-sm" data-connect-peer="${student.id}" style="flex:1;">Connect</button>`
                }
              </div>
            </div>
          `;
        })
        .join('');

      // Incoming Connection Requests
      const requests = S.getIncomingRequests(user.id);
      document.getElementById('dash-req-count').textContent = requests.length;
      const reqEl = document.getElementById('dash-incoming-requests');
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
                <button type="button" class="btn btn-primary btn-sm" data-accept-conn="${req.id}">Accept</button>
                <button type="button" class="btn btn-outline btn-sm" data-reject-conn="${req.id}">Reject</button>
              </div>
            </div>
          `
          )
          .join('');
      }

      // Recent Activity
      const activities = S.getActivities(user.id);
      const actEl = document.getElementById('dash-activity-list');
      if (activities.length === 0) {
        actEl.innerHTML = `<p style="font-size:0.86rem; color:var(--text-secondary);">Your recent uploads, bookmarks, and connections will appear here.</p>`;
      } else {
        actEl.innerHTML = activities
          .slice(0, 6)
          .map(
            (act) => `
            <div class="activity-item">
              <div class="activity-dot"><i class="fa-solid ${S.escapeHTML(act.icon || 'fa-bolt')}"></i></div>
              <div style="flex:1;">
                <div>${S.escapeHTML(act.text)}</div>
                <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">${S.formatDate(act.createdAt)}</div>
              </div>
            </div>
          `
          )
          .join('');
      }
    }

    // Delegated Action Handlers
    document.addEventListener('click', (e) => {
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
        const res = S.toggleBookmark(bmBtn.dataset.bookmarkRes, user.id);
        UI.showToast(res.added ? 'Saved to bookmarks.' : 'Removed from bookmarks.', 'success');
        renderDashboard();
        return;
      }

      const connBtn = e.target.closest('[data-connect-peer]');
      if (connBtn) {
        S.sendConnectionRequest(user.id, connBtn.dataset.connectPeer);
        UI.showToast('Connection request sent!', 'success');
        renderDashboard();
        return;
      }

      const cancelBtn = e.target.closest('[data-cancel-peer]');
      if (cancelBtn) {
        S.cancelConnectionRequest(user.id, cancelBtn.dataset.cancelPeer);
        UI.showToast('Connection request cancelled.', 'info');
        renderDashboard();
        return;
      }

      const acceptBtn = e.target.closest('[data-accept-conn]');
      if (acceptBtn) {
        S.respondToConnectionRequest(acceptBtn.dataset.acceptConn, true);
        UI.showToast('Peer connection accepted!', 'success');
        renderDashboard();
        return;
      }

      const rejectBtn = e.target.closest('[data-reject-conn]');
      if (rejectBtn) {
        S.respondToConnectionRequest(rejectBtn.dataset.rejectConn, false);
        UI.showToast('Connection request declined.', 'info');
        renderDashboard();
      }
    });

    document.addEventListener('pp:resources-updated', renderDashboard);
    renderDashboard();
  });
})();
