/**
 * ============================================================================
 * PEER CONNECT (PEER PORTAL) — REUSABLE LOADING SCREEN & API LOADER (loader.js)
 * ============================================================================
 * Loaded at the top of <body> on every page so the branded loading screen
 * appears immediately on initial open without flicker, tracks initial page
 * content + API readiness, handles slow networks and navigation transitions,
 * and shows a lightweight non-blocking indicator for slow API calls.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const MIN_INITIAL_DISPLAY_MS = 320;
  const INITIAL_SETTLE_DELAY_MS = 100;
  const INITIAL_SLOW_NOTICE_MS = 4000;
  const INITIAL_MAX_WAIT_MS = 15000;

  const API_INDICATOR_DELAY_MS = 280;
  const API_SLOW_NOTICE_MS = 4500;
  const API_MAX_STUCK_MS = 30000;

  const NAV_LOADER_DELAY_MS = 90;
  const NAV_FAILSAFE_HIDE_MS = 6000;

  const LOGO_PATH = 'assets/icons/logo.svg';

  const startTimestamp = Date.now();
  let domReady = document.readyState !== 'loading';
  let initialLoadActive = true;
  let activeInitialRequests = 0;
  let activeApiRequests = 0;
  const activeHolds = new Set();

  let settleTimer = null;
  let slowInitialTimer = null;
  let maxInitialTimer = null;

  let apiShowTimer = null;
  let apiSlowTimer = null;
  let apiFailsafeTimer = null;
  let currentApiLabel = 'Loading...';

  let navTimer = null;
  let navFailsafeTimer = null;

  let loaderEl = null;
  let statusEl = null;
  let apiBarEl = null;
  let apiPillEl = null;
  let apiPillTextEl = null;

  function ensureElements() {
    if (loaderEl && document.body && document.body.contains(loaderEl)) {
      return;
    }

    const host = document.body || document.documentElement;
    if (!host) return;

    if (!loaderEl) {
      loaderEl = document.createElement('div');
      loaderEl.id = 'pp-page-loader';
      loaderEl.className = 'pp-page-loader is-visible';
      loaderEl.setAttribute('role', 'status');
      loaderEl.setAttribute('aria-live', 'polite');
      loaderEl.setAttribute('aria-label', 'Loading Peer Connect');

      loaderEl.innerHTML = `
        <div class="pp-loader-content">
          <div class="pp-loader-logo-wrap" id="pp-loader-logo-wrap">
            <img src="${LOGO_PATH}" alt="Peer Connect Logo" class="pp-loader-logo" id="pp-loader-logo-img">
          </div>
          <h2 class="pp-loader-brand">Peer <span>Connect</span></h2>
          <p class="pp-loader-tagline">Learn Together. Share Knowledge. Grow Together.</p>
          <div class="pp-loader-spinner-wrap">
            <div class="pp-loader-spinner" aria-hidden="true"></div>
            <div class="pp-loader-status" id="pp-loader-status">Loading your workspace...</div>
          </div>
        </div>
      `;

      const logoImg = loaderEl.querySelector('#pp-loader-logo-img');
      if (logoImg) {
        logoImg.addEventListener('error', () => {
          const wrap = loaderEl.querySelector('#pp-loader-logo-wrap');
          if (wrap) {
            wrap.innerHTML = '<div class="pp-loader-text-logo">Peer <span>Connect</span></div>';
          }
        });
      }
    }

    if (!apiBarEl) {
      apiBarEl = document.createElement('div');
      apiBarEl.id = 'pp-api-bar';
      apiBarEl.className = 'pp-api-bar';
      apiBarEl.setAttribute('aria-hidden', 'true');
    }

    if (!apiPillEl) {
      apiPillEl = document.createElement('div');
      apiPillEl.id = 'pp-api-pill';
      apiPillEl.className = 'pp-api-pill';
      apiPillEl.setAttribute('role', 'status');
      apiPillEl.setAttribute('aria-live', 'polite');
      apiPillEl.innerHTML = `
        <span class="pp-api-pill-spinner" aria-hidden="true"></span>
        <span id="pp-api-pill-text">Loading...</span>
      `;
    }

    if (!host.contains(loaderEl)) host.appendChild(loaderEl);
    if (!host.contains(apiBarEl)) host.appendChild(apiBarEl);
    if (!host.contains(apiPillEl)) host.appendChild(apiPillEl);

    statusEl = loaderEl.querySelector('#pp-loader-status');
    apiPillTextEl = apiPillEl.querySelector('#pp-api-pill-text');
  }

  function setScrollLock(locked) {
    document.documentElement.classList.toggle('pp-loader-lock', Boolean(locked));
  }

  function clearInitialTimers() {
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
    if (slowInitialTimer) {
      clearTimeout(slowInitialTimer);
      slowInitialTimer = null;
    }
    if (maxInitialTimer) {
      clearTimeout(maxInitialTimer);
      maxInitialTimer = null;
    }
  }

  function showPageLoader(message = 'Loading...', options = {}) {
    ensureElements();
    if (!loaderEl) return;

    if (statusEl) {
      statusEl.textContent = message;
      statusEl.classList.remove('is-slow');
    }

    loaderEl.classList.remove('is-entering');
    if (options.animateIn) {
      // Force reflow so fade-in plays cleanly when re-opening for navigation
      void loaderEl.offsetWidth;
      loaderEl.classList.add('is-entering');
    }
    loaderEl.classList.add('is-visible');
    loaderEl.setAttribute('aria-hidden', 'false');
    setScrollLock(true);
  }

  function hidePageLoader(immediate = false) {
    initialLoadActive = false;
    clearInitialTimers();
    if (!loaderEl) {
      setScrollLock(false);
      return;
    }

    if (immediate) {
      const prevTransition = loaderEl.style.transition;
      loaderEl.style.transition = 'none';
      loaderEl.classList.remove('is-visible', 'is-entering');
      loaderEl.setAttribute('aria-hidden', 'true');
      void loaderEl.offsetHeight;
      loaderEl.style.transition = prevTransition;
    } else {
      loaderEl.classList.remove('is-visible', 'is-entering');
      loaderEl.setAttribute('aria-hidden', 'true');
    }

    setScrollLock(false);
  }

  function scheduleInitialSettle() {
    if (!initialLoadActive) return;

    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }

    if (!domReady || activeInitialRequests > 0 || activeHolds.size > 0) {
      return;
    }

    const elapsed = Date.now() - startTimestamp;
    const remainingMin = Math.max(0, MIN_INITIAL_DISPLAY_MS - elapsed);
    const delay = Math.max(INITIAL_SETTLE_DELAY_MS, remainingMin);

    settleTimer = setTimeout(() => {
      if (!initialLoadActive) return;
      if (domReady && activeInitialRequests === 0 && activeHolds.size === 0) {
        hidePageLoader(false);
      }
    }, delay);
  }

  function holdInitialLoad(key) {
    if (!initialLoadActive || !key) return;
    activeHolds.add(String(key));
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  }

  function releaseInitialLoad(key) {
    if (!key) return;
    activeHolds.delete(String(key));
    scheduleInitialSettle();
  }

  function hideApiIndicator() {
    if (apiShowTimer) {
      clearTimeout(apiShowTimer);
      apiShowTimer = null;
    }
    if (apiSlowTimer) {
      clearTimeout(apiSlowTimer);
      apiSlowTimer = null;
    }
    if (apiFailsafeTimer) {
      clearTimeout(apiFailsafeTimer);
      apiFailsafeTimer = null;
    }
    if (apiBarEl) apiBarEl.classList.remove('is-active');
    if (apiPillEl) apiPillEl.classList.remove('is-active');
  }

  function beginRequest(label = 'Loading...') {
    ensureElements();
    if (initialLoadActive) {
      activeInitialRequests += 1;
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      return { phase: 'initial' };
    }

    activeApiRequests += 1;
    currentApiLabel = label || 'Loading...';
    if (apiPillTextEl) {
      apiPillTextEl.textContent = currentApiLabel;
    }

    if (!apiShowTimer && apiBarEl && !apiBarEl.classList.contains('is-active')) {
      apiShowTimer = setTimeout(() => {
        apiShowTimer = null;
        if (activeApiRequests > 0) {
          if (apiPillTextEl) apiPillTextEl.textContent = currentApiLabel;
          if (apiBarEl) apiBarEl.classList.add('is-active');
          if (apiPillEl) apiPillEl.classList.add('is-active');
        }
      }, API_INDICATOR_DELAY_MS);
    }

    if (!apiSlowTimer) {
      apiSlowTimer = setTimeout(() => {
        apiSlowTimer = null;
        if (activeApiRequests > 0 && apiPillTextEl) {
          apiPillTextEl.textContent = 'Slow connection — still working...';
        }
      }, API_SLOW_NOTICE_MS);
    }

    if (apiFailsafeTimer) clearTimeout(apiFailsafeTimer);
    apiFailsafeTimer = setTimeout(() => {
      activeApiRequests = 0;
      hideApiIndicator();
    }, API_MAX_STUCK_MS);

    return { phase: 'api' };
  }

  function endRequest(token) {
    if (token && token.phase === 'initial') {
      activeInitialRequests = Math.max(0, activeInitialRequests - 1);
      scheduleInitialSettle();
      return;
    }

    activeApiRequests = Math.max(0, activeApiRequests - 1);
    if (activeApiRequests === 0) {
      hideApiIndicator();
    }
  }

  function isNavigableLink(anchor, event) {
    if (!anchor) return false;
    if (event.defaultPrevented) return false;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return false;
    }
    if (anchor.hasAttribute('download')) return false;

    const target = anchor.getAttribute('target');
    if (target && target !== '_self') return false;

    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) {
      return false;
    }

    try {
      const nextUrl = new URL(anchor.href, global.location.href);
      if (nextUrl.origin !== global.location.origin) return false;
      if (
        nextUrl.pathname === global.location.pathname &&
        nextUrl.search === global.location.search &&
        nextUrl.hash
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function bindNavigationHandlers() {
    document.addEventListener('click', (event) => {
      const anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
      if (!isNavigableLink(anchor, event)) return;

      if (navTimer) clearTimeout(navTimer);
      if (navFailsafeTimer) clearTimeout(navFailsafeTimer);

      navTimer = setTimeout(() => {
        navTimer = null;
        showPageLoader('Opening page...', { animateIn: true });
        navFailsafeTimer = setTimeout(() => {
          hidePageLoader(false);
        }, NAV_FAILSAFE_HIDE_MS);
      }, NAV_LOADER_DELAY_MS);
    });

    global.addEventListener('pageshow', (event) => {
      if (navTimer) {
        clearTimeout(navTimer);
        navTimer = null;
      }
      if (navFailsafeTimer) {
        clearTimeout(navFailsafeTimer);
        navFailsafeTimer = null;
      }
      if (event.persisted) {
        hidePageLoader(true);
        hideApiIndicator();
      }
    });
  }

  // Initialize immediately while <body> starts parsing
  ensureElements();
  setScrollLock(true);

  slowInitialTimer = setTimeout(() => {
    if (initialLoadActive && statusEl) {
      statusEl.textContent = 'Still loading — slower connection detected...';
      statusEl.classList.add('is-slow');
    }
  }, INITIAL_SLOW_NOTICE_MS);

  maxInitialTimer = setTimeout(() => {
    if (!initialLoadActive) return;
    hidePageLoader(false);
    if (global.PeerPortalUI && typeof global.PeerPortalUI.showToast === 'function') {
      global.PeerPortalUI.showToast(
        'Connection is taking longer than expected. Page displayed.',
        'warning'
      );
    }
  }, INITIAL_MAX_WAIT_MS);

  if (domReady) {
    scheduleInitialSettle();
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      domReady = true;
      ensureElements();
      scheduleInitialSettle();
    });
  }

  global.addEventListener('load', () => {
    domReady = true;
    scheduleInitialSettle();
  });

  bindNavigationHandlers();

  global.PeerPortalLoader = {
    showPageLoader,
    hidePageLoader,
    holdInitialLoad,
    releaseInitialLoad,
    beginRequest,
    endRequest
  };
})(window);
