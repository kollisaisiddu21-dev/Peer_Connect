/**
 * ============================================================================
 * PEER PORTAL — MY UPLOADED RESOURCES (my-uploads.js)
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await UI.initAppShell('my-uploads');
    if (!user) return;

    const container = document.getElementById('my-uploads-container');
    const countLabel = document.getElementById('uploads-count-label');
    const editForm = document.getElementById('edit-upload-form');
    const editTypeSelect = document.getElementById('edit-res-type');

    let cachedUploads = [];

    try {
      const categories = await S.fetchCategories();
      editTypeSelect.innerHTML = categories
        .map((c) => `<option value="${S.escapeHTML(c.name)}">${S.escapeHTML(c.name)}</option>`)
        .join('');
    } catch (err) {
      UI.showToast((err && err.message) || 'Failed to load resource categories.', 'error');
    }

    async function renderUploads() {
      container.innerHTML = `
        <div class="empty-state" style="border:none; border-radius:0;">
          <div class="empty-state-icon"><i class="fa-solid fa-spinner fa-spin"></i></div>
          <h3>Loading Your Uploads...</h3>
          <p>Fetching your shared academic resources from the server.</p>
        </div>
      `;

      try {
        cachedUploads = await S.fetchMyUploads();
      } catch (err) {
        countLabel.textContent = '0 uploaded resources';
        container.innerHTML = `
          <div class="empty-state" style="border:none; border-radius:0;">
            <div class="empty-state-icon"><i class="fa-solid fa-circle-exclamation"></i></div>
            <h3>Unable to Load Uploads</h3>
            <p>${S.escapeHTML((err && err.message) || 'Please try again.')}</p>
            <button type="button" class="btn btn-primary btn-sm" id="retry-uploads-btn">Retry</button>
          </div>
        `;
        const retryBtn = document.getElementById('retry-uploads-btn');
        if (retryBtn) retryBtn.addEventListener('click', renderUploads);
        return;
      }

      countLabel.textContent = `${cachedUploads.length} uploaded resource${cachedUploads.length === 1 ? '' : 's'}`;

      if (cachedUploads.length === 0) {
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
            ${cachedUploads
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
                <td>
                  <span class="badge ${res.status === 'Removed' ? 'badge-warning' : 'badge-success'}">
                    ${S.escapeHTML(res.status || 'Published')}
                  </span>
                </td>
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
        const res = cachedUploads.find(
          (r) => String(r.id) === String(editBtn.dataset.editUpload)
        );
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
        const target = cachedUploads.find((r) => String(r.id) === String(resId));
        UI.confirmDialog({
          title: 'Delete Uploaded Resource',
          message: `Are you sure you want to permanently delete "${target ? target.title : 'this resource'}"? This cannot be undone.`,
          confirmLabel: 'Delete Resource',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            try {
              await S.deleteResource(resId);
              UI.showToast('Resource deleted.', 'success');
              await renderUploads();
            } catch (err) {
              UI.showToast((err && err.message) || 'Failed to delete resource.', 'error');
            }
          }
        });
      }
    });

    editForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('edit-res-id').value;
      const title = document.getElementById('edit-res-title').value.trim();
      const description = document.getElementById('edit-res-desc').value.trim();
      const subject = document.getElementById('edit-res-subject').value.trim();
      const semester = Number(document.getElementById('edit-res-semester').value);
      const category = document.getElementById('edit-res-type').value;
      const visibility = document.getElementById('edit-res-visibility').value;

      if (title.length < 4 || description.length < 10 || !subject) {
        UI.showToast(
          'Title (min 4 chars), description (min 10 chars), and subject are required.',
          'warning'
        );
        return;
      }

      const submitBtn = editForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        await S.updateResource(id, {
          title,
          description,
          subject,
          semester,
          category,
          visibility
        });
        UI.closeModal('edit-upload-modal');
        UI.showToast('Resource updated successfully.', 'success');
        await renderUploads();
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to update resource.', 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    await renderUploads();
  });
})();
