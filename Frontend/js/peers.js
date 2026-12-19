/**
 * ============================================================================
 * PEER PORTAL — PEER CONNECT MODULE (peers.js)
 * ============================================================================
 * Connects student discovery, suggestions, connection requests, connection
 * management, and notifications to the backend REST APIs.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  const QUICK_SKILL_CHIPS = [
    'C',
    'C++',
    'Java',
    'Python',
    'HTML',
    'CSS',
    'JavaScript',
    'React',
    'Node.js',
    'MySQL',
    'MongoDB',
    'Machine Learning',
    'Data Structures and Algorithms'
  ];

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await UI.initAppShell('peers');
    if (!user) return;

    const summaryPill = document.getElementById('peer-match-summary-pill');
    const searchInput = document.getElementById('peer-search-input');
    const deptSelect = document.getElementById('peer-filter-dept');
    const semSelect = document.getElementById('peer-filter-sem');
    const langSelect = document.getElementById('peer-filter-lang');
    const skillSelect = document.getElementById('peer-filter-skill');
    const interestSelect = document.getElementById('peer-filter-interest');
    const sortSelect = document.getElementById('peer-sort-select');
    const resetBtn = document.getElementById('peer-reset-filters-btn');
    const quickChipsEl = document.getElementById('peer-quick-skill-chips');
    const gridEl = document.getElementById('peers-grid');
    const countEl = document.getElementById('peer-results-count');

    let activeQuickSkill = '';
    let cachedPeers = [];
    let searchDebounceTimer = null;
    let activeRequestToken = 0;

    async function syncNotificationsDropdown() {
      const listEl = document.getElementById('notif-dropdown-list');
      const bellBtn = document.getElementById('notif-bell-btn');
      if (!listEl || !bellBtn) return;

      try {
        const notifications = await S.fetchNotifications();
        const unreadCount = notifications.filter((n) => !n.read).length;

        const existingBadge = document.getElementById('notif-unread-badge');
        if (unreadCount > 0) {
          if (existingBadge) {
            existingBadge.textContent = unreadCount;
          } else {
            const span = document.createElement('span');
            span.className = 'notif-count';
            span.id = 'notif-unread-badge';
            span.textContent = unreadCount;
            bellBtn.appendChild(span);
          }
        } else if (existingBadge) {
          existingBadge.remove();
        }

        listEl.innerHTML = notifications.length
          ? notifications
              .map(
                (n) => `
                <a href="${S.escapeHTML(n.link || 'peer-connect.html')}" class="dropdown-item ${n.read ? '' : 'unread'}" data-notif-id="${n.id}">
                  <i class="fa-solid ${n.type === 'connection' ? 'fa-user-group' : 'fa-book'}" style="color:var(--primary-red); margin-top:3px;"></i>
                  <div>
                    <div>${S.escapeHTML(n.text)}</div>
                    <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:3px;">${S.formatDate(n.createdAt)}</div>
                  </div>
                </a>`
              )
              .join('')
          : `<div style="padding:20px; text-align:center; color:var(--text-secondary); font-size:0.85rem;">No notifications yet.</div>`;
      } catch {
        // Ignore notification refresh errors silently
      }
    }

    async function updateSummaryAndSuggestions() {
      if (!summaryPill) return;
      try {
        const [accepted, suggestions] = await Promise.all([
          S.fetchAcceptedConnectionsList(),
          S.fetchPeerSuggestions()
        ]);
        const topMatch = suggestions[0];
        summaryPill.innerHTML = `
          <span class="badge badge-red" style="padding:7px 14px; font-size:0.82rem;">
            <i class="fa-solid fa-handshake"></i> ${accepted.length} Connected Peer${accepted.length === 1 ? '' : 's'}
          </span>
          ${
            topMatch
              ? `<span class="badge badge-dark" style="padding:7px 14px; font-size:0.82rem;">
                   <i class="fa-solid fa-sparkles"></i> Top Suggestion: ${S.escapeHTML(topMatch.fullName)} (${topMatch.match ? topMatch.match.percentage : 0}%)
                 </span>`
              : ''
          }
        `;
      } catch {
        summaryPill.innerHTML = '';
      }
    }

    async function populateDropdowns() {
      try {
        const students = await S.fetchPeers({});
        const langs = new Set();
        const skills = new Set();
        const interests = new Set();

        students.forEach((st) => {
          (st.programmingLanguages || []).forEach((x) => langs.add(x));
          (st.technicalSkills || []).forEach((x) => skills.add(x));
          (st.interests || []).forEach((x) => interests.add(x));
        });

        langSelect.innerHTML =
          '<option value="">All Languages</option>' +
          Array.from(langs)
            .sort()
            .map((v) => `<option value="${S.escapeHTML(v)}">${S.escapeHTML(v)}</option>`)
            .join('');

        skillSelect.innerHTML =
          '<option value="">All Skills</option>' +
          Array.from(skills)
            .sort()
            .map((v) => `<option value="${S.escapeHTML(v)}">${S.escapeHTML(v)}</option>`)
            .join('');

        interestSelect.innerHTML =
          '<option value="">All Interests</option>' +
          Array.from(interests)
            .sort()
            .map((v) => `<option value="${S.escapeHTML(v)}">${S.escapeHTML(v)}</option>`)
            .join('');
      } catch {
        // Keep default empty dropdowns on error
      }
    }

    function renderQuickChips() {
      quickChipsEl.innerHTML = QUICK_SKILL_CHIPS.map(
        (skill) => `
          <button type="button" class="skill-filter-chip ${activeQuickSkill.toLowerCase() === skill.toLowerCase() ? 'active' : ''}" data-quick-skill="${S.escapeHTML(skill)}">
            ${S.escapeHTML(skill)}
          </button>`
      ).join('');
    }

    async function renderIncomingRequests() {
      const banner = document.getElementById('incoming-requests-banner');
      const listEl = document.getElementById('incoming-requests-list');
      const countSpan = document.getElementById('incoming-req-count');
      if (!banner) return;

      try {
        const reqs = await S.fetchIncomingConnectionRequests();
        if (reqs.length === 0) {
          banner.classList.add('hidden');
          return;
        }

        banner.classList.remove('hidden');
        countSpan.textContent = reqs.length;
        listEl.innerHTML = reqs
          .map(
            (req) => `
            <div class="request-chip-card">
              <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                ${UI.renderAvatarHTML(req.sender, 'avatar-sm')}
                <div style="min-width:0;">
                  <a href="profile.html?id=${encodeURIComponent(req.sender.id)}" style="font-weight:700; font-size:0.88rem; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${S.escapeHTML(req.sender.fullName)}</a>
                  <span style="font-size:0.76rem; color:var(--text-secondary);">${S.escapeHTML(req.sender.department)} • Sem ${S.escapeHTML(req.sender.semester)}</span>
                </div>
              </div>
              <div style="display:flex; gap:6px; flex-shrink:0;">
                <button type="button" class="btn btn-primary btn-sm" data-accept-req="${req.connectionId}">Accept</button>
                <button type="button" class="btn btn-outline btn-sm" data-reject-req="${req.connectionId}">Reject</button>
              </div>
            </div>
          `
          )
          .join('');
      } catch {
        banner.classList.add('hidden');
      }
    }

    function renderConnectionButton(student) {
      const status = student.connectionStatus || 'none';
      const connId = student.connectionId;

      if (status === 'connected') {
        return `
          <button type="button" class="btn btn-outline btn-sm" data-remove-conn="${connId}" data-peer-name="${S.escapeHTML(student.fullName)}" style="border-color:var(--success); color:var(--success); background:var(--success-soft);">
            <i class="fa-solid fa-check"></i> Connected (Remove)
          </button>`;
      }
      if (status === 'pending_sent') {
        return `<button type="button" class="btn btn-outline-red btn-sm" disabled style="cursor:default;"><i class="fa-solid fa-clock"></i> Request Sent</button>`;
      }
      if (status === 'pending_received') {
        return `<button type="button" class="btn btn-primary btn-sm" data-accept-req="${connId}"><i class="fa-solid fa-check"></i> Accept Request</button>`;
      }
      return `<button type="button" class="btn btn-primary btn-sm" data-send-conn="${student.id}"><i class="fa-solid fa-user-plus"></i> Connect</button>`;
    }

    async function renderPeers() {
      const requestToken = ++activeRequestToken;

      gridEl.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-state-icon"><i class="fa-solid fa-spinner fa-spin"></i></div>
          <h3>Loading Students...</h3>
          <p>Fetching peer profiles and match scores from the server.</p>
        </div>
      `;

      const filters = {
        q: searchInput.value.trim(),
        department: deptSelect.value,
        semester: semSelect.value,
        language: langSelect.value,
        skill: activeQuickSkill || skillSelect.value,
        interest: interestSelect.value,
        sort: sortSelect.value
      };

      try {
        await Promise.all([
          updateSummaryAndSuggestions(),
          renderIncomingRequests(),
          syncNotificationsDropdown()
        ]);
        cachedPeers = await S.fetchPeers(filters);
      } catch (err) {
        if (requestToken !== activeRequestToken) return;
        countEl.textContent = 'Showing 0 students';
        gridEl.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <div class="empty-state-icon"><i class="fa-solid fa-circle-exclamation"></i></div>
            <h3>Unable to Load Students</h3>
            <p>${S.escapeHTML((err && err.message) || 'Please try again.')}</p>
            <button type="button" class="btn btn-primary btn-sm" id="peer-retry-btn">Retry</button>
          </div>
        `;
        const retryBtn = document.getElementById('peer-retry-btn');
        if (retryBtn) retryBtn.addEventListener('click', renderPeers);
        return;
      }

      if (requestToken !== activeRequestToken) return;

      countEl.textContent = `Showing ${cachedPeers.length} student${cachedPeers.length === 1 ? '' : 's'}`;

      if (cachedPeers.length === 0) {
        gridEl.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <div class="empty-state-icon"><i class="fa-solid fa-users-slash"></i></div>
            <h3>No Matching Students Found</h3>
            <p>Try selecting fewer technical skill filters or searching with a broader department or keyword.</p>
            <button type="button" class="btn btn-primary btn-sm" id="peer-empty-reset">Reset All Filters</button>
          </div>
        `;
        const btn = document.getElementById('peer-empty-reset');
        if (btn) btn.addEventListener('click', resetFilters);
        return;
      }

      gridEl.innerHTML = cachedPeers
        .map((student) => {
          const match = student.match || { percentage: 0, matchedSkills: [], matchedInterests: [] };
          const matchedSet = new Set(
            [...match.matchedSkills, ...match.matchedInterests].map((x) => x.toLowerCase())
          );
          const skills = [...(student.programmingLanguages || []), ...(student.technicalSkills || [])];

          return `
            <article class="peer-card">
              <div class="peer-card-header">
                <div class="peer-identity">
                  ${UI.renderAvatarHTML(student, 'avatar-md')}
                  <div style="min-width:0;">
                    <h2 class="peer-name">${S.escapeHTML(student.fullName)}</h2>
                    <div class="peer-submeta">
                      <span class="mono">${S.escapeHTML(student.usn)}</span> • ${S.escapeHTML(student.department)} • Sem ${S.escapeHTML(student.semester)}
                    </div>
                  </div>
                </div>
                <span class="match-badge ${match.percentage >= 60 ? 'high' : ''}" title="Calculated from ${match.matchedSkills.length} shared skills and ${match.matchedInterests.length} shared interests">
                  Skills Match: ${match.percentage}%
                </span>
              </div>

              <p class="peer-intro">${S.escapeHTML(student.about)}</p>

              <div>
                <div class="peer-block-label">Technical Skills</div>
                <div class="tag-list">
                  ${skills
                    .slice(0, 6)
                    .map(
                      (sk) =>
                        `<span class="skill-tag ${matchedSet.has(sk.toLowerCase()) ? 'matched' : ''}">${S.escapeHTML(sk)}</span>`
                    )
                    .join('')}
                </div>
              </div>

              <div>
                <div class="peer-block-label">Academic Interests</div>
                <div class="tag-list">
                  ${(student.interests || [])
                    .map(
                      (it) =>
                        `<span class="badge ${matchedSet.has(it.toLowerCase()) ? 'badge-red' : 'badge-gray'}">${S.escapeHTML(it)}</span>`
                    )
                    .join('')}
                </div>
              </div>

              <div class="peer-goal-box">
                <strong style="font-size:0.76rem; color:var(--text-secondary); text-transform:uppercase;">Learning Goal:</strong>
                <div style="margin-top:2px;">${S.escapeHTML(student.learningGoals)}</div>
              </div>

              <div class="peer-card-actions">
                <button type="button" class="btn btn-outline btn-sm" data-view-peer="${student.id}">
                  <i class="fa-regular fa-id-card"></i> View Profile
                </button>
                ${renderConnectionButton(student)}
              </div>
            </article>
          `;
        })
        .join('');
    }

    async function openPeerDetailModal(studentId) {
      const cached = cachedPeers.find((p) => String(p.id) === String(studentId));
      let st = cached;
      try {
        const fullProfile = await S.fetchProfileById(studentId);
        if (fullProfile) {
          st = {
            ...fullProfile,
            match: cached ? cached.match : null,
            connectionStatus: cached ? cached.connectionStatus : 'none',
            connectionId: cached ? cached.connectionId : null
          };
        }
      } catch {
        // Fallback to cached peer summary if needed
      }
      if (!st) return;

      const match = st.match || { percentage: 0, matchedSkills: [], matchedInterests: [] };

      document.getElementById('peer-modal-title').textContent = st.fullName;
      document.getElementById('peer-modal-body').innerHTML = `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; margin-bottom:18px; padding-bottom:16px; border-bottom:1px solid var(--border-color);">
          <div style="display:flex; align-items:center; gap:14px;">
            ${UI.renderAvatarHTML(st, 'avatar-lg')}
            <div>
              <h3 style="font-size:1.2rem;">${S.escapeHTML(st.fullName)}</h3>
              <div style="font-size:0.86rem; color:var(--text-secondary);">
                <span class="mono">${S.escapeHTML(st.usn)}</span> • ${S.escapeHTML(st.department)} • Semester ${S.escapeHTML(st.semester)} (${S.escapeHTML(st.academicYear)})
              </div>
              <div style="font-size:0.84rem; color:var(--text-secondary); margin-top:2px;">${S.escapeHTML(st.college)}</div>
            </div>
          </div>
          <div style="text-align:right;">
            <span class="match-badge ${match.percentage >= 60 ? 'high' : ''}">Skills Match: ${match.percentage}%</span>
            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">
              ${match.matchedSkills.length} skill(s), ${match.matchedInterests.length} interest(s) matched
            </div>
          </div>
        </div>

        <div style="margin-bottom:16px;">
          <div class="peer-block-label">About</div>
          <p style="font-size:0.92rem; color:var(--text-primary);">${S.escapeHTML(st.about || 'No introduction added yet.')}</p>
        </div>

        <div style="margin-bottom:16px;">
          <div class="peer-block-label">Programming Languages &amp; Technical Skills</div>
          <div class="tag-list">
            ${[...(st.programmingLanguages || []), ...(st.technicalSkills || [])]
              .map((sk) => `<span class="skill-tag">${S.escapeHTML(sk)}</span>`)
              .join('')}
          </div>
        </div>

        <div style="margin-bottom:16px;">
          <div class="peer-block-label">Academic Interests</div>
          <div class="tag-list">
            ${(st.interests || []).map((it) => `<span class="badge badge-red">${S.escapeHTML(it)}</span>`).join('')}
          </div>
        </div>

        <div class="peer-goal-box" style="margin-bottom:16px;">
          <div class="peer-block-label">Learning Goals</div>
          <p style="font-size:0.9rem;">${S.escapeHTML(st.learningGoals || 'No learning goals specified yet.')}</p>
        </div>

        ${
          st.projects && st.projects.length
            ? `<div>
                 <div class="peer-block-label">Sample Projects</div>
                 ${st.projects
                   .map(
                     (p) => `
                     <div style="padding:10px 12px; border:1px solid var(--border-color); border-radius:8px; margin-top:6px;">
                       <strong>${S.escapeHTML(p.title)}</strong>
                       <div style="font-size:0.84rem; color:var(--text-secondary); margin-top:2px;">${S.escapeHTML(p.description)}</div>
                       <div style="font-size:0.76rem; color:var(--primary-red); margin-top:4px;">${S.escapeHTML(p.tech || '')}</div>
                     </div>`
                   )
                   .join('')}
               </div>`
            : ''
        }
      `;

      document.getElementById('peer-modal-footer').innerHTML = `
        <button type="button" class="btn btn-ghost btn-sm" id="peer-modal-report-btn" style="margin-right:auto; color:var(--text-secondary);">
          <i class="fa-regular fa-flag"></i> Report Student
        </button>
        <a href="profile.html?id=${encodeURIComponent(st.id)}" class="btn btn-outline btn-sm">Open Full Profile Page</a>
        ${renderConnectionButton(st)}
      `;

      const peerReportBtn = document.getElementById('peer-modal-report-btn');
      if (peerReportBtn) {
        peerReportBtn.addEventListener('click', () => {
          UI.openReportModal({
            type: 'student',
            targetId: st.id,
            targetLabel: `${st.fullName}${st.usn ? ` (${st.usn})` : ''}`
          });
        });
      }

      UI.openModal('peer-detail-modal');
    }

    function resetFilters() {
      searchInput.value = '';
      deptSelect.value = '';
      semSelect.value = '';
      langSelect.value = '';
      skillSelect.value = '';
      interestSelect.value = '';
      activeQuickSkill = '';
      sortSelect.value = 'match';
      renderQuickChips();
      renderPeers();
    }

    searchInput.addEventListener('input', () => {
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        renderPeers();
      }, 250);
    });

    [deptSelect, semSelect, langSelect, skillSelect, interestSelect, sortSelect].forEach((el) => {
      el.addEventListener('change', () => renderPeers());
    });

    quickChipsEl.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-quick-skill]');
      if (!chip) return;
      const val = chip.dataset.quickSkill;
      activeQuickSkill = activeQuickSkill === val ? '' : val;
      renderQuickChips();
      renderPeers();
    });

    resetBtn.addEventListener('click', resetFilters);

    // Delegated actions across grid, banner, modal, and topbar notifications
    document.addEventListener('click', async (e) => {
      const notifLink = e.target.closest('[data-notif-id]');
      if (notifLink) {
        const notifId = notifLink.dataset.notifId;
        try {
          await S.markNotificationRead(notifId);
          notifLink.classList.remove('unread');
          await syncNotificationsDropdown();
        } catch {
          // Ignore mark-read error on navigation
        }
        return;
      }

      const viewBtn = e.target.closest('[data-view-peer]');
      if (viewBtn) {
        openPeerDetailModal(viewBtn.dataset.viewPeer);
        return;
      }

      const sendBtn = e.target.closest('[data-send-conn]');
      if (sendBtn) {
        if (sendBtn.disabled) return;
        sendBtn.disabled = true;
        try {
          await S.sendPeerConnectionRequest(sendBtn.dataset.sendConn);
          UI.showToast('Connection request sent!', 'success');
          UI.closeModal('peer-detail-modal');
          await renderPeers();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to send connection request.', 'error');
          sendBtn.disabled = false;
        }
        return;
      }

      const acceptBtn = e.target.closest('[data-accept-req]');
      if (acceptBtn) {
        if (acceptBtn.disabled) return;
        acceptBtn.disabled = true;
        try {
          await S.acceptConnectionRequest(acceptBtn.dataset.acceptReq);
          UI.showToast('Peer connection accepted!', 'success');
          UI.closeModal('peer-detail-modal');
          await renderPeers();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to accept request.', 'error');
          acceptBtn.disabled = false;
        }
        return;
      }

      const rejectBtn = e.target.closest('[data-reject-req]');
      if (rejectBtn) {
        if (rejectBtn.disabled) return;
        rejectBtn.disabled = true;
        try {
          await S.rejectConnectionRequest(rejectBtn.dataset.rejectReq);
          UI.showToast('Connection request rejected.', 'info');
          await renderPeers();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to reject request.', 'error');
          rejectBtn.disabled = false;
        }
        return;
      }

      const removeBtn = e.target.closest('[data-remove-conn]');
      if (removeBtn) {
        const connId = removeBtn.dataset.removeConn;
        const peerName = removeBtn.dataset.peerName || 'this peer';
        UI.confirmDialog({
          title: 'Remove Connection',
          message: `Remove "${peerName}" from your accepted connections?`,
          confirmLabel: 'Remove',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.removeConnection(connId);
              UI.showToast('Connection removed.', 'info');
              UI.closeModal('peer-detail-modal');
              await renderPeers();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to remove connection.', 'error');
            }
          }
        });
      }
    });

    await populateDropdowns();
    renderQuickChips();
    await renderPeers();
  });
})();
