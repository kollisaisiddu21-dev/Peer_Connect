/**
 * ============================================================================
 * PEER PORTAL — STUDENT PROFILE (profile.js)
 * ============================================================================
 * Fetches live student profile data from the backend REST API:
 * - Own profile via GET /api/v1/profiles/me
 * - Peer profile via GET /api/v1/profiles/:userId (?id=<userId>)
 * Supports editing profile, adding/removing skills & interests, and
 * creating/editing/deleting projects.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get('id');

    const loggedInUser = await UI.initAppShell('profile');
    if (!loggedInUser) return;

    let currentProfile = null;
    let editingProjectId = null;

    function setLoadingState(isLoading) {
      if (isLoading) {
        document.getElementById('prof-fullname').textContent = 'Loading profile...';
        document.getElementById('prof-about').textContent = 'Loading...';
      }
    }

    async function renderProfile() {
      const current = await S.fetchCurrentUser();
      if (!current) return;

      const isRequestingOther =
        Boolean(requestedId) && String(requestedId) !== String(current.id);

      if (!isRequestingOther && current.role === 'admin') {
        document.querySelector('.app-content').innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fa-solid fa-shield-halved"></i></div>
            <h3>Administrator Account</h3>
            <p>You are signed in as an administrator. Student profiles are only available for student accounts.</p>
            <a href="admin.html" class="btn btn-primary btn-sm">Open Admin Console</a>
          </div>
        `;
        return;
      }

      setLoadingState(true);

      let student = null;
      let myOwnProfile = null;
      try {
        if (isRequestingOther) {
          student = await S.fetchProfileById(requestedId);
          if (current.role === 'student') {
            try {
              myOwnProfile = await S.fetchMyProfile();
            } catch {
              myOwnProfile = null;
            }
          }
        } else {
          student = await S.fetchMyProfile();
          myOwnProfile = student;
        }
      } catch (err) {
        if (err && err.status === 401) {
          window.location.replace('login.html?redirect=profile.html');
          return;
        }
        student = null;
      }

      if (!student) {
        document.querySelector('.app-content').innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i class="fa-solid fa-user-slash"></i></div>
            <h3>Student Profile Not Found</h3>
            <p>The requested profile could not be loaded from the server.</p>
            <a href="dashboard.html" class="btn btn-primary btn-sm">Back to Dashboard</a>
          </div>
        `;
        return;
      }

      currentProfile = student;
      const isOwnProfile = String(current.id) === String(student.id);

      document.getElementById('prof-avatar-holder').innerHTML = UI.renderAvatarHTML(student, 'avatar-xl');
      document.getElementById('prof-fullname').textContent = student.fullName;

      document.getElementById('prof-meta-strip').innerHTML = `
        <span><i class="fa-solid fa-id-badge text-red"></i> <strong class="mono">${S.escapeHTML(student.usn)}</strong></span>
        <span><i class="fa-solid fa-building-columns"></i> ${S.escapeHTML(student.department)} • Semester ${S.escapeHTML(student.semester)}</span>
        <span><i class="fa-solid fa-envelope"></i> ${S.escapeHTML(student.email)}</span>
      `;

      // Header Actions & Own Avatar Upload Controls
      const actionsEl = document.getElementById('prof-header-actions');
      const addProjBtn = document.getElementById('add-project-btn');
      const avatarControlsEl = document.getElementById('prof-avatar-controls');
      const avatarRemoveBtn = document.getElementById('profile-avatar-remove-btn');
      const avatarBtnLabel = document.getElementById('profile-avatar-btn');
      const avatarStatusEl = document.getElementById('profile-avatar-status');

      if (isOwnProfile) {
        actionsEl.innerHTML = `
          <button type="button" class="btn btn-primary btn-sm" id="open-edit-profile-btn">
            <i class="fa-solid fa-pen-to-square"></i> Edit Profile
          </button>
        `;
        addProjBtn.classList.remove('hidden');
        if (avatarControlsEl) {
          avatarControlsEl.classList.remove('hidden');
        }
        if (avatarBtnLabel) {
          avatarBtnLabel.innerHTML = student.avatar
            ? '<i class="fa-solid fa-camera"></i> Change Photo'
            : '<i class="fa-solid fa-camera"></i> Upload Photo';
        }
        if (avatarRemoveBtn) {
          avatarRemoveBtn.classList.toggle('hidden', !student.avatar);
        }
        if (avatarStatusEl) {
          avatarStatusEl.textContent = '';
        }
        document.getElementById('open-edit-profile-btn').addEventListener('click', () => {
          openEditModal(student);
        });
      } else {
        addProjBtn.classList.add('hidden');
        if (avatarControlsEl) {
          avatarControlsEl.classList.add('hidden');
        }
        const match = myOwnProfile
          ? S.calculatePeerMatch(myOwnProfile, student)
          : { percentage: 0 };
        actionsEl.innerHTML = `
          <span class="badge badge-red" style="padding:8px 14px; font-size:0.82rem;">Skills Match: ${match.percentage}%</span>
          ${
            current && current.role === 'student'
              ? `<button type="button" class="btn btn-outline btn-sm" id="report-student-btn">
                   <i class="fa-regular fa-flag"></i> Report Student
                 </button>`
              : ''
          }
        `;
        const reportStuBtn = document.getElementById('report-student-btn');
        if (reportStuBtn) {
          reportStuBtn.addEventListener('click', () => {
            UI.openReportModal({
              type: 'student',
              targetId: student.id,
              targetLabel: `${student.fullName}${student.usn ? ` (${student.usn})` : ''}`
            });
          });
        }
      }

      // About & Academic Details
      document.getElementById('prof-about').textContent =
        student.about || 'No introduction added yet.';
      document.getElementById('prof-academic-grid').innerHTML = `
        <div class="info-item"><div class="info-item-label">College Name</div><div class="info-item-value">${S.escapeHTML(student.college)}</div></div>
        <div class="info-item"><div class="info-item-label">Department / Branch</div><div class="info-item-value">${S.escapeHTML(student.department)}</div></div>
        <div class="info-item"><div class="info-item-label">Semester</div><div class="info-item-value">Semester ${S.escapeHTML(student.semester)}</div></div>
        <div class="info-item"><div class="info-item-label">Academic Year</div><div class="info-item-value">${S.escapeHTML(student.academicYear)}</div></div>
      `;

      // Programming Languages & Technical Skills (with inline add/remove on own profile)
      const allSkills = Array.isArray(student.skills) ? student.skills : [];
      const langItems = allSkills.filter((s) => s.category === 'language');
      const techItems = allSkills.filter((s) => s.category === 'technical');

      const langsListEl = document.getElementById('prof-langs-list');
      langsListEl.innerHTML =
        (langItems.length
          ? langItems
              .map(
                (l) => `
              <span class="badge badge-dark" style="display:inline-flex; align-items:center; gap:6px;">
                ${S.escapeHTML(l.name)}
                ${
                  isOwnProfile
                    ? `<button type="button" data-remove-skill="${l.id}" aria-label="Remove ${S.escapeHTML(l.name)}" style="background:none; border:none; color:inherit; cursor:pointer; font-size:0.75rem; padding:0;">&times;</button>`
                    : ''
                }
              </span>`
              )
              .join('')
          : '<span class="text-muted">None listed</span>') +
        (isOwnProfile
          ? `<div style="display:flex; gap:6px; width:100%; margin-top:8px;">
               <input type="text" id="quick-add-lang" class="form-control" placeholder="Add language (e.g., Go)" style="padding:6px 10px; font-size:0.82rem;">
               <button type="button" id="quick-add-lang-btn" class="btn btn-outline btn-sm">Add</button>
             </div>`
          : '');

      const skillsListEl = document.getElementById('prof-skills-list');
      skillsListEl.innerHTML =
        (techItems.length
          ? techItems
              .map(
                (sk) => `
              <span class="skill-tag" style="display:inline-flex; align-items:center; gap:6px;">
                ${S.escapeHTML(sk.name)}
                ${
                  isOwnProfile
                    ? `<button type="button" data-remove-skill="${sk.id}" aria-label="Remove ${S.escapeHTML(sk.name)}" style="background:none; border:none; color:inherit; cursor:pointer; font-size:0.8rem; padding:0;">&times;</button>`
                    : ''
                }
              </span>`
              )
              .join('')
          : '<span class="text-muted">None listed</span>') +
        (isOwnProfile
          ? `<div style="display:flex; gap:6px; width:100%; margin-top:8px;">
               <input type="text" id="quick-add-tech" class="form-control" placeholder="Add technical skill (e.g., Docker)" style="padding:6px 10px; font-size:0.82rem;">
               <button type="button" id="quick-add-tech-btn" class="btn btn-outline btn-sm">Add</button>
             </div>`
          : '');

      // Academic Interests
      const interestItems = Array.isArray(student.interestItems)
        ? student.interestItems
        : (student.interests || []).map((name, idx) => ({ id: idx, name }));

      const interestsListEl = document.getElementById('prof-interests-list');
      interestsListEl.innerHTML =
        (interestItems.length
          ? interestItems
              .map(
                (it) => `
              <span class="badge badge-red" style="display:inline-flex; align-items:center; gap:6px;">
                ${S.escapeHTML(it.name)}
                ${
                  isOwnProfile
                    ? `<button type="button" data-remove-interest="${it.id}" aria-label="Remove ${S.escapeHTML(it.name)}" style="background:none; border:none; color:inherit; cursor:pointer; font-size:0.8rem; padding:0;">&times;</button>`
                    : ''
                }
              </span>`
              )
              .join('')
          : '<span class="text-muted">None listed</span>') +
        (isOwnProfile
          ? `<div style="display:flex; gap:6px; width:100%; margin-top:8px;">
               <input type="text" id="quick-add-interest" class="form-control" placeholder="Add interest (e.g., Cloud Computing)" style="padding:6px 10px; font-size:0.82rem;">
               <button type="button" id="quick-add-interest-btn" class="btn btn-outline btn-sm">Add</button>
             </div>`
          : '');

      document.getElementById('prof-goals').textContent =
        student.learningGoals || 'No learning goals specified yet.';

      // Projects (with Edit & Delete on own profile)
      const projects = student.projects || [];
      const projEl = document.getElementById('prof-projects-list');
      if (projects.length === 0) {
        projEl.innerHTML = `<p style="color:var(--text-secondary); font-size:0.89rem;">No sample projects added yet.</p>`;
      } else {
        projEl.innerHTML = projects
          .map(
            (p) => `
            <div class="project-item">
              <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px;">
                <h4>${S.escapeHTML(p.title)}</h4>
                ${
                  isOwnProfile
                    ? `<div style="display:flex; gap:6px; flex-shrink:0;">
                         <button type="button" class="btn btn-outline btn-sm" data-edit-project="${p.id}">Edit</button>
                         <button type="button" class="btn btn-danger btn-sm" data-delete-project="${p.id}">Delete</button>
                       </div>`
                    : ''
                }
              </div>
              <p>${S.escapeHTML(p.description)}</p>
              ${p.tech ? `<span class="badge badge-gray">${S.escapeHTML(p.tech)}</span>` : ''}
            </div>
          `
          )
          .join('');
      }

      // Connections (for own profile, fetch from backend GET /connections)
      const connCountEl = document.getElementById('prof-conn-count');
      const connEl = document.getElementById('prof-connections-list');
      if (isOwnProfile) {
        try {
          const connData = await S.apiRequest('/connections', { method: 'GET' });
          const accepted = (connData && connData.connections) || [];
          connCountEl.textContent = accepted.length;
          if (accepted.length === 0) {
            connEl.innerHTML = `<p style="color:var(--text-secondary); font-size:0.88rem;">No accepted connections yet. Discover students in Peer Connect!</p>`;
          } else {
            connEl.innerHTML = accepted
              .map(
                ({ peer }) => `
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
        } catch {
          connCountEl.textContent = '0';
          connEl.innerHTML = `<p style="color:var(--text-secondary); font-size:0.88rem;">Unable to load connections.</p>`;
        }
      } else {
        connCountEl.textContent = '—';
        connEl.innerHTML = `<p style="color:var(--text-secondary); font-size:0.88rem;">Connections are private to each student.</p>`;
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

    document.getElementById('edit-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();

      const fullName = document.getElementById('ep-fullname').value.trim();
      const college = document.getElementById('ep-college').value.trim();
      if (fullName.length < 3 || !college) {
        UI.showToast('Full name (min 3 characters) and college are required.', 'warning');
        return;
      }

      try {
        await S.updateMyProfile({
          fullName,
          college,
          department: document.getElementById('ep-dept').value,
          semester: Number(document.getElementById('ep-sem').value),
          academicYear: document.getElementById('ep-year').value,
          programmingLanguages: splitTags(document.getElementById('ep-langs').value),
          technicalSkills: splitTags(document.getElementById('ep-skills').value),
          interests: splitTags(document.getElementById('ep-interests').value),
          learningGoals: document.getElementById('ep-goals').value.trim(),
          about: document.getElementById('ep-about').value.trim(),
        });

        UI.closeModal('edit-profile-modal');
        UI.showToast('Profile updated and saved!', 'success');
        await renderProfile();
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to update profile.', 'error');
      }
    });

    // Add / Edit Project Modal
    const projModalTitle = document.querySelector('#add-project-modal .modal-title');
    const projSubmitBtn = document.querySelector('#add-project-form button[type="submit"]');

    document.getElementById('add-project-btn').addEventListener('click', () => {
      editingProjectId = null;
      document.getElementById('add-project-form').reset();
      if (projModalTitle) projModalTitle.textContent = 'Add Student Project';
      if (projSubmitBtn) projSubmitBtn.textContent = 'Add Project';
      UI.openModal('add-project-modal');
    });

    document.getElementById('add-project-form').addEventListener('submit', async (e) => {
      e.preventDefault();

      const title = document.getElementById('proj-title').value.trim();
      const description = document.getElementById('proj-desc').value.trim();
      const techStack = document.getElementById('proj-tech').value.trim();

      if (!title || !description) {
        UI.showToast('Project title and description are required.', 'warning');
        return;
      }

      try {
        if (editingProjectId) {
          await S.updateMyProject(editingProjectId, { title, description, techStack });
          UI.showToast('Project updated!', 'success');
        } else {
          await S.addMyProject({ title, description, techStack });
          UI.showToast('Project added to your profile!', 'success');
        }
        editingProjectId = null;
        document.getElementById('add-project-form').reset();
        UI.closeModal('add-project-modal');
        await renderProfile();
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to save project.', 'error');
      }
    });

    // Delegated actions for skills, interests, and projects
    document.addEventListener('click', async (e) => {
      if (e.target.id === 'quick-add-lang-btn' || e.target.id === 'quick-add-tech-btn') {
        const isLang = e.target.id === 'quick-add-lang-btn';
        const input = document.getElementById(isLang ? 'quick-add-lang' : 'quick-add-tech');
        const name = input ? input.value.trim() : '';
        if (!name) {
          UI.showToast('Enter a skill name first.', 'warning');
          return;
        }
        try {
          await S.addMySkill(name, isLang ? 'language' : 'technical');
          UI.showToast(`Added "${name}".`, 'success');
          await renderProfile();
        } catch (err) {
          UI.showToast((err && err.message) || 'Could not add skill.', 'error');
        }
        return;
      }

      if (e.target.id === 'quick-add-interest-btn') {
        const input = document.getElementById('quick-add-interest');
        const name = input ? input.value.trim() : '';
        if (!name) {
          UI.showToast('Enter an interest name first.', 'warning');
          return;
        }
        try {
          await S.addMyInterest(name);
          UI.showToast(`Added "${name}".`, 'success');
          await renderProfile();
        } catch (err) {
          UI.showToast((err && err.message) || 'Could not add interest.', 'error');
        }
        return;
      }

      const rmSkillBtn = e.target.closest('[data-remove-skill]');
      if (rmSkillBtn) {
        try {
          await S.removeMySkill(rmSkillBtn.dataset.removeSkill);
          UI.showToast('Skill removed.', 'info');
          await renderProfile();
        } catch (err) {
          UI.showToast((err && err.message) || 'Could not remove skill.', 'error');
        }
        return;
      }

      const rmIntBtn = e.target.closest('[data-remove-interest]');
      if (rmIntBtn) {
        try {
          await S.removeMyInterest(rmIntBtn.dataset.removeInterest);
          UI.showToast('Interest removed.', 'info');
          await renderProfile();
        } catch (err) {
          UI.showToast((err && err.message) || 'Could not remove interest.', 'error');
        }
        return;
      }

      const editProjBtn = e.target.closest('[data-edit-project]');
      if (editProjBtn && currentProfile) {
        const proj = (currentProfile.projects || []).find(
          (p) => String(p.id) === String(editProjBtn.dataset.editProject)
        );
        if (!proj) return;
        editingProjectId = proj.id;
        document.getElementById('proj-title').value = proj.title;
        document.getElementById('proj-desc').value = proj.description;
        document.getElementById('proj-tech').value = proj.techStack || proj.tech || '';
        if (projModalTitle) projModalTitle.textContent = 'Edit Student Project';
        if (projSubmitBtn) projSubmitBtn.textContent = 'Save Project';
        UI.openModal('add-project-modal');
        return;
      }

      const delProjBtn = e.target.closest('[data-delete-project]');
      if (delProjBtn) {
        const projectId = delProjBtn.dataset.deleteProject;
        UI.confirmDialog({
          title: 'Delete Project',
          message: 'Are you sure you want to remove this project from your profile?',
          confirmLabel: 'Delete',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.deleteMyProject(projectId);
              UI.showToast('Project deleted.', 'success');
              await renderProfile();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to delete project.', 'error');
            }
          },
        });
      }
    });

    function syncTopbarAvatar(profile) {
      const topbarTrigger = document.getElementById('profile-menu-btn');
      if (!topbarTrigger || !profile) return;
      const oldAvatar = topbarTrigger.querySelector('.avatar');
      if (oldAvatar) {
        oldAvatar.outerHTML = UI.renderAvatarHTML(profile, 'avatar-sm');
      }
    }

    const profileAvatarInput = document.getElementById('profile-avatar-input');
    const profileAvatarRemoveBtn = document.getElementById('profile-avatar-remove-btn');
    let isAvatarUploading = false;

    if (profileAvatarInput) {
      profileAvatarInput.addEventListener('change', async (e) => {
        if (isAvatarUploading) return;
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const check = S.validateAvatarFile(file);
        if (!check.ok) {
          profileAvatarInput.value = '';
          UI.showToast(check.message, 'error');
          return;
        }

        const magicOk = await S.validateAvatarMagicBytes(file);
        if (!magicOk) {
          profileAvatarInput.value = '';
          UI.showToast('Selected file is not a valid PNG, JPG, or WebP image.', 'error');
          return;
        }

        isAvatarUploading = true;
        const statusEl = document.getElementById('profile-avatar-status');
        const holderEl = document.getElementById('prof-avatar-holder');
        const prevHolderHtml = holderEl ? holderEl.innerHTML : '';
        const previewUrl = URL.createObjectURL(file);

        if (holderEl) {
          holderEl.innerHTML = `<div class="avatar avatar-xl"><img src="${previewUrl}" alt="Avatar Preview"></div>`;
        }
        if (statusEl) statusEl.textContent = 'Authorizing upload...';

        try {
          const authRes = await S.requestMyAvatarUploadUrl({
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type
          });
          const uploadInfo = authRes && authRes.upload;
          if (!uploadInfo || !uploadInfo.signedUrl || !uploadInfo.objectPath) {
            throw new Error('Failed to obtain upload authorization from the server.');
          }

          await S.uploadFileWithProgress(uploadInfo.signedUrl, file, (pct) => {
            if (statusEl) statusEl.textContent = `Uploading... ${pct}%`;
          });

          if (statusEl) statusEl.textContent = 'Saving to profile...';
          const confirmRes = await S.confirmMyAvatar(uploadInfo.objectPath);
          if (!confirmRes || !confirmRes.profile || !confirmRes.profile.avatar) {
            throw new Error('Server did not confirm profile picture storage.');
          }

          UI.showToast('Profile picture updated!', 'success');
          syncTopbarAvatar(confirmRes.profile);
          await renderProfile();
        } catch (err) {
          if (holderEl) holderEl.innerHTML = prevHolderHtml;
          if (statusEl) statusEl.textContent = '';
          UI.showToast((err && err.message) || 'Failed to upload profile picture.', 'error');
        } finally {
          URL.revokeObjectURL(previewUrl);
          profileAvatarInput.value = '';
          isAvatarUploading = false;
        }
      });
    }

    if (profileAvatarRemoveBtn) {
      profileAvatarRemoveBtn.addEventListener('click', () => {
        if (isAvatarUploading) return;
        UI.confirmDialog({
          title: 'Remove Profile Picture',
          message: 'Remove your custom profile picture and use your initials instead?',
          confirmLabel: 'Remove',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              const res = await S.removeMyAvatar();
              UI.showToast('Profile picture removed.', 'info');
              if (res && res.profile) syncTopbarAvatar(res.profile);
              await renderProfile();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to remove profile picture.', 'error');
            }
          }
        });
      });
    }

    await renderProfile();
  });
})();
