/**
 * ============================================================================
 * PEER PORTAL — STUDENT PROFILE (profile.js)
 * ============================================================================
 * Supports viewing own profile (with edit & add project) or viewing a peer's
 * profile via ?id=<studentId>.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get('id');

    const loggedInUser = UI.initAppShell('profile', { allowGuest: Boolean(requestedId) });
    if (!requestedId && !loggedInUser) return;

    function getProfileStudent() {
      if (requestedId) {
        return S.getStudentById(requestedId);
      }
      return S.getCurrentUser();
    }

    function renderProfile() {
      const current = S.getCurrentUser();
      const student = getProfileStudent();

      if (!student) {
        document.querySelector('.app-content').innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fa-solid fa-user-slash"></i></div>
            <h3>Student Profile Not Found</h3>
            <p>The requested profile could not be found in Peer Portal.</p>
            <a href="peer-connect.html" class="btn btn-primary btn-sm">Back to Peer Connect</a>
          </div>
        `;
        return;
      }

      const isOwnProfile = Boolean(current && current.id === student.id);

      document.getElementById('prof-avatar-holder').innerHTML = UI.renderAvatarHTML(student, 'avatar-xl');
      document.getElementById('prof-fullname').textContent = student.fullName;

      document.getElementById('prof-meta-strip').innerHTML = `
        <span><i class="fa-solid fa-id-badge text-red"></i> <strong class="mono">${S.escapeHTML(student.usn)}</strong></span>
        <span><i class="fa-solid fa-building-columns"></i> ${S.escapeHTML(student.department)} • Semester ${S.escapeHTML(student.semester)}</span>
        <span><i class="fa-solid fa-envelope"></i> ${S.escapeHTML(student.email)}</span>
      `;

      // Header Actions
      const actionsEl = document.getElementById('prof-header-actions');
      const addProjBtn = document.getElementById('add-project-btn');

      if (isOwnProfile) {
        actionsEl.innerHTML = `
          <button type="button" class="btn btn-primary btn-sm" id="open-edit-profile-btn">
            <i class="fa-solid fa-pen-to-square"></i> Edit Profile
          </button>
        `;
        addProjBtn.classList.remove('hidden');
        document.getElementById('open-edit-profile-btn').addEventListener('click', () => {
          openEditModal(student);
        });
      } else if (current) {
        addProjBtn.classList.add('hidden');
        const match = S.calculatePeerMatch(current, student);
        const conn = S.getConnectionStatus(current.id, student.id);
        let connBtn = `<button type="button" class="btn btn-primary btn-sm" id="prof-connect-btn"><i class="fa-solid fa-user-plus"></i> Connect</button>`;
        if (conn.status === 'connected') {
          connBtn = `<span class="badge badge-success" style="padding:8px 14px;"><i class="fa-solid fa-check"></i> Connected Peer</span>`;
        } else if (conn.status === 'pending_sent') {
          connBtn = `<button type="button" class="btn btn-outline-red btn-sm" id="prof-cancel-btn"><i class="fa-solid fa-xmark"></i> Cancel Request</button>`;
        } else if (conn.status === 'pending_received') {
          connBtn = `<button type="button" class="btn btn-primary btn-sm" id="prof-accept-btn" data-req-id="${conn.record.id}"><i class="fa-solid fa-check"></i> Accept Request</button>`;
        }

        actionsEl.innerHTML = `
          <span class="badge badge-red" style="padding:8px 14px; font-size:0.82rem;">Skills Match: ${match.percentage}%</span>
          ${connBtn}
        `;

        const sendEl = document.getElementById('prof-connect-btn');
        const cancelEl = document.getElementById('prof-cancel-btn');
        const acceptEl = document.getElementById('prof-accept-btn');
        if (sendEl) {
          sendEl.onclick = () => {
            S.sendConnectionRequest(current.id, student.id);
            UI.showToast('Connection request sent!', 'success');
            renderProfile();
          };
        }
        if (cancelEl) {
          cancelEl.onclick = () => {
            S.cancelConnectionRequest(current.id, student.id);
            UI.showToast('Connection request cancelled.', 'info');
            renderProfile();
          };
        }
        if (acceptEl) {
          acceptEl.onclick = () => {
            S.respondToConnectionRequest(acceptEl.dataset.reqId, true);
            UI.showToast('Connection accepted!', 'success');
            renderProfile();
          };
        }
      } else {
        addProjBtn.classList.add('hidden');
        actionsEl.innerHTML = `<a href="login.html?redirect=profile.html?id=${encodeURIComponent(student.id)}" class="btn btn-primary btn-sm">Login to Connect</a>`;
      }

      // About & Academic Details
      document.getElementById('prof-about').textContent = student.about || 'No introduction added yet.';
      document.getElementById('prof-academic-grid').innerHTML = `
        <div class="info-item"><div class="info-item-label">College Name</div><div class="info-item-value">${S.escapeHTML(student.college)}</div></div>
        <div class="info-item"><div class="info-item-label">Department / Branch</div><div class="info-item-value">${S.escapeHTML(student.department)}</div></div>
        <div class="info-item"><div class="info-item-label">Semester</div><div class="info-item-value">Semester ${S.escapeHTML(student.semester)}</div></div>
        <div class="info-item"><div class="info-item-label">Academic Year</div><div class="info-item-value">${S.escapeHTML(student.academicYear)}</div></div>
      `;

      // Skills, Languages, Interests, Goals
      document.getElementById('prof-langs-list').innerHTML = (student.programmingLanguages || [])
        .map((l) => `<span class="badge badge-dark">${S.escapeHTML(l)}</span>`)
        .join('') || '<span class="text-muted">None listed</span>';

      document.getElementById('prof-skills-list').innerHTML = (student.technicalSkills || [])
        .map((sk) => `<span class="skill-tag">${S.escapeHTML(sk)}</span>`)
        .join('') || '<span class="text-muted">None listed</span>';

      document.getElementById('prof-interests-list').innerHTML = (student.interests || [])
        .map((it) => `<span class="badge badge-red">${S.escapeHTML(it)}</span>`)
        .join('') || '<span class="text-muted">None listed</span>';

      document.getElementById('prof-goals').textContent = student.learningGoals || 'No learning goals specified yet.';

      // Projects
      const projects = student.projects || [];
      const projEl = document.getElementById('prof-projects-list');
      if (projects.length === 0) {
        projEl.innerHTML = `<p style="color:var(--text-secondary); font-size:0.89rem;">No sample projects added yet.</p>`;
      } else {
        projEl.innerHTML = projects
          .map(
            (p) => `
            <div class="project-item">
              <h4>${S.escapeHTML(p.title)}</h4>
              <p>${S.escapeHTML(p.description)}</p>
              ${p.tech ? `<span class="badge badge-gray">${S.escapeHTML(p.tech)}</span>` : ''}
            </div>
          `
          )
          .join('');
      }

      // Connections
      const connectedPeers = S.getAcceptedConnections(student.id);
      document.getElementById('prof-conn-count').textContent = connectedPeers.length;
      const connEl = document.getElementById('prof-connections-list');
      if (connectedPeers.length === 0) {
        connEl.innerHTML = `<p style="color:var(--text-secondary); font-size:0.88rem;">No accepted connections yet. Discover students in Peer Connect!</p>`;
      } else {
        connEl.innerHTML = connectedPeers
          .map(
            (peer) => `
            <div class="connection-row">
              <div class="connection-user">
                ${UI.renderAvatarHTML(peer, 'avatar-sm')}
                <div style="min-width:0;">
                  <div style="font-weight:600; font-size:0.9rem;">${S.escapeHTML(peer.fullName)}</div>
                  <div style="font-size:0.76rem; color:var(--text-secondary);">${S.escapeHTML(peer.department)} • Sem ${S.escapeHTML(peer.semester)}</div>
                </div>
              </div>
              <a href="profile.html?id=${encodeURIComponent(peer.id)}" class="btn btn-outline btn-sm">View</a>
            </div>
          `
          )
          .join('');
      }
    }

    function openEditModal(student) {
      document.getElementById('ep-fullname').value = student.fullName || '';
      document.getElementById('ep-college').value = student.college || '';
      document.getElementById('ep-dept').value = student.department || 'CSE';
      document.getElementById('ep-sem').value = String(student.semester || '5');
      document.getElementById('ep-year').value = student.academicYear || '3rd Year';
      document.getElementById('ep-langs').value = (student.programmingLanguages || []).join(', ');
      document.getElementById('ep-skills').value = (student.technicalSkills || []).join(', ');
      document.getElementById('ep-interests').value = (student.interests || []).join(', ');
      document.getElementById('ep-goals').value = student.learningGoals || '';
      document.getElementById('ep-about').value = student.about || '';
      UI.openModal('edit-profile-modal');
    }

    const splitTags = (val) =>
      String(val || '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);

    document.getElementById('edit-profile-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const current = S.getCurrentUser();
      if (!current) return;

      const fullName = document.getElementById('ep-fullname').value.trim();
      const college = document.getElementById('ep-college').value.trim();
      if (!fullName || !college) {
        UI.showToast('Name and college are required.', 'warning');
        return;
      }

      S.updateStudentProfile(current.id, {
        fullName,
        college,
        department: document.getElementById('ep-dept').value,
        semester: document.getElementById('ep-sem').value,
        academicYear: document.getElementById('ep-year').value,
        programmingLanguages: splitTags(document.getElementById('ep-langs').value),
        technicalSkills: splitTags(document.getElementById('ep-skills').value),
        interests: splitTags(document.getElementById('ep-interests').value),
        learningGoals: document.getElementById('ep-goals').value.trim(),
        about: document.getElementById('ep-about').value.trim()
      });

      S.logActivity(current.id, 'Updated student profile & skills', 'fa-user-pen');
      UI.closeModal('edit-profile-modal');
      UI.showToast('Profile updated and saved!', 'success');
      renderProfile();
    });

    document.getElementById('add-project-btn').addEventListener('click', () => {
      UI.openModal('add-project-modal');
    });

    document.getElementById('add-project-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const current = S.getCurrentUser();
      if (!current) return;

      const title = document.getElementById('proj-title').value.trim();
      const description = document.getElementById('proj-desc').value.trim();
      const tech = document.getElementById('proj-tech').value.trim();

      if (!title || !description) {
        UI.showToast('Project title and description are required.', 'warning');
        return;
      }

      const nextProjects = [...(current.projects || []), { title, description, tech }];
      S.updateStudentProfile(current.id, { projects: nextProjects });
      S.logActivity(current.id, `Added project "${title}" to profile`, 'fa-code-branch');

      document.getElementById('add-project-form').reset();
      UI.closeModal('add-project-modal');
      UI.showToast('Project added to your profile!', 'success');
      renderProfile();
    });

    renderProfile();
  });
})();
