/**
 * ============================================================================
 * PEER PORTAL — API CLIENT & DATA LAYER (storage.js)
 * ============================================================================
 * Centralizes backend REST API communication (HTTP-only cookie auth),
 * USN formatting/validation, peer match scoring, and UI formatting utilities.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    USN_CONFIG: 'pp_usn_config'
  };

  /**
   * Future REST API mapping for Node.js + Express.js + MySQL backend.
   * Replace localStorage calls in each module with these endpoints later.
   * Note on MySQL Schema:
   *   usn VARCHAR(20) NOT NULL UNIQUE
   * Always store USN as VARCHAR/string (never numeric) to preserve leading
   * zeros and alphabetic college/branch identifiers (e.g., '01FE25BCS402').
   */
  // Use localhost backend in local development and relative /api/v1 proxy in production
  const isLocalHost =
    !global.location ||
    global.location.hostname === 'localhost' ||
    global.location.hostname === '127.0.0.1' ||
    global.location.protocol === 'file:';

  const API_BASE_URL = isLocalHost
    ? global.location && global.location.hostname === '127.0.0.1'
      ? 'http://127.0.0.1:5000/api/v1'
      : 'http://localhost:5000/api/v1'
    : '/api/v1';

  const API_INTEGRATION_CONFIG = {
    baseUrl: API_BASE_URL,
    mysqlSchemaNotes: {
      studentsUsnColumn: 'usn VARCHAR(20) NOT NULL UNIQUE'
    },
    endpoints: {
      login: 'POST /api/v1/auth/login',
      register: 'POST /api/v1/auth/register',
      logout: 'POST /api/v1/auth/logout',
      me: 'GET /api/v1/auth/me',
      students: 'GET /api/v1/students',
      studentProfile: 'PUT /api/v1/students/:id',
      resources: 'GET /api/v1/resources',
      uploadResource: 'POST /api/v1/resources',
      bookmarks: 'POST /api/v1/bookmarks/toggle',
      connections: 'POST /api/v1/connections',
      adminReports: 'GET /api/v1/admin/reports'
    }
  };

  /**
   * Reusable async HTTP client for Peer Portal REST APIs.
   * Uses HTTP-only cookie authentication via `credentials: 'include'`.
   */
  async function apiRequest(endpoint, options = {}) {
    const url = endpoint.startsWith('http')
      ? endpoint
      : `${API_INTEGRATION_CONFIG.baseUrl}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const headers = { ...(options.headers || {}) };

    let body = options.body;
    if (body !== undefined && !isFormData) {
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      if (typeof body !== 'string') {
        body = JSON.stringify(body);
      }
    }

    const loader = global.PeerPortalLoader;
    const loaderToken =
      loader && options.trackLoader !== false
        ? loader.beginRequest(options.loaderLabel || 'Loading...')
        : null;

    const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : 20000;
    const controller = !options.signal && typeof AbortController !== 'undefined' && timeoutMs > 0
      ? new AbortController()
      : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

    let response;
    try {
      try {
        response = await fetch(url, {
          ...options,
          headers,
          body,
          credentials: 'include',
          signal: options.signal || (controller ? controller.signal : undefined)
        });
      } catch (networkErr) {
        if (networkErr && networkErr.name === 'AbortError') {
          const timeoutErr = new Error('Request timed out. Please check your connection and try again.');
          timeoutErr.isNetworkError = true;
          timeoutErr.isTimeout = true;
          throw timeoutErr;
        }
        const err = new Error(
          `Unable to reach the backend server (${API_INTEGRATION_CONFIG.baseUrl}). Ensure the backend is running on port 5000.`
        );
        err.isNetworkError = true;
        err.cause = networkErr;
        throw err;
      }

      let data = null;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = await response.json();
        } catch {
          data = null;
        }
      }

      if (!response.ok) {
        const error = new Error(
          (data && data.message) || `Request failed with status ${response.status}`
        );
        error.status = response.status;
        error.data = data;
        throw error;
      }

      return data;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (loader && loaderToken) {
        loader.endRequest(loaderToken);
      }
    }
  }

  /* --------------------------------------------------------------------------
     Core Reusable localStorage Primitives
     -------------------------------------------------------------------------- */

  function getData(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      console.error('[PeerPortal Storage] getData failed:', key, err);
      return fallback;
    }
  }

  const USN_REGEX = /^[0-9]{2}[A-Z]{2}[0-9]{2}[A-Z]{3}[0-9]{3}$/;

  const DEFAULT_USN_CONFIG = {
    pattern: '^[0-9]{2}[A-Z]{2}[0-9]{2}[A-Z]{3}[0-9]{3}$',
    example: '01FE25BCS402',
    label: 'Format: 01FE25BCS402 (2 digits, 2 uppercase letters, 2 digits, 3 branch letters, 3 digits)'
  };

  function normalizeUSN(value) {
    return String(value ?? '').replace(/\s+/g, '').toUpperCase();
  }

  function formatUSN(value) {
    return String(value ?? '').trim().toUpperCase();
  }

  function isValidUSN(value) {
    const str = String(value ?? '');
    const cfg = getData(STORAGE_KEYS.USN_CONFIG, DEFAULT_USN_CONFIG);
    const regex = cfg && cfg.pattern ? new RegExp(cfg.pattern) : USN_REGEX;
    return regex.test(str);
  }

  /* --------------------------------------------------------------------------
     Backend Authentication Helpers (HTTP-only cookie session)
     -------------------------------------------------------------------------- */

  async function registerUser(payload) {
    return apiRequest('/auth/register', {
      method: 'POST',
      body: payload
    });
  }

  async function requestRegisterAvatarUploadUrl(payload) {
    return apiRequest('/auth/register/avatar-upload-url', {
      method: 'POST',
      body: payload,
      loaderLabel: 'Preparing photo upload...'
    });
  }

  async function loginUser(identifier, password, rememberMe = true) {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { identifier, password, rememberMe }
    });
    return data;
  }

  async function logoutUser() {
    await apiRequest('/auth/logout', { method: 'POST' });
  }

  async function fetchCurrentUser() {
    try {
      const data = await apiRequest('/auth/me', { method: 'GET' });
      return data && data.user ? data.user : null;
    } catch (err) {
      if (err && err.status === 401) {
        return null;
      }
      console.warn('[PeerPortal Auth] Failed to fetch current user:', err);
      return null;
    }
  }

  /* --------------------------------------------------------------------------
     Backend Student Profile, Skills, Interests & Projects Helpers
     -------------------------------------------------------------------------- */

  async function fetchMyProfile() {
    const data = await apiRequest('/profiles/me', { method: 'GET' });
    return data && data.profile ? data.profile : null;
  }

  async function fetchProfileById(userId) {
    const data = await apiRequest(`/profiles/${encodeURIComponent(userId)}`, {
      method: 'GET'
    });
    return data && data.profile ? data.profile : null;
  }

  async function updateMyProfile(payload) {
    return apiRequest('/profiles/me', {
      method: 'PUT',
      body: payload
    });
  }

  async function addMySkill(name, category = 'technical') {
    return apiRequest('/profiles/me/skills', {
      method: 'POST',
      body: { name, category }
    });
  }

  async function removeMySkill(skillId) {
    return apiRequest(`/profiles/me/skills/${encodeURIComponent(skillId)}`, {
      method: 'DELETE'
    });
  }

  async function addMyInterest(name) {
    return apiRequest('/profiles/me/interests', {
      method: 'POST',
      body: { name }
    });
  }

  async function removeMyInterest(interestId) {
    return apiRequest(`/profiles/me/interests/${encodeURIComponent(interestId)}`, {
      method: 'DELETE'
    });
  }

  async function addMyProject(payload) {
    return apiRequest('/profiles/me/projects', {
      method: 'POST',
      body: payload
    });
  }

  async function updateMyProject(projectId, payload) {
    return apiRequest(`/profiles/me/projects/${encodeURIComponent(projectId)}`, {
      method: 'PUT',
      body: payload
    });
  }

  async function deleteMyProject(projectId) {
    return apiRequest(`/profiles/me/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE'
    });
  }

  async function requestMyAvatarUploadUrl(payload) {
    return apiRequest('/profiles/me/avatar/upload-url', {
      method: 'POST',
      body: payload,
      loaderLabel: 'Preparing photo upload...'
    });
  }

  async function confirmMyAvatar(objectPath) {
    return apiRequest('/profiles/me/avatar', {
      method: 'PUT',
      body: { objectPath },
      loaderLabel: 'Saving profile picture...'
    });
  }

  async function removeMyAvatar() {
    return apiRequest('/profiles/me/avatar', {
      method: 'DELETE',
      loaderLabel: 'Removing profile picture...'
    });
  }

  /* --------------------------------------------------------------------------
     Backend Admin Student Management Helpers
     -------------------------------------------------------------------------- */

  async function fetchAdminStudents(query = '') {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    const data = await apiRequest(`/admin/students${qs}`, { method: 'GET' });
    return data && Array.isArray(data.students) ? data.students : [];
  }

  async function blockStudent(userId) {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}/block`, {
      method: 'PUT'
    });
  }

  async function unblockStudent(userId) {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}/unblock`, {
      method: 'PUT'
    });
  }

  async function fetchAdminDashboard() {
    return apiRequest('/admin/dashboard', { method: 'GET' });
  }

  async function fetchAdminResources(status = '') {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const data = await apiRequest(`/admin/resources${qs}`, { method: 'GET' });
    return data && Array.isArray(data.resources) ? data.resources : [];
  }

  async function fetchAdminPendingResources() {
    const data = await apiRequest('/admin/resources/pending', { method: 'GET' });
    return data && Array.isArray(data.resources) ? data.resources : [];
  }

  async function approveAdminResource(resourceId) {
    return apiRequest(`/admin/resources/${encodeURIComponent(resourceId)}/approve`, {
      method: 'PUT'
    });
  }

  async function rejectAdminResource(resourceId) {
    return apiRequest(`/admin/resources/${encodeURIComponent(resourceId)}/reject`, {
      method: 'PUT'
    });
  }

  async function fetchAdminCategories() {
    const data = await apiRequest('/admin/categories', { method: 'GET' });
    return data && Array.isArray(data.categories) ? data.categories : [];
  }

  async function createAdminCategory(payload) {
    return apiRequest('/admin/categories', {
      method: 'POST',
      body: payload
    });
  }

  async function updateAdminCategory(categoryId, payload) {
    return apiRequest(`/admin/categories/${encodeURIComponent(categoryId)}`, {
      method: 'PUT',
      body: payload
    });
  }

  async function deleteAdminCategory(categoryId) {
    return apiRequest(`/admin/categories/${encodeURIComponent(categoryId)}`, {
      method: 'DELETE'
    });
  }

  async function fetchAdminReports(status = '', type = '') {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (type) params.set('type', type);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const data = await apiRequest(`/admin/reports${qs}`, { method: 'GET' });
    return data && Array.isArray(data.reports) ? data.reports : [];
  }

  async function submitResourceReport(resourceId, payload) {
    return apiRequest(`/reports/resources/${encodeURIComponent(resourceId)}`, {
      method: 'POST',
      body: payload
    });
  }

  async function submitStudentReport(userId, payload) {
    return apiRequest(`/reports/students/${encodeURIComponent(userId)}`, {
      method: 'POST',
      body: payload
    });
  }

  async function fetchAdminReportById(reportId) {
    const data = await apiRequest(`/admin/reports/${encodeURIComponent(reportId)}`, {
      method: 'GET'
    });
    return data && data.report ? data.report : null;
  }

  async function resolveAdminReport(reportId, status) {
    return apiRequest(`/admin/reports/${encodeURIComponent(reportId)}`, {
      method: 'PUT',
      body: { status }
    });
  }

  async function fetchAdminsList() {
    const data = await apiRequest('/admin/admins', { method: 'GET' });
    return data && Array.isArray(data.admins) ? data.admins : [];
  }

  async function promoteToAdmin(userId) {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}/promote`, {
      method: 'PUT'
    });
  }

  async function demoteAdmin(userId) {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}/demote`, {
      method: 'PUT'
    });
  }

  /* --------------------------------------------------------------------------
     Backend Resource Library Helpers
     -------------------------------------------------------------------------- */

  async function fetchCategories() {
    const data = await apiRequest('/categories', { method: 'GET' });
    return data && Array.isArray(data.categories) ? data.categories : [];
  }

  async function fetchPublicStats() {
    const data = await apiRequest('/stats/public', { method: 'GET' });
    return data && data.stats ? data.stats : null;
  }

  async function fetchResources(filters = {}) {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.department) params.set('department', filters.department);
    if (filters.semester) params.set('semester', filters.semester);
    if (filters.subject) params.set('subject', filters.subject);
    if (filters.category) params.set('category', filters.category);
    if (filters.days) params.set('days', filters.days);
    if (filters.sort) params.set('sort', filters.sort);

    const qs = params.toString();
    const endpoint = qs ? `/resources?${qs}` : '/resources';
    const data = await apiRequest(endpoint, { method: 'GET' });
    return data && Array.isArray(data.resources) ? data.resources : [];
  }

  async function fetchResourceById(resourceId) {
    const data = await apiRequest(`/resources/${encodeURIComponent(resourceId)}`, {
      method: 'GET'
    });
    return data && data.resource ? data.resource : null;
  }

  async function uploadResource(formData) {
    return apiRequest('/resources', {
      method: 'POST',
      body: formData
    });
  }

  async function requestUploadUrl(payload) {
    return apiRequest('/resources/upload-url', {
      method: 'POST',
      body: payload
    });
  }

  async function uploadFileToSignedUrl(signedUrl, file) {
    const loader = global.PeerPortalLoader;
    const loaderToken = loader ? loader.beginRequest('Uploading file...') : null;
    let response;
    try {
      try {
        response = await fetch(signedUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': file.type || 'application/octet-stream'
          },
          body: file
        });
      } catch (networkErr) {
        const err = new Error('Network error while uploading file to cloud storage.');
        err.isNetworkError = true;
        err.cause = networkErr;
        throw err;
      }

      if (!response.ok) {
        throw new Error(`Cloud storage upload failed with status ${response.status}.`);
      }
      return true;
    } finally {
      if (loader && loaderToken) {
        loader.endRequest(loaderToken);
      }
    }
  }

  async function confirmResourceUpload(payload) {
    return apiRequest('/resources/confirm', {
      method: 'POST',
      body: payload
    });
  }

  async function fetchResourceBlob(endpoint) {
    const url = `${API_INTEGRATION_CONFIG.baseUrl}${endpoint}`;
    const loader = global.PeerPortalLoader;
    const loaderToken = loader ? loader.beginRequest('Preparing file...') : null;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 30000) : null;

    let response;
    try {
      try {
        response = await fetch(url, {
          method: 'GET',
          credentials: 'include',
          signal: controller ? controller.signal : undefined
        });
      } catch (networkErr) {
        if (networkErr && networkErr.name === 'AbortError') {
          const timeoutErr = new Error('File request timed out. Please try again.');
          timeoutErr.isNetworkError = true;
          timeoutErr.isTimeout = true;
          throw timeoutErr;
        }
        const err = new Error(
          `Unable to reach the backend server (${API_INTEGRATION_CONFIG.baseUrl}). Ensure the backend is running on port 5000.`
        );
        err.isNetworkError = true;
        err.cause = networkErr;
        throw err;
      }

      if (!response.ok) {
        let msg = `Request failed with status ${response.status}`;
        try {
          const data = await response.json();
          if (data && data.message) msg = data.message;
        } catch {
          // Ignore non-JSON error body
        }
        const err = new Error(msg);
        err.status = response.status;
        throw err;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/json')) {
        const data = await response.json();
        if (!data || !data.url) {
          throw new Error('Signed file URL was not returned by the server.');
        }
        const signedResponse = await fetch(data.url, {
          method: 'GET',
          mode: 'cors',
          signal: controller ? controller.signal : undefined
        });
        if (!signedResponse.ok) {
          throw new Error(`Failed to fetch file from storage (status ${signedResponse.status}).`);
        }
        return {
          blob: await signedResponse.blob(),
          contentDisposition: data.fileName ? `attachment; filename="${data.fileName}"` : '',
          contentType: signedResponse.headers.get('content-type') || ''
        };
      }

      return {
        blob: await response.blob(),
        contentDisposition: response.headers.get('content-disposition') || '',
        contentType: response.headers.get('content-type') || ''
      };
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (loader && loaderToken) {
        loader.endRequest(loaderToken);
      }
    }
  }

  async function fetchResourcePreviewBlob(resourceId) {
    return fetchResourceBlob(`/resources/${encodeURIComponent(resourceId)}/preview`);
  }

  async function fetchResourceDownloadBlob(resourceId) {
    return fetchResourceBlob(`/resources/${encodeURIComponent(resourceId)}/download`);
  }

  async function fetchMyUploads() {
    const data = await apiRequest('/resources/mine', { method: 'GET' });
    return data && Array.isArray(data.resources) ? data.resources : [];
  }

  async function updateResource(resourceId, payload) {
    return apiRequest(`/resources/${encodeURIComponent(resourceId)}`, {
      method: 'PUT',
      body: payload
    });
  }

  async function deleteResource(resourceId) {
    return apiRequest(`/resources/${encodeURIComponent(resourceId)}`, {
      method: 'DELETE'
    });
  }

  /* --------------------------------------------------------------------------
     Backend Bookmarks Helpers
     -------------------------------------------------------------------------- */

  async function fetchBookmarks() {
    const data = await apiRequest('/bookmarks', { method: 'GET' });
    return data && Array.isArray(data.bookmarks) ? data.bookmarks : [];
  }

  async function addBookmark(resourceId) {
    return apiRequest(`/bookmarks/${encodeURIComponent(resourceId)}`, {
      method: 'POST'
    });
  }

  async function removeBookmark(resourceId) {
    return apiRequest(`/bookmarks/${encodeURIComponent(resourceId)}`, {
      method: 'DELETE'
    });
  }

  /* --------------------------------------------------------------------------
     Backend Peer Connect, Connections & Notifications Helpers
     -------------------------------------------------------------------------- */

  async function fetchPeers(filters = {}) {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.department) params.set('department', filters.department);
    if (filters.semester) params.set('semester', filters.semester);
    if (filters.language) params.set('language', filters.language);
    if (filters.skill) params.set('skill', filters.skill);
    if (filters.interest) params.set('interest', filters.interest);
    if (filters.sort) params.set('sort', filters.sort);

    const qs = params.toString();
    const endpoint = qs ? `/peers?${qs}` : '/peers';
    const data = await apiRequest(endpoint, { method: 'GET' });
    return data && Array.isArray(data.peers) ? data.peers : [];
  }

  async function fetchPeerSuggestions() {
    const data = await apiRequest('/peers/suggestions', { method: 'GET' });
    return data && Array.isArray(data.suggestions) ? data.suggestions : [];
  }

  async function fetchAcceptedConnectionsList() {
    const data = await apiRequest('/connections', { method: 'GET' });
    return data && Array.isArray(data.connections) ? data.connections : [];
  }

  async function fetchIncomingConnectionRequests() {
    const data = await apiRequest('/connections/requests', { method: 'GET' });
    return data && Array.isArray(data.requests) ? data.requests : [];
  }

  async function sendPeerConnectionRequest(userId) {
    return apiRequest(`/connections/${encodeURIComponent(userId)}`, {
      method: 'POST'
    });
  }

  async function acceptConnectionRequest(connectionId) {
    return apiRequest(`/connections/${encodeURIComponent(connectionId)}/accept`, {
      method: 'PUT'
    });
  }

  async function rejectConnectionRequest(connectionId) {
    return apiRequest(`/connections/${encodeURIComponent(connectionId)}/reject`, {
      method: 'PUT'
    });
  }

  async function removeConnection(connectionId) {
    return apiRequest(`/connections/${encodeURIComponent(connectionId)}`, {
      method: 'DELETE'
    });
  }

  async function fetchNotifications() {
    const data = await apiRequest('/notifications', { method: 'GET' });
    return data && Array.isArray(data.notifications) ? data.notifications : [];
  }

  async function markNotificationRead(notificationId) {
    return apiRequest(`/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PUT'
    });
  }

  /* --------------------------------------------------------------------------
     Transparent Skill & Interest Matching Algorithm
     -------------------------------------------------------------------------- */
  function normalizeTag(tag) {
    const t = String(tag || '').trim().toLowerCase();
    if (t === 'dsa') return 'data structures and algorithms';
    return t;
  }

  function getCombinedSkills(student) {
    const langs = Array.isArray(student.programmingLanguages) ? student.programmingLanguages : [];
    const tech = Array.isArray(student.technicalSkills) ? student.technicalSkills : [];
    const map = new Map();
    [...langs, ...tech].forEach((item) => {
      const norm = normalizeTag(item);
      if (norm && !map.has(norm)) {
        map.set(norm, item.trim());
      }
    });
    return map;
  }

  function getNormalizedInterests(student) {
    const ints = Array.isArray(student.interests) ? student.interests : [];
    const map = new Map();
    ints.forEach((item) => {
      const norm = normalizeTag(item);
      if (norm && !map.has(norm)) {
        map.set(norm, item.trim());
      }
    });
    return map;
  }

  /**
   * Transparent formula:
   * - Skills have weight 1.2 each; Interests have weight 1.0 each.
   * - Percentage = round( (matchedWeight / referenceWeight) * 100 ), capped at 100.
   *   Reference weight uses the logged-in user's total weighted profile tags
   *   so common skills & interests immediately yield intuitive percentages
   *   (e.g., 75%, 88%, 50%, 0%).
   */
  function calculatePeerMatch(baseStudent, candidateStudent) {
    if (!baseStudent || !candidateStudent) {
      return { percentage: 0, matchedSkills: [], matchedInterests: [] };
    }

    const baseSkills = getCombinedSkills(baseStudent);
    const candSkills = getCombinedSkills(candidateStudent);
    const baseInts = getNormalizedInterests(baseStudent);
    const candInts = getNormalizedInterests(candidateStudent);

    const matchedSkills = [];
    baseSkills.forEach((label, norm) => {
      if (candSkills.has(norm)) matchedSkills.push(candSkills.get(norm) || label);
    });

    const matchedInterests = [];
    baseInts.forEach((label, norm) => {
      if (candInts.has(norm)) matchedInterests.push(candInts.get(norm) || label);
    });

    const SKILL_WEIGHT = 1.2;
    const INT_WEIGHT = 1.0;

    const totalBaseWeight = baseSkills.size * SKILL_WEIGHT + baseInts.size * INT_WEIGHT;
    if (totalBaseWeight === 0) {
      return { percentage: 0, matchedSkills, matchedInterests };
    }

    const matchedWeight =
      matchedSkills.length * SKILL_WEIGHT + matchedInterests.length * INT_WEIGHT;

    const percentage = Math.min(100, Math.round((matchedWeight / totalBaseWeight) * 100));

    return {
      percentage,
      matchedSkills,
      matchedInterests
    };
  }

  /* --------------------------------------------------------------------------
     Formatting & Security Escaping Utilities
     -------------------------------------------------------------------------- */

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    const parts = String(name || 'PP').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatFileSize(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }

  const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
  const ALLOWED_AVATAR_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
  const ALLOWED_AVATAR_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp']);

  function resolveAvatarUrl(avatar) {
    const raw = String(avatar || '').trim();
    if (!raw) return '';
    if (raw.startsWith('/api/v1/')) {
      return `${API_INTEGRATION_CONFIG.baseUrl}${raw.slice('/api/v1'.length)}`;
    }
    return raw;
  }

  function validateAvatarFile(file) {
    if (!file) {
      return { ok: false, message: 'No image file selected.' };
    }
    const parts = String(file.name || '').split('.');
    const ext = parts.length > 1 ? parts.pop().toLowerCase() : '';
    const mime = String(file.type || '').toLowerCase();

    if (!ALLOWED_AVATAR_EXTS.has(ext) || !ALLOWED_AVATAR_MIMES.has(mime)) {
      return {
        ok: false,
        message: 'Unsupported image format. Please choose a PNG, JPG, JPEG, or WebP image.'
      };
    }
    if (!file.size || file.size <= 0) {
      return { ok: false, message: 'Selected image file is empty.' };
    }
    if (file.size > MAX_AVATAR_BYTES) {
      return {
        ok: false,
        message: `Profile picture must be 5 MB or smaller (selected: ${formatFileSize(file.size)}).`
      };
    }
    return { ok: true, ext, mime };
  }

  async function validateAvatarMagicBytes(file) {
    if (!file || typeof file.slice !== 'function') return false;
    try {
      const buffer = await file.slice(0, 12).arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.length < 12) return false;
      const isPng =
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const isWebp =
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
      return isPng || isJpeg || isWebp;
    } catch {
      return true;
    }
  }

  function uploadFileWithProgress(signedUrl, file, onProgress) {
    const loader = global.PeerPortalLoader;
    const loaderToken = loader ? loader.beginRequest('Uploading image...') : null;

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', signedUrl, true);
      xhr.timeout = 60000;
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

      if (xhr.upload && typeof onProgress === 'function') {
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && e.total > 0) {
            onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
          }
        };
      }

      const finish = (err) => {
        if (loader && loaderToken) loader.endRequest(loaderToken);
        if (err) reject(err);
        else resolve(true);
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          if (typeof onProgress === 'function') onProgress(100);
          finish(null);
        } else {
          finish(new Error(`Image upload failed with status ${xhr.status}.`));
        }
      };

      xhr.onerror = () => finish(new Error('Network error while uploading image to cloud storage.'));
      xhr.ontimeout = () => finish(new Error('Image upload timed out. Please try again.'));
      xhr.onabort = () => finish(new Error('Image upload was cancelled.'));

      xhr.send(file);
    });
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  // Public API on window.PeerPortalStorage
  global.PeerPortalStorage = {
    STORAGE_KEYS,
    API_INTEGRATION_CONFIG,
    apiRequest,
    registerUser,
    requestRegisterAvatarUploadUrl,
    loginUser,
    logoutUser,
    fetchCurrentUser,
    fetchMyProfile,
    fetchProfileById,
    updateMyProfile,
    addMySkill,
    removeMySkill,
    addMyInterest,
    removeMyInterest,
    addMyProject,
    updateMyProject,
    deleteMyProject,
    requestMyAvatarUploadUrl,
    confirmMyAvatar,
    removeMyAvatar,
    MAX_AVATAR_BYTES,
    resolveAvatarUrl,
    validateAvatarFile,
    validateAvatarMagicBytes,
    uploadFileWithProgress,
    fetchAdminStudents,
    blockStudent,
    unblockStudent,
    fetchAdminDashboard,
    fetchAdminResources,
    fetchAdminPendingResources,
    approveAdminResource,
    rejectAdminResource,
    fetchAdminCategories,
    createAdminCategory,
    updateAdminCategory,
    deleteAdminCategory,
    fetchAdminReports,
    fetchAdminReportById,
    resolveAdminReport,
    submitResourceReport,
    submitStudentReport,
    fetchAdminsList,
    promoteToAdmin,
    demoteAdmin,
    fetchCategories,
    fetchPublicStats,
    fetchResources,
    fetchResourceById,
    uploadResource,
    requestUploadUrl,
    uploadFileToSignedUrl,
    confirmResourceUpload,
    fetchResourcePreviewBlob,
    fetchResourceDownloadBlob,
    fetchMyUploads,
    updateResource,
    deleteResource,
    fetchBookmarks,
    addBookmark,
    removeBookmark,
    fetchPeers,
    fetchPeerSuggestions,
    fetchAcceptedConnectionsList,
    fetchIncomingConnectionRequests,
    sendPeerConnectionRequest,
    acceptConnectionRequest,
    rejectConnectionRequest,
    removeConnection,
    fetchNotifications,
    markNotificationRead,
    getData,
    calculatePeerMatch,
    getCombinedSkills,
    escapeHTML,
    getInitials,
    formatFileSize,
    formatDate,
    USN_REGEX,
    DEFAULT_USN_CONFIG,
    normalizeUSN,
    formatUSN,
    isValidUSN
  };
})(window);
