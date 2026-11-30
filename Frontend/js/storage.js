/**
 * ============================================================================
 * PEER PORTAL — STORAGE & DATA LAYER (storage.js)
 * ============================================================================
 * Uses browser localStorage for structured metadata demonstration and
 * IndexedDB (FileVault) for storing binary uploaded files (PDF/DOC/PPT).
 *
 * IMPORTANT SECURITY NOTICE:
 * Client-side localStorage authentication and session handling are strictly
 * for frontend academic project demonstration. They do NOT provide
 * production-level security.
 *
 * Future Node.js + Express.js + MySQL Integration Points are defined in
 * API_INTEGRATION_CONFIG below so each helper can be swapped with fetch().
 * ============================================================================
 */

(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    INITIALIZED: 'pp_initialized_v1',
    USN_MIGRATED_V2: 'pp_usn_migrated_v2',
    STUDENTS: 'pp_students',
    SESSION: 'pp_session',
    ADMIN_SESSION: 'pp_admin_session',
    RESOURCES: 'pp_resources',
    BOOKMARKS: 'pp_bookmarks', // Map of { [studentId]: [resourceId, ...] }
    CONNECTIONS: 'pp_connections', // Array of { id, fromId, toId, status, createdAt }
    NOTIFICATIONS: 'pp_notifications', // Map of { [studentId]: [{ id, text, type, read, createdAt, link }] }
    ACTIVITIES: 'pp_activities', // Map of { [studentId]: [{ id, text, icon, createdAt }] }
    CATEGORIES: 'pp_categories',
    REPORTS: 'pp_reports',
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
  const API_INTEGRATION_CONFIG = {
    baseUrl: '/api/v1',
    mysqlSchemaNotes: {
      studentsUsnColumn: 'usn VARCHAR(20) NOT NULL UNIQUE'
    },
    endpoints: {
      login: 'POST /api/v1/auth/login',
      register: 'POST /api/v1/auth/register',
      students: 'GET /api/v1/students',
      studentProfile: 'PUT /api/v1/students/:id',
      resources: 'GET /api/v1/resources',
      uploadResource: 'POST /api/v1/resources',
      bookmarks: 'POST /api/v1/bookmarks/toggle',
      connections: 'POST /api/v1/connections',
      adminReports: 'GET /api/v1/admin/reports'
    }
  };

  /* --------------------------------------------------------------------------
     Core Reusable localStorage Primitives
     -------------------------------------------------------------------------- */

  function saveData(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.error('[PeerPortal Storage] saveData failed:', key, err);
      return false;
    }
  }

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

  function updateData(key, updater, fallback = null) {
    const current = getData(key, fallback);
    const updated = updater(current);
    saveData(key, updated);
    return updated;
  }

  function deleteData(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (err) {
      console.error('[PeerPortal Storage] deleteData failed:', key, err);
      return false;
    }
  }

  /* --------------------------------------------------------------------------
     IndexedDB FileVault for Real Uploaded File Storage
     -------------------------------------------------------------------------- */
  const FileVault = {
    dbName: 'PeerPortalFileVault',
    storeName: 'files',
    version: 1,

    open() {
      return new Promise((resolve, reject) => {
        if (!('indexedDB' in global)) {
          reject(new Error('IndexedDB is not supported in this browser.'));
          return;
        }
        const request = indexedDB.open(this.dbName, this.version);
        request.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName, { keyPath: 'id' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    },

    async saveFileBlob(id, file) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        store.put({
          id,
          name: file.name,
          type: file.type,
          size: file.size,
          blob: file
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    },

    async getFileBlob(id) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    },

    async deleteFileBlob(id) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        store.delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }
  };

  /* --------------------------------------------------------------------------
     Seed Demonstration Data (14 Students, 12+ Resources, Categories, Reports)
     -------------------------------------------------------------------------- */
  const DEFAULT_CATEGORIES = [
    {
      id: 'cat_notes',
      name: 'Study Notes',
      icon: 'fa-book-open',
      description: 'Structured lecture notes, unit summaries, and revision sheets shared by toppers and peers.',
      active: true
    },
    {
      id: 'cat_tutorials',
      name: 'Tutorials',
      icon: 'fa-chalkboard-user',
      description: 'Step-by-step walkthroughs, coding guides, and concept deep-dives for practical mastery.',
      active: true
    },
    {
      id: 'cat_pyq',
      name: 'Previous Year Question Papers',
      icon: 'fa-file-circle-question',
      description: 'Semester exam papers, internal assessment archives, and solved question banks.',
      active: true
    },
    {
      id: 'cat_labs',
      name: 'Lab Manuals',
      icon: 'fa-flask',
      description: 'Verified laboratory experiments, circuit diagrams, code listings, and viva preparation.',
      active: true
    },
    {
      id: 'cat_assignments',
      name: 'Assignments',
      icon: 'fa-clipboard-check',
      description: 'Reference assignment formats, problem sets, and collaborative solution approaches.',
      active: true
    },
    {
      id: 'cat_reference',
      name: 'Reference Materials',
      icon: 'fa-layer-group',
      description: 'Curated cheat sheets, syllabus blueprints, project templates, and textbook guides.',
      active: true
    }
  ];

  const SEED_STUDENTS = [
    {
      id: 'stu_1',
      fullName: 'Aarav Sharma',
      usn: '01FE25BCS402',
      email: 'aarav@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'CSE',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['C++', 'Python', 'JavaScript'],
      technicalSkills: ['Data Structures and Algorithms', 'MySQL', 'HTML', 'CSS', 'Node.js'],
      interests: ['Competitive Programming', 'Web Development', 'System Design'],
      learningGoals: 'Build scalable full-stack web apps and solve 400+ DSA problems before placements.',
      about: 'Third-year CSE student passionate about backend systems, algorithms, and mentoring juniors in C++ and web technologies.',
      avatar: '',
      projects: [
        {
          title: 'Campus Event Hub',
          description: 'Role-based college event registration tracker built with Node.js and MySQL.',
          tech: 'JavaScript, Node.js, MySQL'
        },
        {
          title: 'Graph Algorithm Visualizer',
          description: 'Interactive BFS, DFS, and Dijkstra pathfinding visual tool for DSA revision.',
          tech: 'HTML, CSS, JavaScript'
        }
      ],
      joinedAt: '2026-08-12'
    },
    {
      id: 'stu_2',
      fullName: 'Ananya Nair',
      usn: '01FE25BCS401',
      email: 'ananya.nair@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'CSE',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['C++', 'Python', 'JavaScript'],
      technicalSkills: ['Data Structures and Algorithms', 'React', 'MySQL', 'CSS'],
      interests: ['Web Development', 'Competitive Programming', 'UI/UX Design'],
      learningGoals: 'Master full-stack React + Node architecture and participate in national hackathons.',
      about: 'Frontend enthusiast who loves crafting clean developer tools and practicing weekly coding contests.',
      avatar: '',
      projects: [
        {
          title: 'CodePair Study Room',
          description: 'Collaborative problem-solving checklist for peer mock interviews.',
          tech: 'HTML, CSS, JavaScript'
        }
      ],
      joinedAt: '2026-08-15'
    },
    {
      id: 'stu_3',
      fullName: 'Rohan Kulkarni',
      usn: '01FE24BIS105',
      email: 'rohan.k@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'ISE',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['Python', 'Java', 'C++'],
      technicalSkills: ['Machine Learning', 'Data Structures and Algorithms', 'MySQL', 'MongoDB'],
      interests: ['Artificial Intelligence', 'Competitive Programming', 'Data Science'],
      learningGoals: 'Publish an undergraduate research paper in NLP and strengthen system design skills.',
      about: 'Information Science student exploring applied machine learning and efficient database indexing.',
      avatar: '',
      projects: [
        {
          title: 'Lecture Summarizer CLI',
          description: 'Extractive notes condensation tool for PDF handouts.',
          tech: 'Python, NLP'
        }
      ],
      joinedAt: '2026-08-19'
    },
    {
      id: 'stu_4',
      fullName: 'Meera Krishnan',
      usn: '01FE25BEC210',
      email: 'meera.k@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'ECE',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['C', 'C++', 'Python'],
      technicalSkills: ['Embedded Systems', 'Verilog', 'IoT', 'Linux'],
      interests: ['Robotics', 'Embedded Firmware', 'Signal Processing'],
      learningGoals: 'Design an autonomous line-following rover using STM32 microcontrollers and RTOS.',
      about: 'Electronics and Communication student bridging hardware prototyping with clean C/C++ firmware.',
      avatar: '',
      projects: [
        {
          title: 'Smart Lab Energy Monitor',
          description: 'ESP32 sensor node logging lab bench power consumption.',
          tech: 'C, IoT, MQTT'
        }
      ],
      joinedAt: '2026-08-22'
    },
    {
      id: 'stu_5',
      fullName: 'Vikramaditya Rao',
      usn: '01FE23BCS088',
      email: 'vikram.rao@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'CSE',
      semester: '7',
      academicYear: '4th Year',
      programmingLanguages: ['Java', 'Python', 'JavaScript'],
      technicalSkills: ['Node.js', 'MySQL', 'Docker', 'Data Structures and Algorithms', 'System Design'],
      interests: ['System Design', 'Cloud Computing', 'Web Development'],
      learningGoals: 'Mentor junior batches in DBMS and prepare for distributed systems interviews.',
      about: 'Final-year CSE student sharing placement prep notes, OS summaries, and backend tutorials.',
      avatar: '',
      projects: [
        {
          title: 'Distributed Task Queue',
          description: 'Lightweight worker queue implementation with retry backoff.',
          tech: 'Node.js, Redis, MySQL'
        }
      ],
      joinedAt: '2026-08-05'
    },
    {
      id: 'stu_6',
      fullName: 'Sneha Deshmukh',
      usn: '01FE25BAI012',
      email: 'sneha.d@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'AIML',
      semester: '3',
      academicYear: '2nd Year',
      programmingLanguages: ['Python', 'C'],
      technicalSkills: ['Machine Learning', 'HTML', 'CSS', 'Data Structures and Algorithms'],
      interests: ['Artificial Intelligence', 'Data Science', 'Web Development'],
      learningGoals: 'Understand linear algebra foundations for ML and build interactive data dashboards.',
      about: 'Second-year AI & ML student eager to collaborate on beginner-friendly Kaggle datasets and web visualizations.',
      avatar: '',
      projects: [
        {
          title: 'Student Grade Predictor',
          description: 'Regression model exploring study habits and attendance impact.',
          tech: 'Python, Scikit-Learn'
        }
      ],
      joinedAt: '2026-09-01'
    },
    {
      id: 'stu_7',
      fullName: 'Karthik Reddy',
      usn: '01FE24BIS029',
      email: 'karthik.r@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'ISE',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['JavaScript', 'Python', 'Java'],
      technicalSkills: ['HTML', 'CSS', 'React', 'Node.js', 'MongoDB'],
      interests: ['Web Development', 'Open Source', 'Product Design'],
      learningGoals: 'Contribute to two major open-source developer tools and build accessible web apps.',
      about: 'Full-stack builder focused on clean UI architecture, REST APIs, and student productivity tools.',
      avatar: '',
      projects: [
        {
          title: 'OpenSyllabus Tracker',
          description: 'Interactive semester syllabus progress tracker for VTU subjects.',
          tech: 'HTML, CSS, JavaScript'
        }
      ],
      joinedAt: '2026-09-04'
    },
    {
      id: 'stu_8',
      fullName: 'Divya Menon',
      usn: '01FE25BEC044',
      email: 'divya.m@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'ECE',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['Python', 'C', 'MATLAB'],
      technicalSkills: ['MATLAB', 'Signal Processing', 'Machine Learning', 'CSS'],
      interests: ['Signal Processing', 'Artificial Intelligence', 'Embedded Firmware'],
      learningGoals: 'Apply deep learning to biomedical ECG signal classification.',
      about: 'ECE undergraduate interested in DSP algorithms, MATLAB simulations, and Python scientific computing.',
      avatar: '',
      projects: [
        {
          title: 'Noise Filter Bench',
          description: 'FIR/IIR digital filter comparison notebook.',
          tech: 'MATLAB, Python'
        }
      ],
      joinedAt: '2026-09-07'
    },
    {
      id: 'stu_9',
      fullName: 'Siddharth Verma',
      usn: '01FE25BCS067',
      email: 'siddharth.v@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'CSE',
      semester: '3',
      academicYear: '2nd Year',
      programmingLanguages: ['C', 'C++', 'Java'],
      technicalSkills: ['Data Structures and Algorithms', 'Git', 'Linux'],
      interests: ['Competitive Programming', 'Cybersecurity', 'Open Source'],
      learningGoals: 'Reach specialist rating in competitive programming and learn Linux kernel internals.',
      about: 'Second-year programmer who loves C++, bitwise tricks, and helping peers debug pointer issues.',
      avatar: '',
      projects: [
        {
          title: 'Mini Shell in C',
          description: 'POSIX process launcher supporting pipes and redirection.',
          tech: 'C, Linux'
        }
      ],
      joinedAt: '2026-09-10'
    },
    {
      id: 'stu_10',
      fullName: 'Priya Iyer',
      usn: '01FE23BME019',
      email: 'priya.iyer@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'ME',
      semester: '7',
      academicYear: '4th Year',
      programmingLanguages: ['Python', 'MATLAB'],
      technicalSkills: ['CAD', 'SolidWorks', 'Python', 'Finite Element Analysis'],
      interests: ['Robotics', 'CAD Automation', 'Renewable Energy'],
      learningGoals: 'Automate parametric CAD assemblies using Python scripting and simulation workflows.',
      about: 'Mechanical engineering senior sharing thermodynamics notes, SolidWorks tutorials, and robotics mechanics.',
      avatar: '',
      projects: [
        {
          title: 'Solar Tracker Linkage',
          description: 'Dual-axis kinematic mechanism modeled in SolidWorks.',
          tech: 'SolidWorks, MATLAB'
        }
      ],
      joinedAt: '2026-09-12'
    },
    {
      id: 'stu_11',
      fullName: 'Arjun Malhotra',
      usn: '01FE24BAI035',
      email: 'arjun.m@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'AIML',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['Python', 'C++', 'JavaScript'],
      technicalSkills: ['Machine Learning', 'MySQL', 'Data Structures and Algorithms', 'React'],
      interests: ['Artificial Intelligence', 'Web Development', 'Data Science'],
      learningGoals: 'Deploy computer vision models inside fast web applications.',
      about: 'AIML student combining PyTorch experiments with modern browser interfaces.',
      avatar: '',
      projects: [
        {
          title: 'Handwritten Formula OCR',
          description: 'CNN classifier converting whiteboard math snapshots to LaTeX.',
          tech: 'Python, PyTorch'
        }
      ],
      joinedAt: '2026-09-15'
    },
    {
      id: 'stu_12',
      fullName: 'Neha Choudhary',
      usn: '01FE25BIS052',
      email: 'neha.c@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'ISE',
      semester: '3',
      academicYear: '2nd Year',
      programmingLanguages: ['Java', 'JavaScript', 'Python'],
      technicalSkills: ['HTML', 'CSS', 'JavaScript', 'MySQL'],
      interests: ['Web Development', 'UI/UX Design', 'Cloud Computing'],
      learningGoals: 'Design clean database schemas and responsive web interfaces for college clubs.',
      about: 'ISE sophomore passionate about semantic HTML, CSS Grid layouts, and relational database design.',
      avatar: '',
      projects: [
        {
          title: 'Library Seat Finder',
          description: 'Static interactive floor map for campus reading rooms.',
          tech: 'HTML, CSS, JavaScript'
        }
      ],
      joinedAt: '2026-09-18'
    },
    {
      id: 'stu_13',
      fullName: 'Aditya Joshi',
      usn: '01FE23BEC007',
      email: 'aditya.j@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'ECE',
      semester: '7',
      academicYear: '4th Year',
      programmingLanguages: ['C', 'C++', 'Python'],
      technicalSkills: ['Verilog', 'VLSI', 'Embedded Systems', 'C++'],
      interests: ['VLSI Design', 'Embedded Firmware', 'Computer Architecture'],
      learningGoals: 'Build a pipelined RISC-V processor core in Verilog and verify with testbenches.',
      about: 'ECE final-year student documenting digital design notes, CMOS labs, and ASIC interview prep.',
      avatar: '',
      projects: [
        {
          title: 'RISC-V 5-Stage Core',
          description: 'Synthesizable HDL core with hazard detection unit.',
          tech: 'Verilog, C++'
        }
      ],
      joinedAt: '2026-09-20'
    },
    {
      id: 'stu_14',
      fullName: 'Tanvi Kapoor',
      usn: '01FE24BCS091',
      email: 'tanvi.k@peerportal.edu',
      password: 'Student@123',
      college: 'RV Institute of Technology',
      department: 'CSE',
      semester: '5',
      academicYear: '3rd Year',
      programmingLanguages: ['Python', 'JavaScript', 'C++'],
      technicalSkills: ['HTML', 'CSS', 'JavaScript', 'Node.js', 'MySQL', 'MongoDB'],
      interests: ['Web Development', 'System Design', 'Cybersecurity'],
      learningGoals: 'Learn secure authentication flows and build production-ready REST APIs.',
      about: 'CSE student focusing on full-stack JavaScript, SQL optimization, and web application security.',
      avatar: '',
      projects: [
        {
          title: 'QuizVault API',
          description: 'Timed mock-test engine with analytics export.',
          tech: 'Node.js, MySQL'
        }
      ],
      joinedAt: '2026-09-24'
    }
  ];

  const SEED_RESOURCES = [
    {
      id: 'res_1',
      title: 'Data Structures & Algorithms Complete Unit 1-5 Notes',
      description: 'Comprehensive semester notes covering linked lists, trees, AVL rotations, graphs, Dijkstra, and dynamic programming with dry-run diagrams.',
      department: 'CSE',
      semester: '3',
      subject: 'Data Structures',
      category: 'Study Notes',
      fileType: 'PDF',
      fileName: 'DSA_Complete_Notes_Sem3.pdf',
      fileSize: 2457600,
      uploadedById: 'stu_1',
      uploadedByName: 'Aarav Sharma',
      uploadDate: '2026-11-24',
      downloads: 184,
      visibility: 'Public',
      status: 'Published',
      keywords: ['dsa', 'trees', 'graphs', 'linked list', 'algorithms'],
      hasStoredBlob: false,
      previewSummary: 'Unit 1: Asymptotic Complexity & Arrays\nUnit 2: Stacks, Queues & Linked Lists\nUnit 3: Binary Trees, BST & AVL Rotations\nUnit 4: Graph Traversals (BFS/DFS), Shortest Paths\nUnit 5: Hashing & Dynamic Programming Patterns.'
    },
    {
      id: 'res_2',
      title: 'DBMS SQL Normalization & Transaction Control Guide',
      description: 'Step-by-step tutorial with ER-to-relational mapping rules, 1NF to BCNF decomposition examples, and ACID concurrency schedules.',
      department: 'CSE',
      semester: '5',
      subject: 'Database Management Systems',
      category: 'Tutorials',
      fileType: 'PDF',
      fileName: 'DBMS_Normalization_Tutorial.pdf',
      fileSize: 1820400,
      uploadedById: 'stu_5',
      uploadedByName: 'Vikramaditya Rao',
      uploadDate: '2026-11-21',
      downloads: 149,
      visibility: 'Public',
      status: 'Published',
      keywords: ['dbms', 'mysql', 'sql', 'bcnf', 'normalization', 'acid'],
      hasStoredBlob: false,
      previewSummary: 'Covers Functional Dependencies, Armstrong Axioms, Lossless Join Decomposition, 3NF vs BCNF tradeoffs, Two-Phase Locking, and MySQL query optimization tips.'
    },
    {
      id: 'res_3',
      title: 'Operating Systems Lab Manual (C & POSIX System Calls)',
      description: 'Complete lab programs for process scheduling (FCFS, SJF, Round Robin), producer-consumer semaphores, banker algorithm, and paging.',
      department: 'CSE',
      semester: '4',
      subject: 'Operating Systems',
      category: 'Lab Manuals',
      fileType: 'DOCX',
      fileName: 'OS_Lab_Manual_Sem4.docx',
      fileSize: 1340000,
      uploadedById: 'stu_9',
      uploadedByName: 'Siddharth Verma',
      uploadDate: '2026-11-18',
      downloads: 132,
      visibility: 'Public',
      status: 'Published',
      keywords: ['os', 'c', 'linux', 'scheduling', 'semaphores', 'deadlock'],
      hasStoredBlob: false,
      previewSummary: '10 Verified Lab Experiments:\n1. fork(), exec(), wait() process lifecycle\n2. CPU Scheduling Simulators\n3. POSIX Threads & Mutex Synchronization\n4. Banker Deadlock Avoidance\n5. Page Replacement (FIFO, LRU, Optimal).'
    },
    {
      id: 'res_4',
      title: 'Computer Networks 2023-2025 Solved Question Papers',
      description: 'Compiled end-semester question papers with marking scheme answers for TCP/IP congestion control, subnetting, and routing protocols.',
      department: 'ISE',
      semester: '5',
      subject: 'Computer Networks',
      category: 'Previous Year Question Papers',
      fileType: 'PDF',
      fileName: 'CN_PYQ_2023_2025_Solved.pdf',
      fileSize: 3120000,
      uploadedById: 'stu_3',
      uploadedByName: 'Rohan Kulkarni',
      uploadDate: '2026-11-26',
      downloads: 215,
      visibility: 'Public',
      status: 'Published',
      keywords: ['networks', 'pyq', 'tcp', 'subnetting', 'osi', 'exam'],
      hasStoredBlob: false,
      previewSummary: 'Includes 4 full solved university papers with CIDR subnetting numericals, Distance Vector vs Link State routing comparisons, and TCP slow-start graphs.'
    },
    {
      id: 'res_5',
      title: 'Web Technologies Assignment 2: RESTful API & DOM Patterns',
      description: 'Reference assignment submission template demonstrating semantic HTML5 forms, CSS Grid responsive cards, and Fetch API error handling.',
      department: 'ISE',
      semester: '5',
      subject: 'Web Technologies',
      category: 'Assignments',
      fileType: 'DOCX',
      fileName: 'WebTech_Assignment2_Template.docx',
      fileSize: 890500,
      uploadedById: 'stu_7',
      uploadedByName: 'Karthik Reddy',
      uploadDate: '2026-11-15',
      downloads: 94,
      visibility: 'Public',
      status: 'Published',
      keywords: ['html', 'css', 'javascript', 'dom', 'rest'],
      hasStoredBlob: false,
      previewSummary: 'Structured rubric checklist, semantic layout wireframe, client-side validation examples, and API response contract documentation.'
    },
    {
      id: 'res_6',
      title: 'Machine Learning Math & Scikit-Learn Cheat Sheet',
      description: 'Quick-reference sheet for gradient descent, bias-variance tradeoff, confusion matrix metrics, PCA, and SVM kernels.',
      department: 'AIML',
      semester: '5',
      subject: 'Machine Learning',
      category: 'Reference Materials',
      fileType: 'PDF',
      fileName: 'ML_Reference_Cheatsheet.pdf',
      fileSize: 1120000,
      uploadedById: 'stu_11',
      uploadedByName: 'Arjun Malhotra',
      uploadDate: '2026-11-27',
      downloads: 176,
      visibility: 'Public',
      status: 'Published',
      keywords: ['ml', 'python', 'ai', 'gradient descent', 'svm', 'cheatsheet'],
      hasStoredBlob: false,
      previewSummary: 'Concise visual reference covering Precision/Recall/F1, ROC-AUC, Regularization (L1 vs L2), K-Means convergence, and Decision Tree Gini impurity.'
    },
    {
      id: 'res_7',
      title: 'Digital Signal Processing & Z-Transform Lecture Slides',
      description: 'Clean slide deck explaining DFT, FFT butterfly diagrams, FIR windowing methods, and bilinear transformation.',
      department: 'ECE',
      semester: '5',
      subject: 'Digital Signal Processing',
      category: 'Study Notes',
      fileType: 'PPTX',
      fileName: 'DSP_FFT_FilterDesign_Slides.pptx',
      fileSize: 2890000,
      uploadedById: 'stu_8',
      uploadedByName: 'Divya Menon',
      uploadDate: '2026-11-10',
      downloads: 88,
      visibility: 'Public',
      status: 'Published',
      keywords: ['dsp', 'fft', 'ece', 'matlab', 'filters'],
      hasStoredBlob: false,
      previewSummary: '48 illustrated slides covering Radix-2 DIT-FFT butterfly stages, Hamming vs Hanning windows, and MATLAB verification snippets.'
    },
    {
      id: 'res_8',
      title: 'Embedded C & STM32 Interrupts Practical Tutorial',
      description: 'Hands-on guide to configuring GPIO registers, NVIC priority levels, PWM timers, and UART serial debugging without bloat.',
      department: 'ECE',
      semester: '5',
      subject: 'Embedded Systems',
      category: 'Tutorials',
      fileType: 'PDF',
      fileName: 'STM32_Interrupts_Tutorial.pdf',
      fileSize: 1640000,
      uploadedById: 'stu_4',
      uploadedByName: 'Meera Krishnan',
      uploadDate: '2026-11-12',
      downloads: 77,
      visibility: 'Public',
      status: 'Published',
      keywords: ['embedded', 'c', 'stm32', 'uart', 'iot'],
      hasStoredBlob: false,
      previewSummary: 'Explains memory-mapped registers, volatile keyword usage in ISRs, hardware debouncing, and oscilloscope timing verification.'
    },
    {
      id: 'res_9',
      title: 'Engineering Thermodynamics Formula & Property Reference',
      description: 'All first/second law equations, Carnot/Rankine cycle efficiency derivations, and steam table reading tips.',
      department: 'ME',
      semester: '4',
      subject: 'Thermodynamics',
      category: 'Reference Materials',
      fileType: 'PDF',
      fileName: 'Thermodynamics_Formula_Handbook.pdf',
      fileSize: 1410000,
      uploadedById: 'stu_10',
      uploadedByName: 'Priya Iyer',
      uploadDate: '2026-10-29',
      downloads: 63,
      visibility: 'Public',
      status: 'Published',
      keywords: ['mechanical', 'thermodynamics', 'rankine', 'formulas'],
      hasStoredBlob: false,
      previewSummary: 'Organised exam formula booklet for Steady Flow Energy Equation, Entropy generation, Otto/Diesel cycles, and Psychrometry.'
    },
    {
      id: 'res_10',
      title: 'Java Object-Oriented Programming Lab Experiments',
      description: 'Complete Java lab solutions covering inheritance, interfaces, custom exceptions, multithreading, and JDBC connectivity.',
      department: 'CSE',
      semester: '3',
      subject: 'Object-Oriented Programming',
      category: 'Lab Manuals',
      fileType: 'PDF',
      fileName: 'Java_OOP_Lab_Manual.pdf',
      fileSize: 1950000,
      uploadedById: 'stu_2',
      uploadedByName: 'Ananya Nair',
      uploadDate: '2026-11-19',
      downloads: 121,
      visibility: 'Public',
      status: 'Published',
      keywords: ['java', 'oop', 'lab', 'multithreading', 'jdbc'],
      hasStoredBlob: false,
      previewSummary: 'Includes clean UML class diagrams, exception hierarchy chart, thread synchronization code, and viva questions.'
    },
    {
      id: 'res_11',
      title: 'VLSI Design & CMOS Inverter Past Exam Bank',
      description: 'Previous 5 semester question papers with stick diagrams, Elmore delay calculations, and static timing analysis.',
      department: 'ECE',
      semester: '7',
      subject: 'VLSI Design',
      category: 'Previous Year Question Papers',
      fileType: 'PDF',
      fileName: 'VLSI_CMOS_PYQ_Collection.pdf',
      fileSize: 2210000,
      uploadedById: 'stu_13',
      uploadedByName: 'Aditya Joshi',
      uploadDate: '2026-11-04',
      downloads: 72,
      visibility: 'Public',
      status: 'Published',
      keywords: ['vlsi', 'cmos', 'verilog', 'pyq', 'ece'],
      hasStoredBlob: false,
      previewSummary: 'Worked solutions for CMOS noise margins, Euler path stick diagrams, dynamic logic charge sharing, and setup/hold slack.'
    },
    {
      id: 'res_12',
      title: 'Design & Analysis of Algorithms Assignment Set (Greedy & DP)',
      description: 'Solved problem set covering Fractional Knapsack, Huffman Coding, Matrix Chain Multiplication, and TSP branch-and-bound.',
      department: 'CSE',
      semester: '4',
      subject: 'Algorithms',
      category: 'Assignments',
      fileType: 'PDF',
      fileName: 'DAA_Greedy_DP_Solutions.pdf',
      fileSize: 1580000,
      uploadedById: 'stu_1',
      uploadedByName: 'Aarav Sharma',
      uploadDate: '2026-11-28',
      downloads: 108,
      visibility: 'Public',
      status: 'Published',
      keywords: ['algorithms', 'dp', 'greedy', 'daa', 'knapsack'],
      hasStoredBlob: false,
      previewSummary: 'Step-by-step DP table construction, recurrence derivations, and C++ time/space complexity breakdown.'
    }
  ];

  const SEED_CONNECTIONS = [
    { id: 'conn_1', fromId: 'stu_1', toId: 'stu_5', status: 'accepted', createdAt: '2026-11-18' },
    { id: 'conn_2', fromId: 'stu_2', toId: 'stu_1', status: 'pending', createdAt: '2026-11-27' },
    { id: 'conn_3', fromId: 'stu_3', toId: 'stu_1', status: 'pending', createdAt: '2026-11-28' },
    { id: 'conn_4', fromId: 'stu_1', toId: 'stu_7', status: 'pending', createdAt: '2026-11-25' }
  ];

  const SEED_BOOKMARKS = {
    stu_1: ['res_2', 'res_4', 'res_6']
  };

  const SEED_NOTIFICATIONS = {
    stu_1: [
      {
        id: 'notif_1',
        text: 'Ananya Nair sent you a peer connection request.',
        type: 'connection',
        read: false,
        createdAt: '2026-11-28T10:15:00Z',
        link: 'peer-connect.html'
      },
      {
        id: 'notif_2',
        text: 'Rohan Kulkarni sent you a peer connection request.',
        type: 'connection',
        read: false,
        createdAt: '2026-11-28T14:20:00Z',
        link: 'peer-connect.html'
      },
      {
        id: 'notif_3',
        text: 'Your upload "Data Structures & Algorithms Complete Unit 1-5 Notes" reached 180+ downloads.',
        type: 'resource',
        read: true,
        createdAt: '2026-11-26T09:00:00Z',
        link: 'my-uploads.html'
      }
    ]
  };

  const SEED_ACTIVITIES = {
    stu_1: [
      {
        id: 'act_1',
        text: 'Uploaded "Design & Analysis of Algorithms Assignment Set (Greedy & DP)"',
        icon: 'fa-cloud-arrow-up',
        createdAt: '2026-11-28'
      },
      {
        id: 'act_2',
        text: 'Bookmarked "Machine Learning Math & Scikit-Learn Cheat Sheet"',
        icon: 'fa-bookmark',
        createdAt: '2026-11-27'
      },
      {
        id: 'act_3',
        text: 'Received connection request from Rohan Kulkarni (ISE, Sem 5)',
        icon: 'fa-user-plus',
        createdAt: '2026-11-27'
      },
      {
        id: 'act_4',
        text: 'Connected with Vikramaditya Rao (CSE, Sem 7)',
        icon: 'fa-handshake',
        createdAt: '2026-11-18'
      }
    ]
  };

  const SEED_REPORTS = [
    {
      id: 'rep_1',
      resourceId: 'res_5',
      resourceTitle: 'Web Technologies Assignment 2: RESTful API & DOM Patterns',
      reportedBy: 'Siddharth Verma (01FE25BCS067)',
      reason: 'Missing screenshots in section 3 of reference template.',
      status: 'Pending',
      reportedAt: '2026-11-27'
    },
    {
      id: 'rep_2',
      resourceId: 'res_9',
      resourceTitle: 'Engineering Thermodynamics Formula & Property Reference',
      reportedBy: 'Meera Krishnan (01FE25BEC210)',
      reason: 'Verify unit consistency on page 4 (kJ vs J).',
      status: 'Pending',
      reportedAt: '2026-11-25'
    }
  ];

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

  const LEGACY_SEED_USN_MAP = {
    stu_1: '01FE25BCS402',
    stu_2: '01FE25BCS401',
    stu_3: '01FE24BIS105',
    stu_4: '01FE25BEC210',
    stu_5: '01FE23BCS088',
    stu_6: '01FE25BAI012',
    stu_7: '01FE24BIS029',
    stu_8: '01FE25BEC044',
    stu_9: '01FE25BCS067',
    stu_10: '01FE23BME019',
    stu_11: '01FE24BAI035',
    stu_12: '01FE25BIS052',
    stu_13: '01FE23BEC007',
    stu_14: '01FE24BCS091'
  };

  function migrateLegacyUsns() {
    if (getData(STORAGE_KEYS.USN_MIGRATED_V2, false)) {
      return;
    }

    saveData(STORAGE_KEYS.USN_CONFIG, DEFAULT_USN_CONFIG);

    updateData(
      STORAGE_KEYS.STUDENTS,
      (students) =>
        (students || []).map((st) => {
          const mappedUsn = LEGACY_SEED_USN_MAP[st.id];
          const isOldSeed = mappedUsn && /^1RV/i.test(String(st.usn || ''));
          return {
            ...st,
            usn: isOldSeed ? mappedUsn : formatUSN(st.usn)
          };
        }),
      []
    );

    updateData(
      STORAGE_KEYS.REPORTS,
      (reports) =>
        (reports || []).map((rep) => ({
          ...rep,
          reportedBy: String(rep.reportedBy || '')
            .replace('1RV23CS067', '01FE25BCS067')
            .replace('1RV22EC018', '01FE25BEC210')
        })),
      []
    );

    saveData(STORAGE_KEYS.USN_MIGRATED_V2, true);
  }

  function initializeStore() {
    if (!getData(STORAGE_KEYS.INITIALIZED, false)) {
      saveData(STORAGE_KEYS.STUDENTS, SEED_STUDENTS);
      saveData(STORAGE_KEYS.RESOURCES, SEED_RESOURCES);
      saveData(STORAGE_KEYS.BOOKMARKS, SEED_BOOKMARKS);
      saveData(STORAGE_KEYS.CONNECTIONS, SEED_CONNECTIONS);
      saveData(STORAGE_KEYS.NOTIFICATIONS, SEED_NOTIFICATIONS);
      saveData(STORAGE_KEYS.ACTIVITIES, SEED_ACTIVITIES);
      saveData(STORAGE_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
      saveData(STORAGE_KEYS.REPORTS, SEED_REPORTS);
      saveData(STORAGE_KEYS.USN_CONFIG, DEFAULT_USN_CONFIG);
      saveData(STORAGE_KEYS.INITIALIZED, true);
      saveData(STORAGE_KEYS.USN_MIGRATED_V2, true);
      return;
    }
    migrateLegacyUsns();
  }

  /* --------------------------------------------------------------------------
     Session & User Helpers
     -------------------------------------------------------------------------- */

  function getCurrentUser() {
    const session = getData(STORAGE_KEYS.SESSION, null);
    if (!session || !session.userId) return null;
    const students = getData(STORAGE_KEYS.STUDENTS, []);
    return students.find((s) => s.id === session.userId) || null;
  }

  function setCurrentUserSession(userId, remember = true) {
    saveData(STORAGE_KEYS.SESSION, {
      userId,
      remember: Boolean(remember),
      loggedInAt: new Date().toISOString()
    });
  }

  function clearUserSession() {
    deleteData(STORAGE_KEYS.SESSION);
  }

  function getAdminSession() {
    return getData(STORAGE_KEYS.ADMIN_SESSION, null);
  }

  function setAdminSession(adminEmail) {
    saveData(STORAGE_KEYS.ADMIN_SESSION, {
      email: adminEmail,
      role: 'admin',
      loggedInAt: new Date().toISOString()
    });
  }

  function clearAdminSession() {
    deleteData(STORAGE_KEYS.ADMIN_SESSION);
  }

  /* --------------------------------------------------------------------------
     Student, Resource, Bookmark & Connection Domain Helpers
     -------------------------------------------------------------------------- */

  function getAllStudents() {
    return getData(STORAGE_KEYS.STUDENTS, []);
  }

  function getStudentById(id) {
    return getAllStudents().find((s) => s.id === id) || null;
  }

  function updateStudentProfile(studentId, patch) {
    let updatedStudent = null;
    updateData(STORAGE_KEYS.STUDENTS, (students) =>
      students.map((s) => {
        if (s.id === studentId) {
          updatedStudent = { ...s, ...patch };
          return updatedStudent;
        }
        return s;
      }),
      []
    );
    return updatedStudent;
  }

  function getAllResources() {
    return getData(STORAGE_KEYS.RESOURCES, []);
  }

  function getActiveCategories() {
    const cats = getData(STORAGE_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
    return cats.filter((c) => c.active !== false);
  }

  function getUserBookmarks(userId) {
    if (!userId) return [];
    const map = getData(STORAGE_KEYS.BOOKMARKS, {});
    return Array.isArray(map[userId]) ? map[userId] : [];
  }

  function isBookmarked(resourceId, userId = null) {
    const uid = userId || (getCurrentUser() && getCurrentUser().id);
    if (!uid) return false;
    return getUserBookmarks(uid).includes(resourceId);
  }

  function toggleBookmark(resourceId, userId = null) {
    const user = userId ? getStudentById(userId) : getCurrentUser();
    if (!user) return { ok: false, reason: 'auth_required' };

    let added = false;
    updateData(
      STORAGE_KEYS.BOOKMARKS,
      (map) => {
        const next = { ...(map || {}) };
        const list = Array.isArray(next[user.id]) ? [...next[user.id]] : [];
        const idx = list.indexOf(resourceId);
        if (idx >= 0) {
          list.splice(idx, 1);
          added = false;
        } else {
          list.unshift(resourceId);
          added = true;
        }
        next[user.id] = list;
        return next;
      },
      {}
    );

    if (added) {
      const res = getAllResources().find((r) => r.id === resourceId);
      if (res) {
        logActivity(user.id, `Bookmarked "${res.title}"`, 'fa-bookmark');
      }
    }

    return { ok: true, added };
  }

  function getConnections() {
    return getData(STORAGE_KEYS.CONNECTIONS, []);
  }

  function getConnectionStatus(currentUserId, targetUserId) {
    if (!currentUserId || !targetUserId || currentUserId === targetUserId) {
      return { status: 'none', record: null };
    }
    const conns = getConnections();
    const record = conns.find(
      (c) =>
        (c.fromId === currentUserId && c.toId === targetUserId) ||
        (c.fromId === targetUserId && c.toId === currentUserId)
    );
    if (!record) return { status: 'none', record: null };
    if (record.status === 'accepted') return { status: 'connected', record };
    if (record.status === 'pending') {
      return {
        status: record.fromId === currentUserId ? 'pending_sent' : 'pending_received',
        record
      };
    }
    return { status: 'none', record: null };
  }

  function getAcceptedConnections(userId) {
    const conns = getConnections().filter(
      (c) => c.status === 'accepted' && (c.fromId === userId || c.toId === userId)
    );
    return conns
      .map((c) => getStudentById(c.fromId === userId ? c.toId : c.fromId))
      .filter(Boolean);
  }

  function getIncomingRequests(userId) {
    return getConnections()
      .filter((c) => c.status === 'pending' && c.toId === userId)
      .map((c) => ({ ...c, sender: getStudentById(c.fromId) }))
      .filter((c) => c.sender);
  }

  function sendConnectionRequest(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return { ok: false };
    const existing = getConnectionStatus(fromId, toId);
    if (existing.status !== 'none') return { ok: false, reason: 'exists' };

    const sender = getStudentById(fromId);
    const receiver = getStudentById(toId);
    const newConn = {
      id: 'conn_' + Date.now(),
      fromId,
      toId,
      status: 'pending',
      createdAt: new Date().toISOString().slice(0, 10)
    };

    updateData(STORAGE_KEYS.CONNECTIONS, (list) => [newConn, ...(list || [])], []);

    if (sender && receiver) {
      addNotification(
        toId,
        `${sender.fullName} sent you a peer connection request.`,
        'connection',
        'peer-connect.html'
      );
      logActivity(fromId, `Sent connection request to ${receiver.fullName}`, 'fa-user-plus');
    }
    return { ok: true, connection: newConn };
  }

  function cancelConnectionRequest(fromId, toId) {
    updateData(
      STORAGE_KEYS.CONNECTIONS,
      (list) =>
        (list || []).filter(
          (c) => !(c.status === 'pending' && c.fromId === fromId && c.toId === toId)
        ),
      []
    );
    return { ok: true };
  }

  function respondToConnectionRequest(connId, accept) {
    let targetConn = null;
    updateData(
      STORAGE_KEYS.CONNECTIONS,
      (list) => {
        if (!accept) {
          targetConn = (list || []).find((c) => c.id === connId) || null;
          return (list || []).filter((c) => c.id !== connId);
        }
        return (list || []).map((c) => {
          if (c.id === connId) {
            targetConn = { ...c, status: 'accepted' };
            return targetConn;
          }
          return c;
        });
      },
      []
    );

    if (accept && targetConn) {
      const accepter = getStudentById(targetConn.toId);
      const requester = getStudentById(targetConn.fromId);
      if (accepter && requester) {
        addNotification(
          requester.id,
          `${accepter.fullName} accepted your peer connection request!`,
          'connection',
          `profile.html?id=${accepter.id}`
        );
        logActivity(accepter.id, `Connected with ${requester.fullName}`, 'fa-handshake');
        logActivity(requester.id, `Connected with ${accepter.fullName}`, 'fa-handshake');
      }
    }
    return { ok: true };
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
     Notifications & Activities
     -------------------------------------------------------------------------- */

  function getNotifications(userId) {
    if (!userId) return [];
    const map = getData(STORAGE_KEYS.NOTIFICATIONS, {});
    return Array.isArray(map[userId]) ? map[userId] : [];
  }

  function addNotification(userId, text, type = 'info', link = 'dashboard.html') {
    updateData(
      STORAGE_KEYS.NOTIFICATIONS,
      (map) => {
        const next = { ...(map || {}) };
        const list = Array.isArray(next[userId]) ? [...next[userId]] : [];
        list.unshift({
          id: 'notif_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          text,
          type,
          read: false,
          createdAt: new Date().toISOString(),
          link
        });
        next[userId] = list.slice(0, 20);
        return next;
      },
      {}
    );
  }

  function markAllNotificationsRead(userId) {
    updateData(
      STORAGE_KEYS.NOTIFICATIONS,
      (map) => {
        const next = { ...(map || {}) };
        if (Array.isArray(next[userId])) {
          next[userId] = next[userId].map((n) => ({ ...n, read: true }));
        }
        return next;
      },
      {}
    );
  }

  function getActivities(userId) {
    if (!userId) return [];
    const map = getData(STORAGE_KEYS.ACTIVITIES, {});
    return Array.isArray(map[userId]) ? map[userId] : [];
  }

  function logActivity(userId, text, icon = 'fa-bolt') {
    if (!userId) return;
    updateData(
      STORAGE_KEYS.ACTIVITIES,
      (map) => {
        const next = { ...(map || {}) };
        const list = Array.isArray(next[userId]) ? [...next[userId]] : [];
        list.unshift({
          id: 'act_' + Date.now(),
          text,
          icon,
          createdAt: new Date().toISOString().slice(0, 10)
        });
        next[userId] = list.slice(0, 15);
        return next;
      },
      {}
    );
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

  // Initialize demo store immediately when loaded
  initializeStore();

  // Public API on window.PeerPortalStorage
  global.PeerPortalStorage = {
    STORAGE_KEYS,
    API_INTEGRATION_CONFIG,
    saveData,
    getData,
    updateData,
    deleteData,
    FileVault,
    initializeStore,
    getCurrentUser,
    setCurrentUserSession,
    clearUserSession,
    getAdminSession,
    setAdminSession,
    clearAdminSession,
    getAllStudents,
    getStudentById,
    updateStudentProfile,
    getAllResources,
    getActiveCategories,
    getUserBookmarks,
    isBookmarked,
    toggleBookmark,
    getConnections,
    getConnectionStatus,
    getAcceptedConnections,
    getIncomingRequests,
    sendConnectionRequest,
    cancelConnectionRequest,
    respondToConnectionRequest,
    calculatePeerMatch,
    getCombinedSkills,
    getNotifications,
    addNotification,
    markAllNotificationsRead,
    getActivities,
    logActivity,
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
