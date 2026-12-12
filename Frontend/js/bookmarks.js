/**
 * ============================================================================
 * PEER PORTAL — MY BOOKMARKS (bookmarks.js)
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await UI.initAppShell('bookmarks');
    if (!user) return;

    const gridEl = document.getElementById('bookmarks-grid');
    const countLabel = document.getElementById('bm-count-label');

    async function renderBookmarks() {
      gridEl.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-state-icon"><i class="fa-solid fa-spinner fa-spin"></i></div>
          <h3>Loading Bookmarks...</h3>
          <p>Fetching your saved academic resources from the server.</p>
        </div>
      `;

      let resources = [];
      try {
        resources = await S.fetchBookmarks();
      } catch (err) {
        countLabel.textContent = '0 saved resources';
        gridEl.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <div class="empty-state-icon"><i class="fa-solid fa-circle-exclamation"></i></div>
            <h3>Unable to Load Bookmarks</h3>
            <p>${S.escapeHTML((err && err.message) || 'Please try again.')}</p>
            <button type="button" class="btn btn-primary btn-sm" id="bm-retry-btn">Retry</button>
          </div>
        `;
        const retryBtn = document.getElementById('bm-retry-btn');
        if (retryBtn) retryBtn.addEventListener('click', renderBookmarks);
        return;
      }

      countLabel.textContent = `${resources.length} saved resource${resources.length === 1 ? '' : 's'}`;

      if (resources.length === 0) {
        gridEl.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <div class="empty-state-icon"><i class="fa-regular fa-bookmark"></i></div>
            <h3>No Bookmarked Resources Yet</h3>
            <p>Explore notes, lab manuals, and question papers in the Academic Resources hub and click the bookmark icon to save them here.</p>
            <a href="resources.html" class="btn btn-primary btn-sm">Explore Resources</a>
          </div>
        `;
        return;
      }

      gridEl.innerHTML = resources
        .map(
          (res) => `
          <article class="resource-card">
            <div class="resource-card-top">
              <div style="display:flex; flex-wrap:wrap; gap:6px;">
                <span class="file-type-badge"><i class="fa-solid fa-file"></i> ${S.escapeHTML(res.fileType)}</span>
                <span class="badge badge-dark">${S.escapeHTML(res.category)}</span>
              </div>
              <button type="button" class="bookmark-btn bookmarked" data-remove-bm="${res.id}" title="Remove Bookmark" aria-label="Remove Bookmark">
                <i class="fa-solid fa-bookmark"></i>
              </button>
            </div>

            <h2 class="resource-title">${S.escapeHTML(res.title)}</h2>

            <div class="resource-meta-grid">
              <span><i class="fa-solid fa-book-bookmark"></i> ${S.escapeHTML(res.subject)}</span>
              <span><i class="fa-solid fa-graduation-cap"></i> Semester ${S.escapeHTML(res.semester)}</span>
            </div>

            <div class="resource-author-row">
              <span><i class="fa-regular fa-user"></i> ${S.escapeHTML(res.uploadedByName)}</span>
              <span>${S.formatDate(res.uploadDate)}</span>
            </div>

            <div class="resource-actions" style="grid-template-columns: 1fr 1fr;">
              <button type="button" class="btn btn-outline btn-sm" data-preview-id="${res.id}">
                <i class="fa-regular fa-eye"></i> Preview
              </button>
              <button type="button" class="btn btn-primary btn-sm" data-download-id="${res.id}">
                <i class="fa-solid fa-download"></i> Download
              </button>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-remove-bm="${res.id}" style="color:var(--primary-red); width:100%;">
              <i class="fa-solid fa-trash-can"></i> Remove Bookmark
            </button>
          </article>
        `
        )
        .join('');
    }

    gridEl.addEventListener('click', async (e) => {
      const prevBtn = e.target.closest('[data-preview-id]');
      if (prevBtn) {
        UI.previewResource(prevBtn.dataset.previewId);
        return;
      }

      const dlBtn = e.target.closest('[data-download-id]');
      if (dlBtn) {
        UI.downloadResource(dlBtn.dataset.downloadId);
        return;
      }

      const rmBtn = e.target.closest('[data-remove-bm]');
      if (rmBtn) {
        if (rmBtn.disabled) return;
        rmBtn.disabled = true;
        try {
          await S.removeBookmark(rmBtn.dataset.removeBm);
          UI.showToast('Bookmark removed.', 'info');
          await renderBookmarks();
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to remove bookmark.', 'error');
          rmBtn.disabled = false;
        }
      }
    });

    document.addEventListener('pp:resources-updated', renderBookmarks);
    await renderBookmarks();
  });
})();
