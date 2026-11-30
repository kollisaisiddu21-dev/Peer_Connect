/**
 * ============================================================================
 * PEER PORTAL — UPLOAD RESOURCE CONTROLLER (upload.js)
 * ============================================================================
 * Handles drag-and-drop selection, file type/size validation, IndexedDB binary
 * storage, and localStorage metadata persistence.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'ppt', 'pptx'];
  const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

  document.addEventListener('DOMContentLoaded', () => {
    const user = UI.initAppShell('upload');
    if (!user) return;

    const form = document.getElementById('upload-resource-form');
    const deptSelect = document.getElementById('up-department');
    const semSelect = document.getElementById('up-semester');
    const typeSelect = document.getElementById('up-type');
    const dropzone = document.getElementById('upload-dropzone');
    const fileInput = document.getElementById('up-file-input');
    const browseBtn = document.getElementById('browse-file-btn');
    const selectedCard = document.getElementById('selected-file-card');
    const selName = document.getElementById('sel-file-name');
    const selMeta = document.getElementById('sel-file-meta');
    const removeFileBtn = document.getElementById('remove-file-btn');
    const errFile = document.getElementById('err-up-file');

    // Pre-fill department & semester from student's profile
    if (user.department) deptSelect.value = user.department;
    if (user.semester) semSelect.value = user.semester;

    // Populate active categories
    const categories = S.getActiveCategories();
    typeSelect.innerHTML =
      '<option value="">Select Resource Type</option>' +
      categories.map((c) => `<option value="${S.escapeHTML(c.name)}">${S.escapeHTML(c.name)}</option>`).join('');

    let selectedFile = null;

    function getExtension(filename) {
      const parts = String(filename || '').split('.');
      return parts.length > 1 ? parts.pop().toLowerCase() : '';
    }

    function handleFileSelection(file) {
      errFile.textContent = '';
      if (!file) return;

      const ext = getExtension(file.name);
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        errFile.textContent = `Unsupported file format (.${ext || 'unknown'}). Allowed: PDF, DOC, DOCX, PPT, PPTX.`;
        selectedFile = null;
        selectedCard.classList.add('hidden');
        return;
      }

      if (file.size > MAX_FILE_BYTES) {
        errFile.textContent = `File exceeds 15 MB limit (${S.formatFileSize(file.size)}).`;
        selectedFile = null;
        selectedCard.classList.add('hidden');
        return;
      }

      selectedFile = file;
      selName.textContent = file.name;
      selMeta.textContent = `${ext.toUpperCase()} • ${S.formatFileSize(file.size)}`;
      selectedCard.classList.remove('hidden');
    }

    browseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });

    fileInput.addEventListener('change', (e) => {
      handleFileSelection(e.target.files[0]);
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });

    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('dragover');
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFileSelection(e.dataTransfer.files[0]);
      }
    });

    removeFileBtn.addEventListener('click', () => {
      selectedFile = null;
      fileInput.value = '';
      selectedCard.classList.add('hidden');
      errFile.textContent = '';
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      form.querySelectorAll('.error-text').forEach((el) => (el.textContent = ''));

      const title = document.getElementById('up-title').value.trim();
      const description = document.getElementById('up-description').value.trim();
      const department = deptSelect.value;
      const semester = semSelect.value;
      const subject = document.getElementById('up-subject').value.trim();
      const category = typeSelect.value;
      const visibility = document.getElementById('up-visibility').value;
      const keywordsRaw = document.getElementById('up-keywords').value;

      let valid = true;
      const setErr = (id, msg) => {
        const el = document.getElementById(id);
        if (el) el.textContent = msg;
        valid = false;
      };

      if (title.length < 4) setErr('err-up-title', 'Please provide a descriptive resource title (min 4 characters).');
      if (description.length < 10) setErr('err-up-desc', 'Please enter a helpful description (min 10 characters).');
      if (!department) setErr('err-up-dept', 'Please select a department.');
      if (!semester) setErr('err-up-sem', 'Please select a semester.');
      if (!subject) setErr('err-up-subj', 'Please enter the subject name.');
      if (!category) setErr('err-up-type', 'Please select a resource category.');
      if (!selectedFile) setErr('err-up-file', 'Please select a PDF, DOC, DOCX, PPT, or PPTX file to upload.');

      if (!valid) {
        UI.showToast('Please complete all required upload fields.', 'warning');
        return;
      }

      const submitBtn = document.getElementById('submit-upload-btn');
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving File...';

      const resourceId = 'res_' + Date.now();
      const ext = getExtension(selectedFile.name).toUpperCase();
      let storedInIDB = false;

      try {
        await S.FileVault.saveFileBlob(resourceId, selectedFile);
        storedInIDB = true;
      } catch (err) {
        console.error('IndexedDB save failed:', err);
        UI.showToast('IndexedDB unavailable; saving resource metadata only.', 'warning');
      }

      const keywords = keywordsRaw
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      const newResource = {
        id: resourceId,
        title,
        description,
        department,
        semester,
        subject,
        category,
        fileType: ext,
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        uploadedById: user.id,
        uploadedByName: user.fullName,
        uploadDate: new Date().toISOString().slice(0, 10),
        downloads: 0,
        visibility,
        status: 'Published',
        keywords,
        hasStoredBlob: storedInIDB,
        previewSummary: `${description}\n\nFile: ${selectedFile.name} (${S.formatFileSize(selectedFile.size)})`
      };

      S.updateData(S.STORAGE_KEYS.RESOURCES, (list) => [newResource, ...(list || [])], []);
      S.logActivity(user.id, `Uploaded "${title}" (${category})`, 'fa-cloud-arrow-up');

      UI.showToast('Academic resource uploaded and published!', 'success');
      setTimeout(() => {
        window.location.href = 'my-uploads.html';
      }, 750);
    });
  });
})();
