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

  const PROGRAMMING_LANGUAGES = ['C', 'C++', 'Java', 'Python', 'JavaScript', 'MATLAB', 'SQL', 'TypeScript'];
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

    // Demo quick-fill
    const demoBtn = document.getElementById('fill-demo-student-btn');
    if (demoBtn) {
      demoBtn.addEventListener('click', () => {
        identifierEl.value = 'aarav@peerportal.edu';
        passwordEl.value = 'Student@123';
        errIdentifier.textContent = '';
        errPassword.textContent = '';
        errForm.textContent = '';
        UI.showToast('Demo student credentials filled. Click Login!', 'info');
      });
    }

    // Forgot Password modal
    const forgotBtn = document.getElementById('forgot-password-btn');
    const forgotForm = document.getElementById('forgot-password-form');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', () => UI.openModal('forgot-password-modal'));
    }
    if (forgotForm) {
      forgotForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const resetId = document.getElementById('reset-identifier').value.trim().toLowerCase();
        const newPw = document.getElementById('reset-new-password').value;
        const resetErr = document.getElementById('reset-error');
        resetErr.textContent = '';

        if (!resetId || newPw.length < 6) {
          resetErr.textContent = 'Enter a valid Email/USN and a password of at least 6 characters.';
          return;
        }

        const students = S.getAllStudents();
        const target = students.find(
          (st) => st.email.toLowerCase() === resetId || st.usn.toLowerCase() === resetId
        );
        if (!target) {
          resetErr.textContent = 'No student account found with that Email or USN.';
          return;
        }

        S.updateStudentProfile(target.id, { password: newPw });
        UI.closeModal('forgot-password-modal');
        UI.showToast('Demo password updated! You can now sign in.', 'success');
      });
    }

    // Login Submission
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      errIdentifier.textContent = '';
      errPassword.textContent = '';
      errForm.textContent = '';

      const identifier = identifierEl.value.trim();
      const password = passwordEl.value;
      let valid = true;

      if (!identifier) {
        errIdentifier.textContent = 'Please enter your registered Email or USN.';
        valid = false;
      }
      if (!password) {
        errPassword.textContent = 'Please enter your password.';
        valid = false;
      }
      if (!valid) return;

      const students = S.getAllStudents();
      const norm = identifier.toLowerCase();
      const user = students.find(
        (st) => st.email.toLowerCase() === norm || st.usn.toLowerCase() === norm
      );

      if (!user || user.password !== password) {
        errForm.textContent = 'Invalid Email/USN or password. Try the demo credentials below.';
        return;
      }

      S.setCurrentUserSession(user.id, rememberEl ? rememberEl.checked : true);
      UI.showToast(`Welcome back, ${user.fullName}!`, 'success');

      const params = new URLSearchParams(window.location.search);
      const redirect = params.get('redirect') || 'dashboard.html';
      setTimeout(() => {
        window.location.href = redirect;
      }, 500);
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
      btn.className = 'chip-option' + (preselected.includes(item) ? ' selected' : '');
      btn.textContent = item;
      btn.dataset.value = item;
      btn.addEventListener('click', () => btn.classList.toggle('selected'));
      container.appendChild(btn);
    });
  }

  function getSelectedChips(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return [];
    return Array.from(container.querySelectorAll('.chip-option.selected')).map(
      (el) => el.dataset.value
    );
  }

  function resizeImageToDataUrl(file, maxSize = 180) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function initSignupPage() {
    const form = document.getElementById('signup-form');
    if (!form) return;

    renderChipSelector('lang-chips', PROGRAMMING_LANGUAGES);
    renderChipSelector('tech-chips', TECHNICAL_SKILLS);
    renderChipSelector('interest-chips', INTEREST_AREAS);

    // Configurable USN Hint
    const usnConfig = S.getData(S.STORAGE_KEYS.USN_CONFIG, {
      pattern: '^[0-9][A-Za-z]{2}[0-9]{2}[A-Za-z]{2,3}[0-9]{3}$',
      example: '1RV22CS014',
      label: 'Standard USN format (e.g., 1RV22CS014)'
    });
    const usnHint = document.getElementById('usn-format-hint');
    if (usnHint) usnHint.textContent = usnConfig.label;

    // Custom Skill Adder
    const addSkillBtn = document.getElementById('add-custom-skill-btn');
    const customSkillInput = document.getElementById('custom-skill-input');
    if (addSkillBtn && customSkillInput) {
      addSkillBtn.addEventListener('click', () => {
        const val = customSkillInput.value.trim();
        if (!val) return;
        const container = document.getElementById('tech-chips');
        const exists = Array.from(container.querySelectorAll('.chip-option')).find(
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
          btn.addEventListener('click', () => btn.classList.toggle('selected'));
          container.appendChild(btn);
        }
        customSkillInput.value = '';
      });
    }

    // Optional Avatar Upload
    let avatarDataUrl = '';
    const avatarInput = document.getElementById('signup-avatar-input');
    const avatarPreview = document.getElementById('signup-avatar-preview');
    const nameInput = document.getElementById('signup-fullname');

    if (nameInput && avatarPreview) {
      nameInput.addEventListener('input', () => {
        if (!avatarDataUrl) {
          avatarPreview.textContent = S.getInitials(nameInput.value || 'PP');
        }
      });
    }

    if (avatarInput && avatarPreview) {
      avatarInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          avatarDataUrl = await resizeImageToDataUrl(file);
          avatarPreview.innerHTML = `<img src="${avatarDataUrl}" alt="Avatar Preview">`;
        } catch (err) {
          UI.showToast('Could not process selected image.', 'error');
        }
      });
    }

    // Registration Submit
    form.addEventListener('submit', (e) => {
      e.preventDefault();

      // Clear previous errors
      form.querySelectorAll('.error-text').forEach((el) => (el.textContent = ''));

      const fullName = document.getElementById('signup-fullname').value.trim();
      const usn = document.getElementById('signup-usn').value.trim().toUpperCase();
      const email = document.getElementById('signup-email').value.trim().toLowerCase();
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

      if (fullName.length < 3) setErr('err-fullname', 'Please enter your full name (min 3 characters).');

      const usnRegex = new RegExp(usnConfig.pattern);
      if (!usn || !usnRegex.test(usn)) {
        setErr('err-usn', `Invalid USN format. Example: ${usnConfig.example}`);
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

      if (!college) setErr('err-college', 'College name is required.');
      if (!department) setErr('err-department', 'Please select your department.');
      if (!semester) setErr('err-semester', 'Please select your semester.');
      if (!academicYear) setErr('err-year', 'Please select your academic year.');

      if (langs.length === 0) setErr('err-langs', 'Select at least one programming language.');
      if (techSkills.length === 0) setErr('err-skills', 'Select at least one technical skill.');
      if (interests.length === 0) setErr('err-interests', 'Select at least one area of interest.');
      if (!learningGoals) setErr('err-goals', 'Please share your learning goals.');
      if (!about) setErr('err-about', 'Please write a short introduction.');

      // Duplicate check
      const existingStudents = S.getAllStudents();
      if (existingStudents.some((s) => s.email.toLowerCase() === email)) {
        setErr('err-email', 'An account with this email already exists.');
      }
      if (existingStudents.some((s) => s.usn.toUpperCase() === usn)) {
        setErr('err-usn', 'An account with this USN is already registered.');
      }

      if (!isValid) {
        UI.showToast('Please fix the highlighted registration fields.', 'warning');
        return;
      }

      const newStudent = {
        id: 'stu_' + Date.now(),
        fullName,
        usn,
        email,
        password,
        college,
        department,
        semester,
        academicYear,
        programmingLanguages: langs,
        technicalSkills: techSkills,
        interests,
        learningGoals,
        about,
        avatar: avatarDataUrl,
        projects: [],
        joinedAt: new Date().toISOString().slice(0, 10)
      };

      S.updateData(S.STORAGE_KEYS.STUDENTS, (list) => [...(list || []), newStudent], []);
      S.logActivity(newStudent.id, 'Created Peer Portal student profile', 'fa-user-check');

      UI.showToast('Registration successful! Redirecting to login...', 'success');
      setTimeout(() => {
        window.location.href = 'login.html';
      }, 900);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initPasswordToggles();
    initLoginPage();
    initSignupPage();
  });
})();
