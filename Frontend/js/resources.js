/**
 * ============================================================================
 * PEER PORTAL — ACADEMIC RESOURCES HUB (resources.js)
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  document.addEventListener('DOMContentLoaded', () => {
    const user = UI.initAppShell('resources', { allowGuest: true });

    const guestBanner = document.getElementById('resources-guest-banner');
    if (!user && guestBanner) {
      guestBanner.innerHTML = `
        <div class="demo-banner">
          <div>
            <i class="fa-solid fa-circle-info text-red"></i>
            <strong>Browsing as Guest:</strong> Sign in to bookmark resources, view department-only files, or upload materials.
          </div>
          <a href="login.html?redirect=resources.html" class="btn btn-primary btn-sm">Student Login</a>
        </div>
      `;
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

    const categories = S.getActiveCategories();

    function populateFilterOptions() {
      const resources = S.getAllResources();
      const subjects = Array.from(new Set(resources.map((r) => r.subject).filter(Boolean))).sort();

      subjectSelect.innerHTML = '<option value="">All Subjects</option>' +
        subjects.map((sub) => `<option value="${S.escapeHTML(sub)}">${S.escapeHTML(sub)}</option>`).join('');

      typeSelect.innerHTML = '<option value="">All Types</option>' +
        categories.map((cat) => `<option value="${S.escapeHTML(cat.name)}">${S.escapeHTML(cat.name)}</option>`).join('');

      renderCategoryPills();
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

    // Apply URL query params (?category=... or ?q=...)
    populateFilterOptions();
    const params = new URLSearchParams(window.location.search);
    if (params.get('category')) {
      typeSelect.value = params.get('category');
      renderCategoryPills();
    }
    if (params.get('q')) {
      searchInput.value = params.get('q');
    }

    function getVisibleResources() {
      const all = S.getAllResources();
      return all.filter((r) => {
        if (r.status === 'Removed') return false;
        if (r.visibility === 'Private') {
          return user && r.uploadedById === user.id;
        }
        if (r.visibility === 'Department Only') {
          if (!user) return false;
          return user.department === r.department || r.uploadedById === user.id;
        }
        return true;
      });
    }

    function renderResources() {
      const q = searchInput.value.trim().toLowerCase();
      const dept = deptSelect.value;
      const sem = semSelect.value;
      const subj = subjectSelect.value;
      const cat = typeSelect.value;
      const days = Number(dateSelect.value) || 0;
      const sort = sortSelect.value;

      const now = Date.now();
      let list = getVisibleResources().filter((r) => {
        if (q) {
          const haystack = [
            r.title,
            r.subject,
            r.description,
            r.uploadedByName,
            ...(r.keywords || [])
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        if (dept && r.department !== dept) return false;
        if (sem && String(r.semester) !== String(sem)) return false;
        if (subj && r.subject !== subj) return false;
        if (cat && r.category !== cat) return false;
        if (days > 0) {
          const uploadTs = new Date(r.uploadDate).getTime();
          const diffDays = (now - uploadTs) / (1000 * 60 * 60 * 24);
          if (diffDays > days) return false;
        }
        return true;
      });

      list.sort((a, b) => {
        if (sort === 'oldest') return new Date(a.uploadDate) - new Date(b.uploadDate);
        if (sort === 'popular') return (b.downloads || 0) - (a.downloads || 0);
        return new Date(b.uploadDate) - new Date(a.uploadDate);
      });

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
          const bookmarked = user ? S.isBookmarked(res.id, user.id) : false;
          return `
            <article class="resource-card">
              <div class="resource-card-top">
                <div style="display:flex; flex-wrap:wrap; gap:6px;">
                  <span class="file-type-badge"><i class="fa-solid fa-file"></i> ${S.escapeHTML(res.fileType)}</span>
                  <span class="badge badge-dark">${S.escapeHTML(res.category)}</span>
                </div>
                <button type="button" class="bookmark-btn ${bookmarked ? 'bookmarked' : ''}" data-bookmark-id="${res.id}" title="${bookmarked ? 'Remove Bookmark' : 'Save Bookmark'}" aria-label="${bookmarked ? 'Remove bookmark' : 'Bookmark resource'}">
                  <i class="${bookmarked ? 'fa-solid' : 'fa-regular'} fa-bookmark"></i>
                </button>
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
                <span>${S.formatDate(res.uploadDate)}</span>
              </div>

              <div class="resource-actions">
                <button type="button" class="btn btn-outline btn-sm" data-preview-id="${res.id}">
                  <i class="fa-regular fa-eye"></i> Preview
                </button>
                <button type="button" class="btn btn-primary btn-sm" data-download-id="${res.id}">
                  <i class="fa-solid fa-download"></i> Download
                </button>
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
      renderResources();
    }

    [searchInput, deptSelect, semSelect, subjectSelect, dateSelect, sortSelect].forEach((el) => {
      el.addEventListener('input', renderResources);
      el.addEventListener('change', renderResources);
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

    gridEl.addEventListener('click', (e) => {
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

      const bmBtn = e.target.closest('[data-bookmark-id]');
      if (bmBtn) {
        if (!user) {
          UI.showToast('Please log in to bookmark resources.', 'warning');
          return;
        }
        const res = S.toggleBookmark(bmBtn.dataset.bookmarkId, user.id);
        UI.showToast(res.added ? 'Resource saved to your bookmarks.' : 'Removed from bookmarks.', 'success');
        renderResources();
      }
    });

    document.addEventListener('pp:resources-updated', renderResources);
    renderResources();
  });
})();
