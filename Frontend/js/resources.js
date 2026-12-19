/**
 * ============================================================================
 * PEER PORTAL — ACADEMIC RESOURCES HUB (resources.js)
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await UI.initAppShell('resources', { allowGuest: true });

    const guestBanner = document.getElementById('resources-guest-banner');
    if (!user) {
      const uploadCta = document.querySelector('.page-header a[href="upload-resource.html"]');
      if (uploadCta) uploadCta.classList.add('hidden');
      if (guestBanner) {
        guestBanner.innerHTML = `
          <div class="demo-banner">
            <div>
              <i class="fa-solid fa-circle-info text-red"></i>
              <strong>Browsing as Guest:</strong> Sign in to download resources, bookmark materials, or upload files.
            </div>
            <a href="login.html?redirect=resources.html" class="btn btn-primary btn-sm">Student Login</a>
          </div>
        `;
      }
    }

    const searchInput = document.getElementById('res-search-input');
    const deptSelect = document.getElementById('filter-dept');
    const semSelect = document.getElementById('filter-sem');
    const subjectSelect = document.getElementById('filter-subject');
    const typeSelect = document.getElementById('filter-type');
    const dateSelect = document.getElementById('filter-date');
    const sortSelect = document.getElementById('sort-resources');
    const resetBtn = document.getElementById('reset-res-filters-btn');
    const pillsContainer = document.getElementById('resource-category-pills');
    const gridEl = document.getElementById('resources-grid');
    const countEl = document.getElementById('res-results-count');

    let categories = [];
    let bookmarkedIds = new Set();
    let searchDebounceTimer = null;
    let activeRequestToken = 0;

    async function loadUserBookmarkIds() {
      if (!user || user.role !== 'student') {
        bookmarkedIds = new Set();
        return;
      }
      try {
        const list = await S.fetchBookmarks();
        bookmarkedIds = new Set(list.map((b) => String(b.resourceId ?? b.id)));
      } catch {
        bookmarkedIds = new Set();
      }
    }

    function renderCategoryPills() {
      const selected = typeSelect.value;
      pillsContainer.innerHTML = `
        <button type="button" class="category-pill ${selected === '' ? 'active' : ''}" data-cat-pill="">
          <i class="fa-solid fa-border-all"></i> All Materials
        </button>
        ${categories
          .map(
            (cat) => `
            <button type="button" class="category-pill ${selected === cat.name ? 'active' : ''}" data-cat-pill="${S.escapeHTML(cat.name)}">
              <i class="fa-solid ${S.escapeHTML(cat.icon || 'fa-book')}"></i> ${S.escapeHTML(cat.name)}
            </button>`
          )
          .join('')}
      `;
    }

    function populateSubjectOptions(resources) {
      const currentSubj = subjectSelect.value;
      const subjects = Array.from(
        new Set((resources || []).map((r) => r.subject).filter(Boolean))
      ).sort();

      subjectSelect.innerHTML =
        '<option value="">All Subjects</option>' +
        subjects
          .map((sub) => `<option value="${S.escapeHTML(sub)}">${S.escapeHTML(sub)}</option>`)
          .join('');

      if (currentSubj && subjects.includes(currentSubj)) {
        subjectSelect.value = currentSubj;
      }
    }

    async function loadCategories() {
      try {
        categories = await S.fetchCategories();
      } catch (err) {
        categories = [];
        UI.showToast((err && err.message) || 'Failed to load resource categories.', 'error');
      }

      typeSelect.innerHTML =
        '<option value="">All Types</option>' +
        categories
          .map((cat) => `<option value="${S.escapeHTML(cat.name)}">${S.escapeHTML(cat.name)}</option>`)
          .join('');

      renderCategoryPills();
    }

    async function renderResources(options = {}) {
      const requestToken = ++activeRequestToken;

      gridEl.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-state-icon"><i class="fa-solid fa-spinner fa-spin"></i></div>
          <h3>Loading Academic Resources...</h3>
          <p>Fetching materials from the Peer Portal library.</p>
        </div>
      `;

      const filters = {
        q: searchInput.value.trim(),
        department: deptSelect.value,
        semester: semSelect.value,
        subject: subjectSelect.value,
        category: typeSelect.value,
        days: dateSelect.value,
        sort: sortSelect.value,
      };

      let list = [];
      try {
        list = await S.fetchResources(filters);
      } catch (err) {
        if (requestToken !== activeRequestToken) return;
        countEl.textContent = 'Showing 0 resources';
        gridEl.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <div class="empty-state-icon"><i class="fa-solid fa-circle-exclamation"></i></div>
            <h3>Unable to Load Resources</h3>
            <p>${S.escapeHTML((err && err.message) || 'Please check your connection and try again.')}</p>
            <button type="button" class="btn btn-primary btn-sm" id="res-retry-btn">Retry</button>
          </div>
        `;
        const retryBtn = document.getElementById('res-retry-btn');
        if (retryBtn) retryBtn.addEventListener('click', () => renderResources());
        return;
      }

      if (requestToken !== activeRequestToken) return;

      if (options.populateSubjects) {
        populateSubjectOptions(list);
      }

      countEl.textContent = `Showing ${list.length} resource${list.length === 1 ? '' : 's'}`;

      if (list.length === 0) {
        gridEl.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <div class="empty-state-icon"><i class="fa-solid fa-folder-open"></i></div>
            <h3>No Matching Academic Resources</h3>
            <p>Try clearing some filters or searching with a broader subject or keyword.</p>
            <button type="button" class="btn btn-primary btn-sm" id="empty-reset-btn">Clear Search &amp; Filters</button>
          </div>
        `;
        const emptyBtn = document.getElementById('empty-reset-btn');
        if (emptyBtn) emptyBtn.addEventListener('click', resetFilters);
        return;
      }

      gridEl.innerHTML = list
        .map((res) => {
          const bookmarked = user ? bookmarkedIds.has(String(res.id)) : false;
          return `
            <article class="resource-card">
              <div class="resource-card-top">
                <div style="display:flex; flex-wrap:wrap; gap:6px;">
                  <span class="file-type-badge"><i class="fa-solid fa-file"></i> ${S.escapeHTML(res.fileType)}</span>
                  <span class="badge badge-dark">${S.escapeHTML(res.category)}</span>
                </div>
                ${
                  user
                    ? `<button type="button" class="bookmark-btn ${bookmarked ? 'bookmarked' : ''}" data-bookmark-id="${res.id}" title="${bookmarked ? 'Remove Bookmark' : 'Save Bookmark'}" aria-label="${bookmarked ? 'Remove bookmark' : 'Bookmark resource'}">
                         <i class="${bookmarked ? 'fa-solid' : 'fa-regular'} fa-bookmark"></i>
                       </button>`
                    : ''
                }
              </div>

              <div>
                <h2 class="resource-title">${S.escapeHTML(res.title)}</h2>
              </div>

              <p class="resource-desc">${S.escapeHTML(res.description)}</p>

              <div class="resource-meta-grid">
                <span><i class="fa-solid fa-book-bookmark"></i> ${S.escapeHTML(res.subject)}</span>
                <span><i class="fa-solid fa-building-columns"></i> ${S.escapeHTML(res.department)} • Sem ${S.escapeHTML(res.semester)}</span>
                <span><i class="fa-solid fa-download"></i> ${res.downloads || 0}</span>
              </div>

              <div class="resource-author-row">
                <span><i class="fa-regular fa-user"></i> ${S.escapeHTML(res.uploadedByName)}</span>
                <div style="display:flex; align-items:center; gap:8px;">
                  ${
                    user && user.role === 'student' && Number(res.uploadedById) !== Number(user.id)
                      ? `<button type="button" class="btn btn-ghost btn-sm" data-report-resource="${res.id}" data-report-title="${S.escapeHTML(res.title)}" title="Report Resource" style="padding:2px 6px; font-size:0.78rem; color:var(--text-secondary);">
                           <i class="fa-regular fa-flag"></i> Report
                         </button>`
                      : ''
                  }
                  <span>${S.formatDate(res.uploadDate)}</span>
                </div>
              </div>

              <div class="resource-actions">
                <button type="button" class="btn btn-outline btn-sm" data-preview-id="${res.id}">
                  <i class="fa-regular fa-eye"></i> Preview
                </button>
                ${
                  user
                    ? `<button type="button" class="btn btn-primary btn-sm" data-download-id="${res.id}">
                         <i class="fa-solid fa-download"></i> Download
                       </button>`
                    : `<a href="login.html?redirect=resources.html" class="btn btn-primary btn-sm">
                         <i class="fa-solid fa-lock"></i> Login to Download
                       </a>`
                }
              </div>
            </article>
          `;
        })
        .join('');
    }

    function resetFilters() {
      searchInput.value = '';
      deptSelect.value = '';
      semSelect.value = '';
      subjectSelect.value = '';
      typeSelect.value = '';
      dateSelect.value = '';
      sortSelect.value = 'newest';
      renderCategoryPills();
      renderResources({ populateSubjects: true });
    }

    // Debounce search input to avoid duplicate API requests on every keystroke
    searchInput.addEventListener('input', () => {
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        renderResources();
      }, 250);
    });

    [deptSelect, semSelect, subjectSelect, dateSelect, sortSelect].forEach((el) => {
      el.addEventListener('change', () => renderResources());
    });

    typeSelect.addEventListener('change', () => {
      renderCategoryPills();
      renderResources();
    });

    pillsContainer.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-cat-pill]');
      if (!pill) return;
      typeSelect.value = pill.dataset.catPill;
      renderCategoryPills();
      renderResources();
    });

    resetBtn.addEventListener('click', resetFilters);

    gridEl.addEventListener('click', async (e) => {
      const previewBtn = e.target.closest('[data-preview-id]');
      if (previewBtn) {
        UI.previewResource(previewBtn.dataset.previewId);
        return;
      }

      const downloadBtn = e.target.closest('[data-download-id]');
      if (downloadBtn) {
        UI.downloadResource(downloadBtn.dataset.downloadId);
        return;
      }

      const reportBtn = e.target.closest('[data-report-resource]');
      if (reportBtn) {
        UI.openReportModal({
          type: 'resource',
          targetId: reportBtn.dataset.reportResource,
          targetLabel: reportBtn.dataset.reportTitle
        });
        return;
      }

      const bmBtn = e.target.closest('[data-bookmark-id]');
      if (bmBtn) {
        if (!user) {
          UI.showToast('Please log in to bookmark resources.', 'warning');
          setTimeout(() => {
            window.location.href = 'login.html?redirect=resources.html';
          }, 450);
          return;
        }
        if (bmBtn.dataset.loading === 'true') return;

        const resId = String(bmBtn.dataset.bookmarkId);
        const wasBookmarked = bookmarkedIds.has(resId);
        bmBtn.dataset.loading = 'true';
        bmBtn.disabled = true;

        try {
          if (wasBookmarked) {
            await S.removeBookmark(resId);
            bookmarkedIds.delete(resId);
            bmBtn.classList.remove('bookmarked');
            bmBtn.title = 'Save Bookmark';
            bmBtn.setAttribute('aria-label', 'Bookmark resource');
            bmBtn.innerHTML = '<i class="fa-regular fa-bookmark"></i>';
            UI.showToast('Removed from bookmarks.', 'info');
          } else {
            await S.addBookmark(resId);
            bookmarkedIds.add(resId);
            bmBtn.classList.add('bookmarked');
            bmBtn.title = 'Remove Bookmark';
            bmBtn.setAttribute('aria-label', 'Remove bookmark');
            bmBtn.innerHTML = '<i class="fa-solid fa-bookmark"></i>';
            UI.showToast('Resource saved to your bookmarks.', 'success');
          }
        } catch (err) {
          UI.showToast((err && err.message) || 'Failed to update bookmark.', 'error');
        } finally {
          delete bmBtn.dataset.loading;
          bmBtn.disabled = false;
        }
      }
    });

    document.addEventListener('pp:resources-updated', () => renderResources());

    await Promise.all([loadCategories(), loadUserBookmarkIds()]);
    const params = new URLSearchParams(window.location.search);
    if (params.get('category')) {
      typeSelect.value = params.get('category');
      renderCategoryPills();
    }
    if (params.get('q')) {
      searchInput.value = params.get('q');
    }

    await renderResources({ populateSubjects: true });
  });
})();
