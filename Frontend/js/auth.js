
/**
 * ============================================================================
 * PEER PORTAL — AUTHENTICATION CONTROLLER (auth.js)
 * ============================================================================
 * Handles student login, registration, password visibility toggles,
 * configurable USN validation, and demonstration password reset.
 * ============================================================================
 */

(function () {
  'use strict';

  const S = window.PeerPortalStorage;
  const UI = window.PeerPortalUI;

  const PROGRAMMING_LANGUAGES = [
    'C', 'C++', 'Java', 'Python', 'JavaScript', 'MATLAB', 'SQL', 'TypeScript'
  ];

  const TECHNICAL_SKILLS = [
    'HTML',
    'CSS',
    'React',
    'Node.js',
    'MySQL',
    'MongoDB',
    'Machine Learning',
    'Data Structures and Algorithms',
    'Git',
    'Linux',
    'Embedded Systems',
    'Verilog'
  ];

  const INTEREST_AREAS = [
    'Web Development',
    'Competitive Programming',
    'Artificial Intelligence',
    'Data Science',
    'System Design',
    'Cloud Computing',
    'Cybersecurity',
    'UI/UX Design',
    'Open Source',
    'Robotics',
    'Embedded Firmware'
  ];

  /* --------------------------------------------------------------------------
     Password Visibility Toggles
  -------------------------------------------------------------------------- */

  function initPasswordToggles() {
    document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-toggle-pw');
        const input = document.getElementById(targetId);

        if (!input) return;

        const isPw = input.type === 'password';
        input.type = isPw ? 'text' : 'password';

        btn.innerHTML = isPw
          ? '<i class="fa-regular fa-eye-slash"></i>'
          : '<i class="fa-regular fa-eye"></i>';
      });
    });
  }

  /* --------------------------------------------------------------------------
     Login Page Logic (login.html)
  -------------------------------------------------------------------------- */

  function initLoginPage() {
    const form = document.getElementById('login-form');
    if (!form) return;

    const identifierEl = document.getElementById('login-identifier');
    const passwordEl = document.getElementById('login-password');
    const rememberEl = document.getElementById('remember-me');
    const errIdentifier = document.getElementById('login-identifier-error');
    const errPassword = document.getElementById('login-password-error');
    const errForm = document.getElementById('login-form-error');

    // Forgot Password modal
    const forgotBtn = document.getElementById('forgot-password-btn');
    const forgotForm = document.getElementById('forgot-password-form');

    if (forgotBtn) {
      forgotBtn.addEventListener('click', () => {
        UI.openModal('forgot-password-modal');
      });
    }

    if (forgotForm) {
      forgotForm.addEventListener('submit', (e) => {
        e.preventDefault();

        const resetErr = document.getElementById('reset-error');

        resetErr.textContent =
          'Password reset via email is not enabled yet. Please contact support@peerportal.edu.';
      });
    }

    // Login Submission (Backend POST /api/v1/auth/login)
    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      errIdentifier.textContent = '';
      errPassword.textContent = '';
      errForm.textContent = '';

      const identifier = identifierEl.value.trim();
      const password = passwordEl.value;

      let valid = true;

      if (!identifier) {
        errIdentifier.textContent =
          'Please enter your registered Email or USN.';
        valid = false;
      }

      if (!password) {
        errPassword.textContent = 'Please enter your password.';
        valid = false;
      }

      if (!valid) return;

      const submitBtn = form.querySelector('button[type="submit"]');

      if (submitBtn) submitBtn.disabled = true;

      try {
        const result = await S.loginUser(
          identifier,
          password,
          rememberEl ? rememberEl.checked : true
        );

        const user = result && result.user;

        UI.showToast(
          `Welcome back, ${user ? user.fullName : 'Student'}!`,
          'success'
        );

        const params = new URLSearchParams(window.location.search);

        const defaultTarget =
          user && user.role === 'admin'
            ? 'admin.html'
            : 'dashboard.html';

        const redirect = params.get('redirect') || defaultTarget;

        setTimeout(() => {
          window.location.href = redirect;
        }, 450);

      } catch (err) {
        errForm.textContent =
          (err && err.message) || 'Invalid Email/USN or password.';

        UI.showToast(errForm.textContent, 'error');

      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  /* --------------------------------------------------------------------------
     Signup Page Logic (signup.html)
  -------------------------------------------------------------------------- */

  function renderChipSelector(containerId, items, preselected = []) {
    const container = document.getElementById(containerId);

    if (!container) return;

    container.innerHTML = '';

    items.forEach((item) => {
      const btn = document.createElement('button');

      btn.type = 'button';
      btn.className =
        'chip-option' + (preselected.includes(item) ? ' selected' : '');

      btn.textContent = item;
      btn.dataset.value = item;

      btn.addEventListener('click', () => {
        btn.classList.toggle('selected');
      });

      container.appendChild(btn);
    });
  }

  function getSelectedChips(containerId) {
    const container = document.getElementById(containerId);

    if (!container) return [];

    return Array.from(
      container.querySelectorAll('.chip-option.selected')
    ).map((el) => el.dataset.value);
  }

  function initSignupPage() {
    const form = document.getElementById('signup-form');

    if (!form) return;

    renderChipSelector('lang-chips', PROGRAMMING_LANGUAGES);
    renderChipSelector('tech-chips', TECHNICAL_SKILLS);
    renderChipSelector('interest-chips', INTEREST_AREAS);

    // Configurable USN Hint
    const usnConfig = S.getData(
      S.STORAGE_KEYS.USN_CONFIG,
      S.DEFAULT_USN_CONFIG
    );

    const usnHint = document.getElementById('usn-format-hint');

    if (usnHint) {
      usnHint.textContent = usnConfig.label;
    }

    // Custom Skill Adder
    const addSkillBtn = document.getElementById('add-custom-skill-btn');
    const customSkillInput = document.getElementById('custom-skill-input');

    if (addSkillBtn && customSkillInput) {
      addSkillBtn.addEventListener('click', () => {
        const val = customSkillInput.value.trim();

        if (!val) return;

        const container = document.getElementById('tech-chips');

        const exists = Array.from(
          container.querySelectorAll('.chip-option')
        ).find(
          (el) => el.dataset.value.toLowerCase() === val.toLowerCase()
        );

        if (exists) {
          exists.classList.add('selected');
        } else {
          const btn = document.createElement('button');

          btn.type = 'button';
          btn.className = 'chip-option selected';
          btn.textContent = val;
          btn.dataset.value = val;

          btn.addEventListener('click', () => {
            btn.classList.toggle('selected');
          });

          container.appendChild(btn);
        }

        customSkillInput.value = '';
      });
    }

    // Optional Avatar Upload (validated + uploaded permanently via signed Supabase URL on submit)
    let selectedAvatarFile = null;
    let avatarPreviewObjectUrl = '';

    const avatarInput = document.getElementById('signup-avatar-input');
    const avatarPreview = document.getElementById('signup-avatar-preview');
    const avatarLabel = document.getElementById('signup-avatar-label');
    const avatarRemoveBtn = document.getElementById('signup-avatar-remove-btn');
    const avatarHint = document.getElementById('signup-avatar-hint');
    const avatarErr = document.getElementById('err-avatar');
    const avatarProgressWrap = document.getElementById('signup-avatar-progress');
    const avatarProgressBar = document.getElementById('signup-avatar-progress-bar');
    const avatarProgressText = document.getElementById('signup-avatar-progress-text');
    const nameInput = document.getElementById('signup-fullname');

    function resetAvatarSelection() {
      if (avatarPreviewObjectUrl) {
        URL.revokeObjectURL(avatarPreviewObjectUrl);
        avatarPreviewObjectUrl = '';
      }
      selectedAvatarFile = null;
      if (avatarInput) avatarInput.value = '';
      if (avatarPreview) {
        avatarPreview.textContent = S.getInitials((nameInput && nameInput.value) || 'PP');
      }
      if (avatarLabel) {
        avatarLabel.innerHTML = '<i class="fa-solid fa-camera"></i> Choose Image';
      }
      if (avatarRemoveBtn) avatarRemoveBtn.classList.add('hidden');
      if (avatarHint) {
        avatarHint.textContent = 'PNG, JPG, JPEG or WebP (max 5 MB). Saved securely to your account.';
      }
      if (avatarProgressWrap) avatarProgressWrap.classList.add('hidden');
      if (avatarProgressBar) avatarProgressBar.style.width = '0%';
    }

    if (nameInput && avatarPreview) {
      nameInput.addEventListener('input', () => {
        if (!selectedAvatarFile) {
          avatarPreview.textContent = S.getInitials(nameInput.value || 'PP');
        }
      });
    }

    if (avatarRemoveBtn) {
      avatarRemoveBtn.addEventListener('click', () => {
        if (avatarErr) avatarErr.textContent = '';
        resetAvatarSelection();
      });
    }

    if (avatarInput && avatarPreview) {
      avatarInput.addEventListener('change', async (e) => {
        if (avatarErr) avatarErr.textContent = '';
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const check = S.validateAvatarFile(file);
        if (!check.ok) {
          avatarInput.value = '';
          if (avatarErr) avatarErr.textContent = check.message;
          UI.showToast(check.message, 'error');
          return;
        }

        const magicOk = await S.validateAvatarMagicBytes(file);
        if (!magicOk) {
          avatarInput.value = '';
          const msg = 'The selected file is not a valid PNG, JPG, or WebP image.';
          if (avatarErr) avatarErr.textContent = msg;
          UI.showToast(msg, 'error');
          return;
        }

        if (avatarPreviewObjectUrl) {
          URL.revokeObjectURL(avatarPreviewObjectUrl);
        }
        avatarPreviewObjectUrl = URL.createObjectURL(file);
        selectedAvatarFile = file;

        avatarPreview.innerHTML = `<img src="${avatarPreviewObjectUrl}" alt="Avatar Preview">`;
        if (avatarLabel) {
          avatarLabel.innerHTML = '<i class="fa-solid fa-rotate"></i> Change Image';
        }
        if (avatarRemoveBtn) avatarRemoveBtn.classList.remove('hidden');
        if (avatarHint) {
          avatarHint.textContent = `${file.name} (${S.formatFileSize(file.size)}) ready to upload.`;
        }
      });
    }

    // Registration Submit (Backend POST /api/v1/auth/register)
    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      // Clear previous errors
      form.querySelectorAll('.error-text').forEach((el) => {
        el.textContent = '';
      });

      const fullName = document.getElementById('signup-fullname').value.trim();

      const usn = document.getElementById('signup-usn')
        .value.trim().toUpperCase();

      const email = document.getElementById('signup-email')
        .value.trim().toLowerCase();

      const password = document.getElementById('signup-password').value;
      const confirmPw = document.getElementById('signup-confirm-password').value;

      const college = document.getElementById('signup-college').value.trim();
      const department = document.getElementById('signup-department').value;
      const semester = document.getElementById('signup-semester').value;
      const academicYear = document.getElementById('signup-year').value;

      const langs = getSelectedChips('lang-chips');
      const techSkills = getSelectedChips('tech-chips');
      const interests = getSelectedChips('interest-chips');

      const learningGoals = document.getElementById('signup-goals').value.trim();
      const about = document.getElementById('signup-about').value.trim();

      let isValid = true;

      const setErr = (id, msg) => {
        const el = document.getElementById(id);

        if (el) el.textContent = msg;

        isValid = false;
      };

      if (fullName.length < 3) {
        setErr(
          'err-fullname',
          'Please enter your full name (min 3 characters).'
        );
      }

      if (!usn || !S.isValidUSN(usn)) {
        setErr(
          'err-usn',
          'Invalid USN format. Example: 01FE25BCS022'
        );
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!email || !emailRegex.test(email)) {
        setErr('err-email', 'Please enter a valid email address.');
      }

      if (password.length < 6) {
        setErr('err-password', 'Password must be at least 6 characters.');
      }

      if (confirmPw !== password) {
        setErr('err-confirm-password', 'Passwords do not match.');
      }

      if (!college) {
        setErr('err-college', 'College name is required.');
      }

      if (!department) {
        setErr('err-department', 'Please select your department.');
      }

      if (!semester) {
        setErr('err-semester', 'Please select your semester.');
      }

      if (!academicYear) {
        setErr('err-year', 'Please select your academic year.');
      }

      if (langs.length === 0) {
        setErr('err-langs', 'Select at least one programming language.');
      }

      if (techSkills.length === 0) {
        setErr('err-skills', 'Select at least one technical skill.');
      }

      if (interests.length === 0) {
        setErr('err-interests', 'Select at least one area of interest.');
      }

      if (!learningGoals) {
        setErr('err-goals', 'Please share your learning goals.');
      }

      if (!about) {
        setErr('err-about', 'Please write a short introduction.');
      }

      if (!isValid) {
        UI.showToast(
          'Please fix the highlighted registration fields.',
          'warning'
        );
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

      if (submitBtn) submitBtn.disabled = true;

      const registrationPayload = {
        fullName,
        usn,
        email,
        password,
        college,
        department,
        semester: Number(semester),
        academicYear,
        programmingLanguages: langs,
        technicalSkills: techSkills,
        interests,
        learningGoals,
        about
      };

      try {
        if (selectedAvatarFile) {
          if (submitBtn) {
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Authorizing Photo...';
          }

          const authUploadRes = await S.requestRegisterAvatarUploadUrl({
            ...registrationPayload,
            fileName: selectedAvatarFile.name,
            fileSize: selectedAvatarFile.size,
            mimeType: selectedAvatarFile.type
          });

          const uploadInfo = authUploadRes && authUploadRes.upload;
          if (!uploadInfo || !uploadInfo.signedUrl || !uploadInfo.objectPath || !uploadInfo.avatarUploadToken) {
            throw new Error('Failed to obtain profile picture upload authorization from the server.');
          }

          if (avatarProgressWrap) avatarProgressWrap.classList.remove('hidden');
          if (submitBtn) {
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading Photo...';
          }

          await S.uploadFileWithProgress(uploadInfo.signedUrl, selectedAvatarFile, (pct) => {
            if (avatarProgressBar) avatarProgressBar.style.width = `${pct}%`;
            if (avatarProgressText) avatarProgressText.textContent = `Uploading photo... ${pct}%`;
          });

          if (avatarProgressText) avatarProgressText.textContent = 'Confirming registration...';
          if (submitBtn) {
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Completing Registration...';
          }

          registrationPayload.avatarObjectPath = uploadInfo.objectPath;
          registrationPayload.avatarUploadToken = uploadInfo.avatarUploadToken;
        }

        const regResult = await S.registerUser(registrationPayload);

        if (selectedAvatarFile && (!regResult || !regResult.user || !regResult.user.avatar)) {
          throw new Error('Registration finished without confirmed profile picture storage.');
        }

        UI.showToast(
          selectedAvatarFile
            ? 'Registration and profile picture saved! Redirecting to login...'
            : 'Registration successful! Redirecting to login...',
          'success'
        );

        setTimeout(() => {
          window.location.href = 'login.html';
        }, 850);

      } catch (err) {
        const msg = (err && err.message) || 'Registration failed.';
        if (avatarProgressWrap) avatarProgressWrap.classList.add('hidden');

        if (/email/i.test(msg)) {
          setErr('err-email', msg);
        } else if (/usn/i.test(msg)) {
          setErr('err-usn', msg);
        } else if (/photo|picture|image|avatar|storage|format|size/i.test(msg) && avatarErr) {
          avatarErr.textContent = msg;
        }

        UI.showToast(msg, 'error');

      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }
      }
    });
  }

  /* --------------------------------------------------------------------------
     Initialize Authentication Controller
  -------------------------------------------------------------------------- */

  document.addEventListener('DOMContentLoaded', () => {
    initPasswordToggles();
    initLoginPage();
    initSignupPage();
  });

})();
