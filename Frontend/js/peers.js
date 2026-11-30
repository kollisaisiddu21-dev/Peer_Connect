/**
 * ============================================================================
 * PEER PORTAL — PEER CONNECT MODULE (peers.js)
 * ============================================================================
 * Student discovery, multi-criteria filtering, transparent skill/interest
 * matching percentage, detailed profile view, and connection request workflow.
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

  document.addEventListener('DOMContentLoaded', () => {
    const user = UI.initAppShell('peers', { allowGuest: true });

    const guestBanner = document.getElementById('peer-guest-banner');
    const summaryPill = document.getElementById('peer-match-summary-pill');

    if (!user && guestBanner) {
      guestBanner.innerHTML = `
        <div class="demo-banner">
          <div>
            <i class="fa-solid fa-sparkles text-red"></i>
            <strong>Personalized Skill Matching:</strong> Sign in with your student profile (or demo account) to calculate live Skills Match % and send connection requests.
          </div>
          <a href="login.html?redirect=peer-connect.html" class="btn btn-primary btn-sm">Sign In</a>
        </div>
      `;
    }

    function updateSummaryPill() {
      if (user && summaryPill) {
        const connectedCount = S.getAcceptedConnections(user.id).length;
        summaryPill.innerHTML = `
          <span class="badge badge-red" style="padding:7px 14px; font-size:0.82rem;">
            <i class="fa-solid fa-handshake"></i> ${connectedCount} Connected Peer${connectedCount === 1 ? '' : 's'}
          </span>
        `;
      }
    }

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

    function populateDropdowns() {
      const students = S.getAllStudents();
      const langs = new Set();
      const skills = new Set();
      const interests = new Set();

      students.forEach((st) => {
        (st.programmingLanguages || []).forEach((x) => langs.add(x));
        (st.technicalSkills || []).forEach((x) => skills.add(x));
        (st.interests || []).forEach((x) => interests.add(x));
      });

      langSelect.innerHTML = '<option value="">All Languages</option>' +
        Array.from(langs).sort().map((v) => `<option value="${S.escapeHTML(v)}">${S.escapeHTML(v)}</option>`).join('');

      skillSelect.innerHTML = '<option value="">All Skills</option>' +
        Array.from(skills).sort().map((v) => `<option value="${S.escapeHTML(v)}">${S.escapeHTML(v)}</option>`).join('');

      interestSelect.innerHTML = '<option value="">All Interests</option>' +
        Array.from(interests).sort().map((v) => `<option value="${S.escapeHTML(v)}">${S.escapeHTML(v)}</option>`).join('');
    }

    function renderQuickChips() {
      quickChipsEl.innerHTML = QUICK_SKILL_CHIPS.map(
        (skill) => `
          <button type="button" class="skill-filter-chip ${activeQuickSkill.toLowerCase() === skill.toLowerCase() ? 'active' : ''}" data-quick-skill="${S.escapeHTML(skill)}">
            ${S.escapeHTML(skill)}
          </button>`
      ).join('');
    }

    function renderIncomingRequests() {
      const banner = document.getElementById('incoming-requests-banner');
      const listEl = document.getElementById('incoming-requests-list');
      const countSpan = document.getElementById('incoming-req-count');
      if (!user || !banner) return;

      const reqs = S.getIncomingRequests(user.id);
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
              <button type="button" class="btn btn-primary btn-sm" data-accept-req="${req.id}">Accept</button>
              <button type="button" class="btn btn-outline btn-sm" data-reject-req="${req.id}">Reject</button>
            </div>
          </div>
        `
        )
        .join('');
    }

    function renderConnectionButton(student, conn) {
      if (!user) {
        return `<a href="login.html?redirect=peer-connect.html" class="btn btn-primary btn-sm"><i class="fa-solid fa-user-plus"></i> Connect</a>`;
      }
      if (conn.status === 'connected') {
        return `<button type="button" class="btn btn-outline btn-sm" disabled style="border-color:var(--success); color:var(--success); background:var(--success-soft); cursor:default;"><i class="fa-solid fa-check"></i> Connected</button>`;
      }
      if (conn.status === 'pending_sent') {
        return `<button type="button" class="btn btn-outline-red btn-sm" data-cancel-conn="${student.id}"><i class="fa-solid fa-xmark"></i> Cancel Request</button>`;
      }
      if (conn.status === 'pending_received') {
        return `<button type="button" class="btn btn-primary btn-sm" data-accept-req="${conn.record.id}"><i class="fa-solid fa-check"></i> Accept Request</button>`;
      }
      return `<button type="button" class="btn btn-primary btn-sm" data-send-conn="${student.id}"><i class="fa-solid fa-user-plus"></i> Connect</button>`;
    }

    function renderPeers() {
      updateSummaryPill();
      renderIncomingRequests();

      const q = searchInput.value.trim().toLowerCase();
      const dept = deptSelect.value;
      const sem = semSelect.value;
      const lang = langSelect.value.toLowerCase();
      const skill = skillSelect.value.toLowerCase();
      const interest = interestSelect.value.toLowerCase();
      const quickSkill = activeQuickSkill.toLowerCase();
      const sortBy = sortSelect.value;

      let students = S.getAllStudents().filter((st) => !user || st.id !== user.id);

      let enriched = students
        .filter((st) => {
          const allSkills = [...(st.programmingLanguages || []), ...(st.technicalSkills || [])];
          const allSkillsNorm = allSkills.map((s) => s.toLowerCase());
          const allIntsNorm = (st.interests || []).map((i) => i.toLowerCase());

          if (q) {
            const haystack = [
              st.fullName,
              st.usn,
              st.department,
              ...allSkills,
              ...(st.interests || []),
              st.learningGoals,
              st.about
            ]
              .join(' ')
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }

          if (dept && st.department !== dept) return false;
          if (sem && String(st.semester) !== String(sem)) return false;
          if (lang && !(st.programmingLanguages || []).some((l) => l.toLowerCase() === lang)) return false;
          if (skill && !(st.technicalSkills || []).some((sk) => sk.toLowerCase() === skill)) return false;
          if (interest && !allIntsNorm.includes(interest)) return false;
          if (quickSkill && !allSkillsNorm.includes(quickSkill)) return false;

          return true;
        })
        .map((st) => ({
          student: st,
          match: user ? S.calculatePeerMatch(user, st) : { percentage: 0, matchedSkills: [], matchedInterests: [] },
          conn: user ? S.getConnectionStatus(user.id, st.id) : { status: 'none', record: null }
        }));

      enriched.sort((a, b) => {
        if (sortBy === 'name') return a.student.fullName.localeCompare(b.student.fullName);
        if (sortBy === 'semester') return Number(a.student.semester) - Number(b.student.semester);
        return b.match.percentage - a.match.percentage;
      });

      countEl.textContent = `Showing ${enriched.length} student${enriched.length === 1 ? '' : 's'}`;

      if (enriched.length === 0) {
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

      gridEl.innerHTML = enriched
        .map(({ student, match, conn }) => {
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
                ${
                  user
                    ? `<span class="match-badge ${match.percentage >= 60 ? 'high' : ''}" title="Calculated from ${match.matchedSkills.length} shared skills and ${match.matchedInterests.length} shared interests">
                         Skills Match: ${match.percentage}%
                       </span>`
                    : `<span class="badge badge-gray">${S.escapeHTML(student.academicYear)}</span>`
                }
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
                ${renderConnectionButton(student, conn)}
              </div>
            </article>
          `;
        })
        .join('');
    }

    function openPeerDetailModal(studentId) {
      const st = S.getStudentById(studentId);
      if (!st) return;

      const match = user ? S.calculatePeerMatch(user, st) : null;
      const conn = user ? S.getConnectionStatus(user.id, st.id) : { status: 'none' };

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
          ${
            match
              ? `<div style="text-align:right;">
                   <span class="match-badge ${match.percentage >= 60 ? 'high' : ''}">Skills Match: ${match.percentage}%</span>
                   <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">
                     ${match.matchedSkills.length} skill(s), ${match.matchedInterests.length} interest(s) matched
                   </div>
                 </div>`
              : ''
          }
        </div>

        <div style="margin-bottom:16px;">
          <div class="peer-block-label">About</div>
          <p style="font-size:0.92rem; color:var(--text-primary);">${S.escapeHTML(st.about)}</p>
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
          <p style="font-size:0.9rem;">${S.escapeHTML(st.learningGoals)}</p>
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
        <a href="profile.html?id=${encodeURIComponent(st.id)}" class="btn btn-outline btn-sm">Open Full Profile Page</a>
        ${renderConnectionButton(st, conn)}
      `;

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

    [searchInput, deptSelect, semSelect, langSelect, skillSelect, interestSelect, sortSelect].forEach(
      (el) => {
        el.addEventListener('input', renderPeers);
        el.addEventListener('change', renderPeers);
      }
    );

    quickChipsEl.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-quick-skill]');
      if (!chip) return;
      const val = chip.dataset.quickSkill;
      activeQuickSkill = activeQuickSkill === val ? '' : val;
      renderQuickChips();
      renderPeers();
    });

    resetBtn.addEventListener('click', resetFilters);

    // Delegated actions across grid, banner, and modal
    document.addEventListener('click', (e) => {
      const viewBtn = e.target.closest('[data-view-peer]');
      if (viewBtn) {
        openPeerDetailModal(viewBtn.dataset.viewPeer);
        return;
      }

      const sendBtn = e.target.closest('[data-send-conn]');
      if (sendBtn && user) {
        const targetId = sendBtn.dataset.sendConn;
        S.sendConnectionRequest(user.id, targetId);
        UI.showToast('Connection request sent!', 'success');
        UI.closeModal('peer-detail-modal');
        renderPeers();
        return;
      }

      const cancelBtn = e.target.closest('[data-cancel-conn]');
      if (cancelBtn && user) {
        S.cancelConnectionRequest(user.id, cancelBtn.dataset.cancelConn);
        UI.showToast('Pending request cancelled.', 'info');
        UI.closeModal('peer-detail-modal');
        renderPeers();
        return;
      }

      const acceptBtn = e.target.closest('[data-accept-req]');
      if (acceptBtn && user) {
        S.respondToConnectionRequest(acceptBtn.dataset.acceptReq, true);
        UI.showToast('Peer connection accepted!', 'success');
        UI.closeModal('peer-detail-modal');
        renderPeers();
        return;
      }

      const rejectBtn = e.target.closest('[data-reject-req]');
      if (rejectBtn && user) {
        S.respondToConnectionRequest(rejectBtn.dataset.rejectReq, false);
        UI.showToast('Connection request rejected.', 'info');
        renderPeers();
      }
    });

    populateDropdowns();
    renderQuickChips();
    renderPeers();
  });
})();
