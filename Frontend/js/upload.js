/**
 * ============================================================================
 * PEER PORTAL — UPLOAD RESOURCE CONTROLLER (upload.js)
 * ============================================================================
 * Handles drag-and-drop selection, 10 MB / file type validation, and
 * multipart/form-data upload to POST /api/v1/resources.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'ppt', 'pptx'];
  const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB (matches backend limit)

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await UI.initAppShell('upload');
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
    const submitBtn = document.getElementById('submit-upload-btn');

    // Pre-fill department & semester from authenticated student's profile
    if (user.department) deptSelect.value = user.department;
    if (user.semester) semSelect.value = String(user.semester);

    // Load active categories from backend GET /api/v1/categories
    try {
      const categories = await S.fetchCategories();
      typeSelect.innerHTML =
        '<option value="">Select Resource Type</option>' +
        categories
          .map((c) => `<option value="${S.escapeHTML(c.id)}">${S.escapeHTML(c.name)}</option>`)
          .join('');
    } catch (err) {
      typeSelect.innerHTML = '<option value="">Unable to load categories</option>';
      UI.showToast((err && err.message) || 'Failed to load resource categories.', 'error');
    }

    let selectedFile = null;
    let isSubmitting = false;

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
        errFile.textContent = `File exceeds 10 MB limit (${S.formatFileSize(file.size)}).`;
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
      if (isSubmitting) return;

      form.querySelectorAll('.error-text').forEach((el) => (el.textContent = ''));

      const title = document.getElementById('up-title').value.trim();
      const description = document.getElementById('up-description').value.trim();
      const department = deptSelect.value;
      const semester = semSelect.value;
      const subject = document.getElementById('up-subject').value.trim();
      const categoryId = typeSelect.value;
      const visibility = document.getElementById('up-visibility').value;
      const keywordsRaw = document.getElementById('up-keywords').value.trim();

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
      if (!categoryId) setErr('err-up-type', 'Please select a resource category.');
      if (!selectedFile) setErr('err-up-file', 'Please select a PDF, DOC, DOCX, PPT, or PPTX file to upload.');

      if (!valid) {
        UI.showToast('Please complete all required upload fields.', 'warning');
        return;
      }

      isSubmitting = true;
      const originalBtnHtml = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Authorizing...';

      const metadataPayload = {
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        mimeType: selectedFile.type || 'application/octet-stream',
        title,
        description,
        department,
        semester: Number(semester),
        subject,
        categoryId: Number(categoryId),
        visibility,
        keywords: keywordsRaw
      };

      try {
        const authRes = await S.requestUploadUrl(metadataPayload);
        if (!authRes || !authRes.upload || !authRes.upload.signedUrl || !authRes.upload.objectPath) {
          throw new Error('Failed to obtain signed upload URL.');
        }

        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';
        await S.uploadFileToSignedUrl(authRes.upload.signedUrl, selectedFile);

        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
        await S.confirmResourceUpload({
          ...metadataPayload,
          objectPath: authRes.upload.objectPath
        });

        UI.showToast('Academic resource uploaded and published!', 'success');
        setTimeout(() => {
          window.location.href = 'resources.html';
        }, 700);
      } catch (err) {
        UI.showToast((err && err.message) || 'Failed to upload resource.', 'error');
        isSubmitting = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnHtml;
      }
    });
  });
})();
