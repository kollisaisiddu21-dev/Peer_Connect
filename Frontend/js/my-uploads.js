/**
 * ============================================================================
 * PEER PORTAL — MY UPLOADED RESOURCES (my-uploads.js)
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', () => {
    const user = UI.initAppShell('my-uploads');
    if (!user) return;

    const container = document.getElementById('my-uploads-container');
    const countLabel = document.getElementById('uploads-count-label');
    const editForm = document.getElementById('edit-upload-form');
    const editTypeSelect = document.getElementById('edit-res-type');

    const categories = S.getActiveCategories();
    editTypeSelect.innerHTML = categories
      .map((c) => `<option value="${S.escapeHTML(c.name)}">${S.escapeHTML(c.name)}</option>`)
      .join('');

    function renderUploads() {
      const uploads = S.getAllResources().filter((r) => r.uploadedById === user.id);
      countLabel.textContent = `${uploads.length} uploaded resource${uploads.length === 1 ? '' : 's'}`;

      if (uploads.length === 0) {
        container.innerHTML = `
          <div class="empty-state" style="border:none; border-radius:0;">
            <div class="empty-state-icon"><i class="fa-solid fa-cloud-arrow-up"></i></div>
            <h3>You Haven't Uploaded Anything Yet</h3>
            <p>Share your study notes, lab manuals, or solved question papers to help peers across your campus.</p>
            <a href="upload-resource.html" class="btn btn-primary btn-sm">Upload First Resource</a>
          </div>
        `;
        return;
      }

      container.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Resource Title</th>
              <th>Subject</th>
              <th>Semester</th>
              <th>Resource Type</th>
              <th>Upload Date</th>
              <th>Visibility</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${uploads
              .map(
                (res) => `
              <tr>
                <td>
                  <div style="font-weight:700; color:var(--secondary-black);">${S.escapeHTML(res.title)}</div>
                  <div style="font-size:0.78rem; color:var(--text-secondary);">${S.escapeHTML(res.fileType)} • ${S.formatFileSize(res.fileSize)}</div>
                </td>
                <td>${S.escapeHTML(res.subject)}</td>
                <td>Sem ${S.escapeHTML(res.semester)}</td>
                <td><span class="badge badge-gray">${S.escapeHTML(res.category)}</span></td>
                <td>${S.formatDate(res.uploadDate)}</td>
                <td>
                  <span class="badge ${res.visibility === 'Public' ? 'badge-info' : res.visibility === 'Private' ? 'badge-warning' : 'badge-gray'}">
                    ${S.escapeHTML(res.visibility)}
                  </span>
                </td>
                <td><span class="badge badge-success">${S.escapeHTML(res.status || 'Published')}</span></td>
                <td>
                  <div class="table-actions">
                    <button type="button" class="btn btn-outline btn-sm" data-view-upload="${res.id}" title="View">
                      <i class="fa-regular fa-eye"></i> View
                    </button>
                    <button type="button" class="btn btn-outline btn-sm" data-edit-upload="${res.id}" title="Edit">
                      <i class="fa-regular fa-pen-to-square"></i> Edit
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" data-delete-upload="${res.id}" title="Delete">
                      <i class="fa-regular fa-trash-can"></i> Delete
                    </button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    container.addEventListener('click', (e) => {
      const viewBtn = e.target.closest('[data-view-upload]');
      if (viewBtn) {
        UI.previewResource(viewBtn.dataset.viewUpload);
        return;
      }

      const editBtn = e.target.closest('[data-edit-upload]');
      if (editBtn) {
        const res = S.getAllResources().find((r) => r.id === editBtn.dataset.editUpload);
        if (!res) return;
        document.getElementById('edit-res-id').value = res.id;
        document.getElementById('edit-res-title').value = res.title;
        document.getElementById('edit-res-desc').value = res.description;
        document.getElementById('edit-res-subject').value = res.subject;
        document.getElementById('edit-res-semester').value = String(res.semester);
        document.getElementById('edit-res-type').value = res.category;
        document.getElementById('edit-res-visibility').value = res.visibility || 'Public';
        UI.openModal('edit-upload-modal');
        return;
      }

      const delBtn = e.target.closest('[data-delete-upload]');
      if (delBtn) {
        const resId = delBtn.dataset.deleteUpload;
        const target = S.getAllResources().find((r) => r.id === resId);
        UI.confirmDialog({
          title: 'Delete Uploaded Resource',
          message: `Are you sure you want to permanently delete "${target ? target.title : 'this resource'}"? This cannot be undone.`,
          confirmLabel: 'Delete Resource',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            S.updateData(
              S.STORAGE_KEYS.RESOURCES,
              (list) => (list || []).filter((r) => r.id !== resId),
              []
            );
            if (target && target.hasStoredBlob) {
              try {
                await S.FileVault.deleteFileBlob(resId);
              } catch (err) {
                console.warn('Could not delete file blob:', err);
              }
            }
            S.logActivity(user.id, `Deleted resource "${target ? target.title : resId}"`, 'fa-trash');
            UI.showToast('Resource deleted.', 'success');
            renderUploads();
          }
        });
      }
    });

    editForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('edit-res-id').value;
      const title = document.getElementById('edit-res-title').value.trim();
      const description = document.getElementById('edit-res-desc').value.trim();
      const subject = document.getElementById('edit-res-subject').value.trim();
      const semester = document.getElementById('edit-res-semester').value;
      const category = document.getElementById('edit-res-type').value;
      const visibility = document.getElementById('edit-res-visibility').value;

      if (!title || !description || !subject) {
        UI.showToast('Title, subject, and description are required.', 'warning');
        return;
      }

      S.updateData(
        S.STORAGE_KEYS.RESOURCES,
        (list) =>
          (list || []).map((r) =>
            r.id === id ? { ...r, title, description, subject, semester, category, visibility } : r
          ),
        []
      );

      UI.closeModal('edit-upload-modal');
      UI.showToast('Resource updated successfully.', 'success');
      renderUploads();
    });

    renderUploads();
  });
})();
