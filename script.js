import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';

'use strict';

const DEFAULT_PHOTO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-05_at_10.48.21_AM_2be82fc8.jpeg';

const ADMIN_EMAILS = new Set(['garai.com2006@gmail.com', 'tgarai603@gmail.com']);

/** @type {const} */
const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Structured Firestore error reporter per security/diagnostics guidelines.
 * @param {unknown} error
 * @param {string} operationType
 * @param {string | null} path
 * @returns {never}
 */
function handleFirestoreError(error, operationType, path) {
  const user = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user ? user.uid : null,
      email: user ? user.email : null,
      emailVerified: user ? user.emailVerified : null,
      isAnonymous: user ? user.isAnonymous : null,
      tenantId: user ? user.tenantId : null,
      providerInfo: user && Array.isArray(user.providerData)
        ? user.providerData.map((provider) => ({
            providerId: provider.providerId,
            email: provider.email,
          }))
        : [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

/**
 * Default verified profile data matching initial HTML
 */
function createDefaultProfile() {
  return {
    name: 'Tanmay Garai',
    age: '20',
    city: 'Bankura, West Bengal',
    photoUrl: DEFAULT_PHOTO_URL,
    headlineLine1: 'Developer.',
    headlineLine2: 'Creator.',
    headlineLine3: 'Teacher.',
    intro:
      'I am Tanmay Garai, a 3rd year B.Sc. Computer Science student from Bankura, West Bengal. I build for the web and share what I learn through Learn With TG.',
    point1Title: 'Keep it simple',
    point1Desc: 'Clear ideas, clean code and easy-to-use pages.',
    point2Title: 'Build in public',
    point2Desc: 'I share my work and improve it with feedback.',
    point3Title: 'Learn by teaching',
    point3Desc: 'Explaining a topic helps me understand it better.',
    processSteps: ['Idea', 'Design', 'Code', 'Test', 'Publish'],
    stats: [
      { value: '3', label: 'Projects' },
      { value: '6', label: 'Skills' },
      { value: '2 yrs', label: 'Experience' },
      { value: '3rd Yr', label: 'B.Sc. CS' },
    ],
    experiences: [
      {
        period: '2 Years',
        title: 'Web Development',
        details:
          'Designing and building clean, easy-to-use websites with HTML, CSS, and JavaScript, including Learn With TG.',
      },
      {
        period: '2 Years',
        title: 'Content Creation & Teaching',
        details:
          'Creating tutorials, learning videos, and short vertical Java lessons in Hinglish on Learn With TG.',
      },
    ],
    projects: [
      {
        meta: 'Web · Developer',
        title: 'Learn With TG Website',
        desc: 'The online home of Learn With TG.',
        linkUrl: 'https://learnwithtg.site/',
        linkLabel: 'Visit site →',
        highlights: [
          'Clean, fast web experience built with HTML, CSS, and JavaScript',
          'Central hub for web projects and learning resources',
          'Designed around simple navigation and clear layout',
        ],
      },
      {
        meta: 'YouTube · Hinglish',
        title: 'Java Tutorial Series',
        desc: 'Short vertical Java lessons in Hinglish.',
        linkUrl: 'https://www.youtube.com/@LearnWith-TG',
        linkLabel: 'Watch series →',
        highlights: [
          'Bite-sized vertical videos designed for quick revision',
          'Explained in simple Hinglish for beginners',
          'Focuses on building clarity through practical examples',
        ],
      },
      {
        meta: 'YouTube · Creator',
        title: 'Learn With TG Channel',
        desc: 'Tutorials and learning videos.',
        linkUrl: 'https://www.youtube.com/@LearnWith-TG',
        linkLabel: 'Visit channel →',
        highlights: [
          'Web development and programming tutorials',
          'Built in public with feedback from learners',
          'Hands-on explanations focused on understanding core concepts',
        ],
      },
    ],
    education: [
      {
        period: '3rd Year',
        course: 'B.Sc. Computer Science',
        institution: 'Pandit Raghunath Murmu Smriti Mahavidyalaya · Bankura, West Bengal',
      },
    ],
    skills: 'HTML, CSS, JavaScript, Java, Web Design, Video Creation',
    languages: 'Bengali, English, Hindi',
    hobbies: 'Listening to songs, Research in free time',
    principles: [
      'Stay curious and research well.',
      'Keep the design clean.',
      'Learn by building.',
      'Share what you learn.',
    ],
    contactHeading: 'Say hello',
    contactEmail: 'tgarai603@gmail.com',
    websiteUrl: 'https://learnwithtg.site/',
    linkedinUrl: 'https://www.linkedin.com/in/tanmay-garai-b7757a361',
    githubUrl: 'https://github.com/Devil513224',
    youtubeUrl: 'https://www.youtube.com/@LearnWith-TG',
    footerYear: '2026',
  };
}

let activeProfile = createDefaultProfile();

const prefersReducedMotion =
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Sanitize external or relative URLs (blocks javascript:, data:, vbscript:)
 * @param {string} rawUrl
 * @param {boolean} allowRelativeAsset
 * @returns {string}
 */
function sanitizeUrl(rawUrl, allowRelativeAsset = false) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return '';
  }
  if (allowRelativeAsset && trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Normalize & clamp raw data into strict schema bounds
 * @param {Record<string, any>} raw
 */
function normalizeProfile(raw) {
  const base = createDefaultProfile();
  const str = (val, fallback, maxLen) => {
    if (typeof val !== 'string') {
      return fallback;
    }
    const clean = val.trim();
    return clean ? clean.slice(0, maxLen) : fallback;
  };
  const optStr = (val, fallback, maxLen) => {
    if (typeof val !== 'string') {
      return fallback;
    }
    return val.trim().slice(0, maxLen);
  };

  const processSteps = Array.isArray(raw.processSteps)
    ? raw.processSteps
        .filter((item) => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 32))
        .slice(0, 8)
    : base.processSteps;

  const stats = Array.isArray(raw.stats)
    ? raw.stats
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          value: str(item.value, '-', 24),
          label: str(item.label, 'Metric', 40),
        }))
        .slice(0, 6)
    : base.stats;

  const experiences = Array.isArray(raw.experiences)
    ? raw.experiences
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          period: str(item.period, 'Present', 40),
          title: str(item.title, 'Role', 80),
          details: optStr(item.details, '', 320),
        }))
        .slice(0, 10)
    : base.experiences;

  const projects = Array.isArray(raw.projects)
    ? raw.projects
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          meta: str(item.meta, 'Project', 60),
          title: str(item.title, 'Untitled', 80),
          desc: optStr(item.desc, '', 240),
          linkUrl: sanitizeUrl(optStr(item.linkUrl, '', 300), false),
          linkLabel: optStr(item.linkLabel, 'View →', 40),
          highlights: Array.isArray(item.highlights)
            ? item.highlights
                .filter((h) => typeof h === 'string' && h.trim().length > 0)
                .map((h) => h.trim().slice(0, 140))
                .slice(0, 6)
            : [],
        }))
        .slice(0, 12)
    : base.projects;

  const education = Array.isArray(raw.education)
    ? raw.education
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          period: str(item.period, '', 40),
          course: str(item.course, 'Course', 100),
          institution: optStr(item.institution, '', 160),
        }))
        .slice(0, 6)
    : base.education;

  const principles = Array.isArray(raw.principles)
    ? raw.principles
        .filter((item) => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 160))
        .slice(0, 8)
    : base.principles;

  const safePhoto = sanitizeUrl(optStr(raw.photoUrl, base.photoUrl, 500), true) || base.photoUrl;

  return {
    name: str(raw.name, base.name, 80),
    age: str(raw.age, base.age, 20),
    city: str(raw.city, base.city, 120),
    photoUrl: safePhoto,
    headlineLine1: str(raw.headlineLine1, base.headlineLine1, 40),
    headlineLine2: str(raw.headlineLine2, base.headlineLine2, 40),
    headlineLine3: str(raw.headlineLine3, base.headlineLine3, 40),
    intro: str(raw.intro, base.intro, 500),
    point1Title: str(raw.point1Title, base.point1Title, 60),
    point1Desc: str(raw.point1Desc, base.point1Desc, 200),
    point2Title: str(raw.point2Title, base.point2Title, 60),
    point2Desc: str(raw.point2Desc, base.point2Desc, 200),
    point3Title: str(raw.point3Title, base.point3Title, 60),
    point3Desc: str(raw.point3Desc, base.point3Desc, 200),
    processSteps: processSteps.length > 0 ? processSteps : base.processSteps,
    stats,
    experiences,
    projects,
    education,
    skills: optStr(raw.skills, base.skills, 300),
    languages: optStr(raw.languages, base.languages, 200),
    hobbies: optStr(raw.hobbies, base.hobbies, 200),
    principles: principles.length > 0 ? principles : base.principles,
    contactHeading: str(raw.contactHeading, base.contactHeading, 80),
    contactEmail: str(raw.contactEmail, base.contactEmail, 120),
    websiteUrl: sanitizeUrl(optStr(raw.websiteUrl, base.websiteUrl, 300), false),
    linkedinUrl: sanitizeUrl(optStr(raw.linkedinUrl, base.linkedinUrl, 300), false),
    githubUrl: sanitizeUrl(optStr(raw.githubUrl, base.githubUrl, 300), false),
    youtubeUrl: sanitizeUrl(optStr(raw.youtubeUrl, base.youtubeUrl, 300), false),
    footerYear: str(raw.footerYear, base.footerYear, 10),
  };
}

/**
 * 1. Top scroll progress bar & bottom-left scroll percentage (000% - 100%)
 */
const progressBar = document.getElementById('scroll-progress');
const scrollPercentEl = document.getElementById('scroll-percent');
let scrollRafPending = false;

const updateScrollIndicators = () => {
  scrollRafPending = false;
  const docEl = document.documentElement;
  const maxScroll = docEl.scrollHeight - window.innerHeight;
  const rawProgress = maxScroll > 0 ? window.scrollY / maxScroll : 0;
  const progress = Math.min(1, Math.max(0, rawProgress));

  if (progressBar) {
    progressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
  }

  if (scrollPercentEl) {
    const pct = Math.round(progress * 100);
    scrollPercentEl.textContent = `${String(pct).padStart(3, '0')}%`;
  }
};

const onScroll = () => {
  if (!scrollRafPending) {
    scrollRafPending = true;
    window.requestAnimationFrame(updateScrollIndicators);
  }
};

window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll, { passive: true });
updateScrollIndicators();

/**
 * 2. Hero blob hover / press-and-hold / tap expansion
 */
const heroBlob = document.getElementById('hero-blob');

if (heroBlob) {
  let holdTimer = null;
  let heldLongEnough = false;
  let isTappedOpen = false;
  let activePointerId = null;

  const setExpanded = (expanded) => {
    heroBlob.classList.toggle('is-expanded', expanded);
    heroBlob.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  };

  const clearHoldTimer = () => {
    if (holdTimer !== null) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
    }
  };

  heroBlob.addEventListener('pointerdown', (event) => {
    if (event.button && event.button !== 0) {
      return;
    }
    activePointerId = event.pointerId;
    heldLongEnough = false;
    clearHoldTimer();
    setExpanded(true);

    holdTimer = window.setTimeout(() => {
      heldLongEnough = true;
    }, 180);
  });

  const releasePointer = (event) => {
    if (activePointerId !== null && event.pointerId !== activePointerId) {
      return;
    }
    activePointerId = null;
    clearHoldTimer();

    if (heldLongEnough) {
      isTappedOpen = false;
      setExpanded(false);
    } else if (event.type === 'pointerup' && event.pointerType !== 'mouse') {
      isTappedOpen = !isTappedOpen;
      setExpanded(isTappedOpen);
    } else {
      setExpanded(false);
    }
  };

  heroBlob.addEventListener('pointerup', releasePointer);
  heroBlob.addEventListener('pointercancel', releasePointer);
  heroBlob.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse' && activePointerId === event.pointerId) {
      releasePointer(event);
    }
  });

  heroBlob.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      isTappedOpen = !isTappedOpen;
      setExpanded(isTappedOpen);
    } else if (event.key === 'Escape' && isTappedOpen) {
      isTappedOpen = false;
      setExpanded(false);
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (isTappedOpen && event.target instanceof Node && !heroBlob.contains(event.target)) {
      isTappedOpen = false;
      setExpanded(false);
    }
  });
}

/**
 * 3. Touch / tap support for Selected Work cards (delegated so dynamic cards work)
 */
const workGrid = document.getElementById('work-grid');
if (workGrid) {
  workGrid.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') {
      return;
    }
    if (!(event.target instanceof Element)) {
      return;
    }
    if (event.target.closest('a') || event.target.closest('button')) {
      return;
    }
    const card = event.target.closest('.work-card');
    if (!card) {
      return;
    }
    const allCards = Array.from(workGrid.querySelectorAll('.work-card'));
    const wasActive = card.classList.contains('is-active');
    allCards.forEach((other) => other.classList.remove('is-active'));
    if (!wasActive) {
      card.classList.add('is-active');
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Element && !event.target.closest('.work-card')) {
      workGrid.querySelectorAll('.work-card').forEach((card) => card.classList.remove('is-active'));
    }
  });
}

/**
 * 4. Smooth scrolling for internal navigation links
 */
document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', (event) => {
    const href = link.getAttribute('href');
    if (!href || href === '#') {
      return;
    }
    const target = document.querySelector(href);
    if (!target) {
      return;
    }
    event.preventDefault();
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  });
});

/**
 * 5. Word-by-word blur-to-sharp headings + Section fade-up via IntersectionObserver
 */
const wrapHeadingWords = (heading) => {
  const rawText = heading.textContent ? heading.textContent.replace(/\s+/g, ' ').trim() : '';
  if (rawText) {
    heading.setAttribute('aria-label', rawText);
  }

  let wordIndex = 0;

  const processNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      if (!text.trim()) {
        return;
      }
      const fragment = document.createDocumentFragment();
      const tokens = text.split(/(\s+)/);

      tokens.forEach((token) => {
        if (!token) {
          return;
        }
        if (/^\s+$/.test(token)) {
          fragment.appendChild(document.createTextNode(' '));
        } else {
          const span = document.createElement('span');
          span.className = 'reveal-word';
          span.setAttribute('aria-hidden', 'true');
          span.style.setProperty('--word-index', String(wordIndex));
          span.textContent = token;
          wordIndex += 1;
          fragment.appendChild(span);
        }
      });

      node.replaceWith(fragment);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = /** @type {Element} */ (node);
      if (el.tagName === 'BR') {
        return;
      }
      Array.from(el.childNodes).forEach(processNode);
    }
  };

  Array.from(heading.childNodes).forEach(processNode);
};

if (!prefersReducedMotion && 'IntersectionObserver' in window) {
  const wordHeadings = Array.from(document.querySelectorAll('[data-reveal-words]'));
  const revealSections = Array.from(document.querySelectorAll('[data-reveal-section]'));

  wordHeadings.forEach(wrapHeadingWords);
  document.documentElement.classList.add('js-motion');

  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    {
      threshold: 0.08,
      rootMargin: '0px 0px -40px 0px',
    }
  );

  const allTargets = [...wordHeadings, ...revealSections];
  allTargets.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.95) {
      window.requestAnimationFrame(() => {
        el.classList.add('is-visible');
      });
    } else {
      revealObserver.observe(el);
    }
  });
}

/**
 * 6. Light / Dark theme toggle with safe localStorage persistence
 */
const themeToggleBtn = document.getElementById('theme-toggle');
const themeMeta = document.querySelector('meta[name="theme-color"]');

const applyTheme = (theme) => {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  if (themeToggleBtn) {
    themeToggleBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  }
  if (themeMeta) {
    themeMeta.setAttribute('content', isDark ? '#0B1120' : '#F8FAFC');
  }
};

try {
  const savedTheme = window.localStorage.getItem('portfolio-theme');
  if (savedTheme === 'dark' || savedTheme === 'light') {
    applyTheme(savedTheme);
  }
} catch {
  // Ignore storage access errors in restricted iframes
}

if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    const currentlyDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const nextTheme = currentlyDark ? 'light' : 'dark';
    applyTheme(nextTheme);
    try {
      window.localStorage.setItem('portfolio-theme', nextTheme);
    } catch {
      // Ignore storage write errors
    }
  });
}

/**
 * 7. Active top-nav link highlight while scrolling
 */
const navLinks = Array.from(document.querySelectorAll('.site-nav .nav-link'));
const navSections = navLinks
  .map((link) => {
    const id = link.getAttribute('href');
    return id && id.startsWith('#') ? document.querySelector(id) : null;
  })
  .filter((section) => section !== null);

if (navLinks.length > 0 && navSections.length > 0 && 'IntersectionObserver' in window) {
  const setActiveNav = (activeId) => {
    navLinks.forEach((link) => {
      const matches = activeId !== null && link.getAttribute('href') === `#${activeId}`;
      link.classList.toggle('is-active', matches);
    });
  };

  const navObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && entry.target.id) {
          setActiveNav(entry.target.id);
        }
      });
    },
    {
      rootMargin: '-30% 0px -45% 0px',
      threshold: 0,
    }
  );

  navSections.forEach((section) => navObserver.observe(section));

  window.addEventListener(
    'scroll',
    () => {
      if (window.scrollY < 100) {
        setActiveNav(null);
        return;
      }
      const atBottom =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24;
      if (atBottom) {
        setActiveNav('contact');
      }
    },
    { passive: true }
  );
}

/**
 * 8. One-click Copy Email in Contact section
 */
const copyEmailBtn = document.getElementById('copy-email-btn');
const contactEmailText = document.getElementById('contact-email-text');
let copyResetTimer = null;

if (copyEmailBtn && contactEmailText) {
  copyEmailBtn.addEventListener('click', async () => {
    const textToCopy = (contactEmailText.textContent || '').trim();
    if (!textToCopy) {
      return;
    }

    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(textToCopy);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      const tempInput = document.createElement('textarea');
      tempInput.value = textToCopy;
      tempInput.setAttribute('readonly', '');
      tempInput.style.position = 'fixed';
      tempInput.style.opacity = '0';
      document.body.appendChild(tempInput);
      tempInput.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      document.body.removeChild(tempInput);
    }

    if (copied) {
      copyEmailBtn.textContent = 'Copied';
      copyEmailBtn.classList.add('is-copied');
      if (copyResetTimer !== null) {
        window.clearTimeout(copyResetTimer);
      }
      copyResetTimer = window.setTimeout(() => {
        copyEmailBtn.textContent = 'Copy';
        copyEmailBtn.classList.remove('is-copied');
      }, 2000);
    }
  });
}

/**
 * 9. Shared Modal Helpers + Resume Modal + Project Preview Modal
 */
const openResumeBtn = document.getElementById('open-resume-btn');
const resumeModal = /** @type {HTMLDialogElement | null} */ (document.getElementById('resume-modal'));
const printResumeBtn = document.getElementById('print-resume-btn');
const projectModal = /** @type {HTMLDialogElement | null} */ (document.getElementById('project-modal'));
const projectModalMeta = document.getElementById('project-modal-meta');
const projectModalTitle = document.getElementById('project-modal-title');
const projectModalDesc = document.getElementById('project-modal-desc');
const projectModalPoints = document.getElementById('project-modal-points');
const projectModalAction = document.getElementById('project-modal-action');
const adminAuthModal = /** @type {HTMLDialogElement | null} */ (document.getElementById('admin-auth-modal'));
const adminModal = /** @type {HTMLDialogElement | null} */ (document.getElementById('admin-modal'));

const closeModal = (dialog) => {
  if (!dialog) {
    return;
  }
  if (typeof dialog.close === 'function' && dialog.open) {
    dialog.close();
  } else {
    dialog.removeAttribute('open');
  }
};

const openModal = (dialog) => {
  if (!dialog) {
    return;
  }
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) {
      dialog.showModal();
    }
  } else {
    dialog.setAttribute('open', '');
  }
};

if (openResumeBtn && resumeModal) {
  openResumeBtn.addEventListener('click', (event) => {
    event.preventDefault();
    openModal(resumeModal);
  });
}

if (printResumeBtn && resumeModal) {
  printResumeBtn.addEventListener('click', () => {
    document.body.classList.add('is-printing-resume');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('is-printing-resume');
    }, 300);
  });
}

const openProjectPreviewByIndex = (index) => {
  if (!projectModal) {
    return;
  }
  const project = activeProfile.projects[index];
  if (!project) {
    return;
  }

  if (projectModalMeta) {
    projectModalMeta.textContent = project.meta;
  }
  if (projectModalTitle) {
    projectModalTitle.textContent = project.title;
  }
  if (projectModalDesc) {
    projectModalDesc.textContent = project.desc;
  }
  if (projectModalPoints) {
    projectModalPoints.textContent = '';
    const list = project.highlights.length > 0 ? project.highlights : [project.desc];
    list.forEach((point) => {
      if (!point) {
        return;
      }
      const li = document.createElement('li');
      li.textContent = point;
      projectModalPoints.appendChild(li);
    });
  }
  if (projectModalAction) {
    projectModalAction.textContent = '';
    const safeUrl = sanitizeUrl(project.linkUrl, false);
    if (safeUrl) {
      const anchor = document.createElement('a');
      anchor.href = safeUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.className = 'work-link';
      anchor.textContent = project.linkLabel || 'Visit link →';
      projectModalAction.appendChild(anchor);
    } else if (project.linkLabel) {
      const placeholder = document.createElement('span');
      placeholder.className = 'work-link-placeholder';
      placeholder.textContent = project.linkLabel;
      projectModalAction.appendChild(placeholder);
    }
  }

  openModal(projectModal);
};

// Delegated click for Preview buttons and Contact Resume button
document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) {
    return;
  }
  const previewBtn = event.target.closest('[data-preview-index]');
  if (previewBtn) {
    event.stopPropagation();
    const idx = Number(previewBtn.getAttribute('data-preview-index'));
    if (!Number.isNaN(idx)) {
      openProjectPreviewByIndex(idx);
    }
    return;
  }

  const staticPreviewBtn = event.target.closest('[data-preview-project]');
  if (staticPreviewBtn) {
    event.stopPropagation();
    const id = staticPreviewBtn.getAttribute('data-preview-project');
    const idxMap = { 'learn-with-tg': 0, 'java-series': 1, 'learn-with-tg-channel': 2 };
    const idx = id && id in idxMap ? idxMap[/** @type {keyof typeof idxMap} */ (id)] : 0;
    openProjectPreviewByIndex(idx);
    return;
  }

  if (event.target.closest('#contact-resume-btn')) {
    openModal(resumeModal);
  }
});

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetId = btn.getAttribute('data-close-modal');
    if (targetId) {
      closeModal(/** @type {HTMLDialogElement | null} */ (document.getElementById(targetId)));
    }
  });
});

[resumeModal, projectModal, adminModal, adminAuthModal].forEach((dialog) => {
  if (!dialog) {
    return;
  }
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      closeModal(dialog);
    }
  });
});

/**
 * 10. Live Portfolio DOM Renderer (100% safe DOM node creation, zero innerHTML injection)
 */
function renderPortfolioToDOM(profile) {
  activeProfile = normalizeProfile(profile);

  document.title = `${activeProfile.name} — ${activeProfile.headlineLine1} ${activeProfile.headlineLine2} ${activeProfile.headlineLine3}`;

  const brandEl = document.getElementById('brand-name');
  if (brandEl) {
    brandEl.textContent = activeProfile.name;
  }

  const heroPhotoEl = /** @type {HTMLImageElement | null} */ (document.getElementById('hero-photo'));
  if (heroPhotoEl) {
    heroPhotoEl.src = activeProfile.photoUrl;
    heroPhotoEl.alt = `Portrait of ${activeProfile.name}`;
  }

  if (heroBlob) {
    heroBlob.setAttribute(
      'aria-label',
      `Expand portrait of ${activeProfile.name}. Hover, press and hold, or tap to reveal full photo.`
    );
  }

  const heroHeading = document.getElementById('hero-heading');
  if (heroHeading) {
    heroHeading.textContent = '';
    heroHeading.appendChild(document.createTextNode(activeProfile.headlineLine1));
    heroHeading.appendChild(document.createElement('br'));
    heroHeading.appendChild(document.createTextNode(activeProfile.headlineLine2));
    heroHeading.appendChild(document.createElement('br'));
    const accentSpan = document.createElement('span');
    accentSpan.className = 'accent';
    accentSpan.textContent = activeProfile.headlineLine3;
    heroHeading.appendChild(accentSpan);
    if (document.documentElement.classList.contains('js-motion')) {
      wrapHeadingWords(heroHeading);
      heroHeading.classList.add('is-visible');
    }
  }

  const heroIntroEl = document.getElementById('hero-intro');
  if (heroIntroEl) {
    heroIntroEl.textContent = activeProfile.intro;
  }

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = value;
    }
  };
  setText('point-1-title', activeProfile.point1Title);
  setText('point-1-desc', activeProfile.point1Desc);
  setText('point-2-title', activeProfile.point2Title);
  setText('point-2-desc', activeProfile.point2Desc);
  setText('point-3-title', activeProfile.point3Title);
  setText('point-3-desc', activeProfile.point3Desc);

  const processFlow = document.getElementById('process-flow');
  if (processFlow) {
    processFlow.textContent = '';
    activeProfile.processSteps.forEach((step, idx) => {
      if (idx > 0) {
        const arrow = document.createElement('span');
        arrow.className = 'process-arrow';
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '→';
        processFlow.appendChild(arrow);
      }
      const box = document.createElement('div');
      box.className =
        idx === activeProfile.processSteps.length - 1
          ? 'process-step process-step--accent'
          : 'process-step';
      box.setAttribute('role', 'listitem');
      box.textContent = step;
      processFlow.appendChild(box);
    });
  }

  const statsGrid = document.getElementById('stats-grid');
  if (statsGrid) {
    statsGrid.textContent = '';
    activeProfile.stats.forEach((stat) => {
      const item = document.createElement('div');
      item.className = 'stat-item';
      const valEl = document.createElement('div');
      valEl.className = 'stat-value';
      valEl.textContent = stat.value;
      const lblEl = document.createElement('div');
      lblEl.className = 'stat-label';
      lblEl.textContent = stat.label;
      item.append(valEl, lblEl);
      statsGrid.appendChild(item);
    });
  }

  const expList = document.getElementById('experience-list');
  if (expList) {
    expList.textContent = '';
    activeProfile.experiences.forEach((exp) => {
      const row = document.createElement('article');
      row.className = 'timeline-row';

      const dateEl = document.createElement('div');
      dateEl.className = 'timeline-date';
      dateEl.textContent = exp.period;

      const bodyEl = document.createElement('div');
      bodyEl.className = 'timeline-body';

      const titleEl = document.createElement('h3');
      titleEl.className = 'timeline-title';
      titleEl.textContent = exp.title;

      const detailsEl = document.createElement('details');
      detailsEl.className = 'timeline-details';
      const summaryEl = document.createElement('summary');
      summaryEl.className = 'timeline-summary';
      summaryEl.textContent = 'Details';
      const copyEl = document.createElement('p');
      copyEl.className = 'timeline-copy';
      copyEl.textContent = exp.details;

      detailsEl.append(summaryEl, copyEl);
      bodyEl.append(titleEl, detailsEl);
      row.append(dateEl, bodyEl);
      expList.appendChild(row);
    });
  }

  if (workGrid) {
    workGrid.textContent = '';
    activeProfile.projects.forEach((proj, idx) => {
      const card = document.createElement('article');
      card.className = 'work-card';
      card.setAttribute('tabindex', '0');

      const metaEl = document.createElement('div');
      metaEl.className = 'work-meta';
      metaEl.textContent = proj.meta;

      const titleEl = document.createElement('h3');
      titleEl.className = 'work-title';
      const roll = document.createElement('span');
      roll.className = 'title-roll';
      const primary = document.createElement('span');
      primary.className = 'title-roll__primary';
      primary.textContent = proj.title;
      const clone = document.createElement('span');
      clone.className = 'title-roll__clone';
      clone.setAttribute('aria-hidden', 'true');
      clone.textContent = proj.title;
      roll.append(primary, clone);
      titleEl.appendChild(roll);

      const descEl = document.createElement('p');
      descEl.className = 'work-desc';
      descEl.textContent = proj.desc;

      const footerEl = document.createElement('div');
      footerEl.className = 'work-card-footer';

      const safeHref = sanitizeUrl(proj.linkUrl, false);
      if (safeHref) {
        const linkEl = document.createElement('a');
        linkEl.href = safeHref;
        linkEl.className = 'work-link';
        linkEl.target = '_blank';
        linkEl.rel = 'noopener noreferrer';
        linkEl.textContent = proj.linkLabel || 'Visit →';
        footerEl.appendChild(linkEl);
      } else {
        const linkPlaceholder = document.createElement('div');
        linkPlaceholder.className = 'work-link-placeholder';
        linkPlaceholder.textContent = proj.linkLabel || 'View →';
        footerEl.appendChild(linkPlaceholder);
      }

      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = 'work-preview-btn';
      previewBtn.setAttribute('data-preview-index', String(idx));
      previewBtn.textContent = 'Preview';
      footerEl.appendChild(previewBtn);

      card.append(metaEl, titleEl, descEl, footerEl);
      workGrid.appendChild(card);
    });
  }

  const eduList = document.getElementById('education-list');
  if (eduList) {
    eduList.textContent = '';
    activeProfile.education.forEach((edu) => {
      const row = document.createElement('article');
      row.className = 'timeline-row timeline-row--compact';

      const dateEl = document.createElement('div');
      dateEl.className = 'timeline-date';
      dateEl.textContent = edu.period;

      const bodyEl = document.createElement('div');
      bodyEl.className = 'timeline-body';
      const titleEl = document.createElement('h3');
      titleEl.className = 'timeline-title';
      titleEl.textContent = edu.course;
      const subEl = document.createElement('p');
      subEl.className = 'timeline-sub';
      subEl.textContent = edu.institution;

      bodyEl.append(titleEl, subEl);
      row.append(dateEl, bodyEl);
      eduList.appendChild(row);
    });
  }

  const eduMeta = document.getElementById('education-meta');
  if (eduMeta) {
    eduMeta.textContent = `Skills: ${activeProfile.skills} · Languages: ${activeProfile.languages} · Hobbies: ${activeProfile.hobbies}`;
  }

  const fourLines = document.getElementById('four-lines-list');
  if (fourLines) {
    fourLines.textContent = '';
    activeProfile.principles.forEach((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      fourLines.appendChild(li);
    });
  }

  setText('contact-heading', activeProfile.contactHeading);
  const contactHeadingEl = document.getElementById('contact-heading');
  if (contactHeadingEl && document.documentElement.classList.contains('js-motion')) {
    wrapHeadingWords(contactHeadingEl);
    contactHeadingEl.classList.add('is-visible');
  }

  const emailLink = /** @type {HTMLAnchorElement | null} */ (document.getElementById('contact-email-text'));
  if (emailLink) {
    emailLink.textContent = activeProfile.contactEmail;
    emailLink.href = `mailto:${activeProfile.contactEmail}`;
  }

  const contactLinks = document.getElementById('contact-links');
  if (contactLinks) {
    contactLinks.textContent = '';
    const links = [
      { label: 'Website', url: activeProfile.websiteUrl },
      { label: 'LinkedIn', url: activeProfile.linkedinUrl },
      { label: 'GitHub', url: activeProfile.githubUrl },
      { label: 'YouTube', url: activeProfile.youtubeUrl },
    ].filter((item) => Boolean(sanitizeUrl(item.url, false)));

    links.forEach((item) => {
      const a = document.createElement('a');
      a.href = sanitizeUrl(item.url, false);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = item.label;
      contactLinks.appendChild(a);

      const dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.textContent = '·';
      contactLinks.appendChild(dot);
    });

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'contact-link-btn';
    resumeBtn.id = 'contact-resume-btn';
    resumeBtn.textContent = 'Resume';
    contactLinks.appendChild(resumeBtn);
  }

  const footerMeta = document.getElementById('footer-meta');
  if (footerMeta) {
    footerMeta.textContent = `© ${activeProfile.footerYear} ${activeProfile.name} · ${activeProfile.city}`;
  }

  // Update Resume Preview Modal
  setText('resume-modal-title', activeProfile.name);
  const resumeSheet = document.getElementById('resume-sheet');
  if (resumeSheet) {
    resumeSheet.textContent = '';

    const meta = document.createElement('p');
    meta.className = 'resume-sheet__meta';
    meta.textContent = `${activeProfile.city} · Age ${activeProfile.age} · ${activeProfile.contactEmail}`;

    const summary = document.createElement('p');
    summary.className = 'resume-sheet__summary';
    summary.textContent = activeProfile.intro;

    resumeSheet.append(meta, summary);

    const buildSection = (headingText, buildItems) => {
      const sec = document.createElement('div');
      sec.className = 'resume-sheet__section';
      const h3 = document.createElement('h3');
      h3.textContent = headingText;
      sec.appendChild(h3);
      buildItems(sec);
      resumeSheet.appendChild(sec);
    };

    if (activeProfile.experiences.length > 0) {
      buildSection('Experience', (sec) => {
        activeProfile.experiences.forEach((exp) => {
          const item = document.createElement('div');
          item.className = 'resume-sheet__item';
          const row = document.createElement('div');
          row.className = 'resume-sheet__row';
          const strong = document.createElement('strong');
          strong.textContent = exp.title;
          const span = document.createElement('span');
          span.textContent = exp.period;
          row.append(strong, span);
          const p = document.createElement('p');
          p.textContent = exp.details;
          item.append(row, p);
          sec.appendChild(item);
        });
      });
    }

    if (activeProfile.projects.length > 0) {
      buildSection('Selected work', (sec) => {
        activeProfile.projects.forEach((proj) => {
          const item = document.createElement('div');
          item.className = 'resume-sheet__item';
          const row = document.createElement('div');
          row.className = 'resume-sheet__row';
          const strong = document.createElement('strong');
          strong.textContent = proj.title;
          const span = document.createElement('span');
          span.textContent = proj.meta;
          row.append(strong, span);
          const p = document.createElement('p');
          p.textContent = proj.linkUrl ? `${proj.desc} — ${proj.linkUrl}` : proj.desc;
          item.append(row, p);
          sec.appendChild(item);
        });
      });
    }

    if (activeProfile.education.length > 0) {
      buildSection('Education', (sec) => {
        activeProfile.education.forEach((edu) => {
          const item = document.createElement('div');
          item.className = 'resume-sheet__item';
          const row = document.createElement('div');
          row.className = 'resume-sheet__row';
          const strong = document.createElement('strong');
          strong.textContent = edu.course;
          const span = document.createElement('span');
          span.textContent = edu.period;
          row.append(strong, span);
          const p = document.createElement('p');
          p.textContent = edu.institution;
          item.append(row, p);
          sec.appendChild(item);
        });
      });
    }

    buildSection('Skills & Languages', (sec) => {
      const p = document.createElement('p');
      p.textContent = `Skills: ${activeProfile.skills} · Languages: ${activeProfile.languages} · Hobbies: ${activeProfile.hobbies}`;
      sec.appendChild(p);
    });
  }
}

/**
 * 11. Fetch saved profile from Firestore (/portfolio/main)
 */
async function loadPortfolioFromFirestore() {
  const path = 'portfolio/main';
  try {
    const snap = await getDoc(doc(db, 'portfolio', 'main'));
    if (snap.exists()) {
      renderPortfolioToDOM(snap.data());
    }
  } catch (error) {
    // Log structured context if unexpected permission error occurs
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
}

void loadPortfolioFromFirestore();

/**
 * 12. Admin Panel Controller (Auth + Tabs + Repeaters + Firestore Save + JSON Backup)
 */
const openAdminBtn = document.getElementById('open-admin-btn');
const adminAuthEyebrow = document.getElementById('admin-auth-eyebrow');
const adminAuthTitle = document.getElementById('admin-auth-title');
const adminAuthView = document.getElementById('admin-auth-view');
const adminAuthMessage = document.getElementById('admin-auth-message');
const adminSignInBtn = document.getElementById('admin-signin-btn');
const adminAuthSignOutBtn = document.getElementById('admin-auth-signout-btn');
const adminOtpView = document.getElementById('admin-otp-view');
const adminOtpMessage = document.getElementById('admin-otp-message');
const adminOtpSendBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('admin-otp-send-btn'));
const adminOtpSignOutBtn = document.getElementById('admin-otp-signout-btn');
const adminOtpForm = /** @type {HTMLFormElement | null} */ (document.getElementById('admin-otp-form'));
const adminOtpInput = /** @type {HTMLInputElement | null} */ (document.getElementById('admin-otp-input'));
const adminOtpStatus = document.getElementById('admin-otp-status');
const adminOtpVerifyBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('admin-otp-verify-btn'));
const adminSignOutBtn = document.getElementById('admin-signout-btn');
const adminForm = /** @type {HTMLFormElement | null} */ (document.getElementById('admin-form'));
const adminUserEmailEl = document.getElementById('admin-user-email');
const adminStatusEl = document.getElementById('admin-status');
const adminSaveBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('admin-save-btn'));
const adminDefaultPhotoBtn = document.getElementById('admin-default-photo-btn');
const adminExportBtn = document.getElementById('admin-export-btn');
const adminImportInput = /** @type {HTMLInputElement | null} */ (document.getElementById('admin-import-input'));
const adminResetBtn = document.getElementById('admin-reset-btn');

const statsListEl = document.getElementById('admin-stats-list');
const experiencesListEl = document.getElementById('admin-experiences-list');
const projectsListEl = document.getElementById('admin-projects-list');
const educationListEl = document.getElementById('admin-education-list');

/** @type {import('firebase/auth').User | null} */
let currentUser = null;
let currentIsAdmin = false;
let pendingAdminOpen = false;
let otpChallengeToken = '';
let otpChallengeExpiresAt = 0;
let otpVerifiedUid = '';
let otpVerifiedExpiresAt = 0;
let otpCooldownUntil = 0;
let otpCooldownTimer = 0;
let draftProfile = createDefaultProfile();

const setAdminStatus = (message, kind = 'info') => {
  if (!adminStatusEl) {
    return;
  }
  adminStatusEl.textContent = message;
  adminStatusEl.classList.remove('is-error', 'is-success');
  if (kind === 'error') {
    adminStatusEl.classList.add('is-error');
  } else if (kind === 'success') {
    adminStatusEl.classList.add('is-success');
  }
};

const isAuthorizedAdmin = async (user) => {
  if (!user || !user.emailVerified) {
    return false;
  }
  const email = (user.email || '').toLowerCase();
  if (ADMIN_EMAILS.has(email)) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
};

function createRepeaterField(labelText, value, onInput, multiline = false, maxLength = 240) {
  const wrap = document.createElement('label');
  wrap.className = 'admin-field';
  const span = document.createElement('span');
  span.textContent = labelText;
  const input = multiline
    ? document.createElement('textarea')
    : document.createElement('input');
  if (!multiline) {
    /** @type {HTMLInputElement} */ (input).type = 'text';
  } else {
    /** @type {HTMLTextAreaElement} */ (input).rows = 2;
  }
  input.value = value;
  input.maxLength = maxLength;
  input.addEventListener('input', () => onInput(input.value));
  wrap.append(span, input);
  return wrap;
}

function renderRepeaters() {
  if (statsListEl) {
    statsListEl.textContent = '';
    draftProfile.stats.forEach((stat, idx) => {
      const card = document.createElement('div');
      card.className = 'admin-repeater-card';
      const top = document.createElement('div');
      top.className = 'admin-repeater-card__top';
      const lbl = document.createElement('span');
      lbl.className = 'admin-repeater-card__label';
      lbl.textContent = `Stat #${idx + 1}`;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'admin-btn admin-btn--danger';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        draftProfile.stats.splice(idx, 1);
        renderRepeaters();
      });
      top.append(lbl, removeBtn);

      const grid = document.createElement('div');
      grid.className = 'admin-grid';
      grid.append(
        createRepeaterField('Value', stat.value, (v) => {
          draftProfile.stats[idx].value = v;
        }, false, 24),
        createRepeaterField('Label', stat.label, (v) => {
          draftProfile.stats[idx].label = v;
        }, false, 40)
      );
      card.append(top, grid);
      statsListEl.appendChild(card);
    });
  }

  if (experiencesListEl) {
    experiencesListEl.textContent = '';
    draftProfile.experiences.forEach((exp, idx) => {
      const card = document.createElement('div');
      card.className = 'admin-repeater-card';
      const top = document.createElement('div');
      top.className = 'admin-repeater-card__top';
      const lbl = document.createElement('span');
      lbl.className = 'admin-repeater-card__label';
      lbl.textContent = `Experience #${idx + 1}`;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'admin-btn admin-btn--danger';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        draftProfile.experiences.splice(idx, 1);
        renderRepeaters();
      });
      top.append(lbl, removeBtn);

      const grid = document.createElement('div');
      grid.className = 'admin-grid';
      const detailsField = createRepeaterField('Details', exp.details, (v) => {
        draftProfile.experiences[idx].details = v;
      }, true, 320);
      detailsField.classList.add('admin-field--full');
      grid.append(
        createRepeaterField('Duration / Period', exp.period, (v) => {
          draftProfile.experiences[idx].period = v;
        }, false, 40),
        createRepeaterField('Role / Title', exp.title, (v) => {
          draftProfile.experiences[idx].title = v;
        }, false, 80),
        detailsField
      );
      card.append(top, grid);
      experiencesListEl.appendChild(card);
    });
  }

  if (projectsListEl) {
    projectsListEl.textContent = '';
    draftProfile.projects.forEach((proj, idx) => {
      const card = document.createElement('div');
      card.className = 'admin-repeater-card';
      const top = document.createElement('div');
      top.className = 'admin-repeater-card__top';
      const lbl = document.createElement('span');
      lbl.className = 'admin-repeater-card__label';
      lbl.textContent = `Project #${idx + 1}`;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'admin-btn admin-btn--danger';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        draftProfile.projects.splice(idx, 1);
        renderRepeaters();
      });
      top.append(lbl, removeBtn);

      const grid = document.createElement('div');
      grid.className = 'admin-grid';
      const descField = createRepeaterField('Description', proj.desc, (v) => {
        draftProfile.projects[idx].desc = v;
      }, false, 240);
      descField.classList.add('admin-field--full');
      const highlightsField = createRepeaterField(
        'Preview Highlights (one per line)',
        proj.highlights.join('\n'),
        (v) => {
          draftProfile.projects[idx].highlights = v
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 6);
        },
        true,
        600
      );
      highlightsField.classList.add('admin-field--full');

      grid.append(
        createRepeaterField('Tag / Role Meta', proj.meta, (v) => {
          draftProfile.projects[idx].meta = v;
        }, false, 60),
        createRepeaterField('Project Title', proj.title, (v) => {
          draftProfile.projects[idx].title = v;
        }, false, 80),
        descField,
        createRepeaterField('Link URL (https://...)', proj.linkUrl, (v) => {
          draftProfile.projects[idx].linkUrl = v;
        }, false, 300),
        createRepeaterField('Link Label', proj.linkLabel, (v) => {
          draftProfile.projects[idx].linkLabel = v;
        }, false, 40),
        highlightsField
      );
      card.append(top, grid);
      projectsListEl.appendChild(card);
    });
  }

  if (educationListEl) {
    educationListEl.textContent = '';
    draftProfile.education.forEach((edu, idx) => {
      const card = document.createElement('div');
      card.className = 'admin-repeater-card';
      const top = document.createElement('div');
      top.className = 'admin-repeater-card__top';
      const lbl = document.createElement('span');
      lbl.className = 'admin-repeater-card__label';
      lbl.textContent = `Education #${idx + 1}`;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'admin-btn admin-btn--danger';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        draftProfile.education.splice(idx, 1);
        renderRepeaters();
      });
      top.append(lbl, removeBtn);

      const grid = document.createElement('div');
      grid.className = 'admin-grid';
      const instField = createRepeaterField('College / School & Location', edu.institution, (v) => {
        draftProfile.education[idx].institution = v;
      }, false, 160);
      instField.classList.add('admin-field--full');
      grid.append(
        createRepeaterField('Year / Period', edu.period, (v) => {
          draftProfile.education[idx].period = v;
        }, false, 40),
        createRepeaterField('Course / Degree', edu.course, (v) => {
          draftProfile.education[idx].course = v;
        }, false, 100),
        instField
      );
      card.append(top, grid);
      educationListEl.appendChild(card);
    });
  }
}

function populateAdminForm(profile) {
  draftProfile = normalizeProfile(profile);
  if (!adminForm) {
    return;
  }

  const setField = (name, value) => {
    const field = adminForm.elements.namedItem(name);
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      field.value = value;
    }
  };

  setField('name', draftProfile.name);
  setField('age', draftProfile.age);
  setField('city', draftProfile.city);
  setField('photoUrl', draftProfile.photoUrl);
  setField('headlineLine1', draftProfile.headlineLine1);
  setField('headlineLine2', draftProfile.headlineLine2);
  setField('headlineLine3', draftProfile.headlineLine3);
  setField('footerYear', draftProfile.footerYear);
  setField('intro', draftProfile.intro);
  setField('point1Title', draftProfile.point1Title);
  setField('point1Desc', draftProfile.point1Desc);
  setField('point2Title', draftProfile.point2Title);
  setField('point2Desc', draftProfile.point2Desc);
  setField('point3Title', draftProfile.point3Title);
  setField('point3Desc', draftProfile.point3Desc);
  setField('processSteps', draftProfile.processSteps.join(', '));
  setField('skills', draftProfile.skills);
  setField('languages', draftProfile.languages);
  setField('hobbies', draftProfile.hobbies);
  setField('principles', draftProfile.principles.join('\n'));
  setField('contactHeading', draftProfile.contactHeading);
  setField('contactEmail', draftProfile.contactEmail);
  setField('websiteUrl', draftProfile.websiteUrl);
  setField('linkedinUrl', draftProfile.linkedinUrl);
  setField('githubUrl', draftProfile.githubUrl);
  setField('youtubeUrl', draftProfile.youtubeUrl);

  renderRepeaters();
}

function collectAdminFormData() {
  if (!adminForm) {
    return draftProfile;
  }
  const getField = (name) => {
    const field = adminForm.elements.namedItem(name);
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      return field.value;
    }
    return '';
  };

  const processSteps = getField('processSteps')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const principles = getField('principles')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  return normalizeProfile({
    ...draftProfile,
    name: getField('name'),
    age: getField('age'),
    city: getField('city'),
    photoUrl: getField('photoUrl'),
    headlineLine1: getField('headlineLine1'),
    headlineLine2: getField('headlineLine2'),
    headlineLine3: getField('headlineLine3'),
    footerYear: getField('footerYear'),
    intro: getField('intro'),
    point1Title: getField('point1Title'),
    point1Desc: getField('point1Desc'),
    point2Title: getField('point2Title'),
    point2Desc: getField('point2Desc'),
    point3Title: getField('point3Title'),
    point3Desc: getField('point3Desc'),
    processSteps,
    skills: getField('skills'),
    languages: getField('languages'),
    hobbies: getField('hobbies'),
    principles,
    contactHeading: getField('contactHeading'),
    contactEmail: getField('contactEmail'),
    websiteUrl: getField('websiteUrl'),
    linkedinUrl: getField('linkedinUrl'),
    githubUrl: getField('githubUrl'),
    youtubeUrl: getField('youtubeUrl'),
  });
}

// Admin tab switching
document.querySelectorAll('[data-admin-tab]').forEach((tabBtn) => {
  tabBtn.addEventListener('click', () => {
    const targetTab = tabBtn.getAttribute('data-admin-tab');
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      const isSelected = btn === tabBtn;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    });
    document.querySelectorAll('[data-admin-panel]').forEach((panel) => {
      panel.classList.toggle(
        'is-active',
        panel.getAttribute('data-admin-panel') === targetTab
      );
    });
  });
});

// Repeater add buttons
document.getElementById('add-stat-btn')?.addEventListener('click', () => {
  if (draftProfile.stats.length >= 6) {
    setAdminStatus('Maximum 6 stats allowed.', 'error');
    return;
  }
  draftProfile.stats.push({ value: '0', label: 'New Stat' });
  renderRepeaters();
});

document.getElementById('add-experience-btn')?.addEventListener('click', () => {
  if (draftProfile.experiences.length >= 10) {
    setAdminStatus('Maximum 10 experience items allowed.', 'error');
    return;
  }
  draftProfile.experiences.push({
    period: '2026',
    title: 'New Role',
    details: 'What you worked on.',
  });
  renderRepeaters();
});

document.getElementById('add-project-btn')?.addEventListener('click', () => {
  if (draftProfile.projects.length >= 12) {
    setAdminStatus('Maximum 12 projects allowed.', 'error');
    return;
  }
  draftProfile.projects.push({
    meta: 'Web · Project',
    title: 'New Project',
    desc: 'Short description.',
    linkUrl: '',
    linkLabel: 'Visit →',
    highlights: [],
  });
  renderRepeaters();
});

document.getElementById('add-education-btn')?.addEventListener('click', () => {
  if (draftProfile.education.length >= 6) {
    setAdminStatus('Maximum 6 education items allowed.', 'error');
    return;
  }
  draftProfile.education.push({
    period: 'Year',
    course: 'Course Name',
    institution: 'Institution Name',
  });
  renderRepeaters();
});

adminDefaultPhotoBtn?.addEventListener('click', () => {
  if (!adminForm) {
    return;
  }
  const photoInput = adminForm.elements.namedItem('photoUrl');
  if (photoInput instanceof HTMLInputElement) {
    photoInput.value = DEFAULT_PHOTO_URL;
  }
});

adminResetBtn?.addEventListener('click', () => {
  populateAdminForm(createDefaultProfile());
  setAdminStatus('Defaults loaded into form. Click "Save & Publish" to publish.', 'info');
});

adminExportBtn?.addEventListener('click', () => {
  const data = collectAdminFormData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'portfolio-data.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setAdminStatus('Exported portfolio-data.json', 'success');
});

adminImportInput?.addEventListener('change', async () => {
  const file = adminImportInput.files?.[0];
  if (!file) {
    return;
  }
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid JSON structure');
    }
    populateAdminForm(parsed);
    setAdminStatus('Imported JSON into editor. Click "Save & Publish" to save.', 'success');
  } catch {
    setAdminStatus('Could not import JSON file.', 'error');
  } finally {
    adminImportInput.value = '';
  }
});

const isOtpVerifiedFor = (user) =>
  Boolean(user && otpVerifiedUid === user.uid && Date.now() < otpVerifiedExpiresAt);

const setOtpStatus = (message, kind = 'info') => {
  if (!adminOtpStatus) {
    return;
  }
  adminOtpStatus.textContent = message;
  adminOtpStatus.classList.remove('is-error', 'is-success');
  if (kind === 'error') {
    adminOtpStatus.classList.add('is-error');
  } else if (kind === 'success') {
    adminOtpStatus.classList.add('is-success');
  }
};

const clearOtpState = () => {
  otpChallengeToken = '';
  otpChallengeExpiresAt = 0;
  otpVerifiedUid = '';
  otpVerifiedExpiresAt = 0;
  otpCooldownUntil = 0;
  if (otpCooldownTimer) {
    window.clearInterval(otpCooldownTimer);
    otpCooldownTimer = 0;
  }
  if (adminOtpInput) {
    adminOtpInput.value = '';
  }
  if (adminOtpSendBtn) {
    adminOtpSendBtn.disabled = false;
    adminOtpSendBtn.textContent = 'Send 6-Digit OTP';
  }
  setOtpStatus('');
};

const startOtpSendCooldown = (seconds) => {
  otpCooldownUntil = Date.now() + seconds * 1000;
  if (otpCooldownTimer) {
    window.clearInterval(otpCooldownTimer);
  }
  const tick = () => {
    if (!adminOtpSendBtn) {
      return;
    }
    const left = Math.ceil((otpCooldownUntil - Date.now()) / 1000);
    if (left <= 0) {
      window.clearInterval(otpCooldownTimer);
      otpCooldownTimer = 0;
      adminOtpSendBtn.disabled = false;
      adminOtpSendBtn.textContent = otpChallengeToken ? 'Resend 6-Digit OTP' : 'Send 6-Digit OTP';
    } else {
      adminOtpSendBtn.disabled = true;
      adminOtpSendBtn.textContent = `Resend OTP (${left}s)`;
    }
  };
  tick();
  otpCooldownTimer = window.setInterval(tick, 1000);
};

const showGoogleAuthStep = (message, showSignOut = false) => {
  if (adminAuthEyebrow) adminAuthEyebrow.textContent = 'Step 1 of 2 · Owner Verification';
  if (adminAuthTitle) adminAuthTitle.textContent = 'Sign In First';
  if (adminAuthView) adminAuthView.hidden = false;
  if (adminOtpView) adminOtpView.hidden = true;
  if (adminAuthSignOutBtn) adminAuthSignOutBtn.hidden = !showSignOut;
  if (adminAuthMessage && message) {
    adminAuthMessage.textContent = message;
  }
};

const showOtpStep = (user) => {
  if (adminAuthEyebrow) adminAuthEyebrow.textContent = 'Step 2 of 2 · Gmail OTP';
  if (adminAuthTitle) adminAuthTitle.textContent = 'Verify Gmail OTP';
  if (adminAuthView) adminAuthView.hidden = true;
  if (adminOtpView) adminOtpView.hidden = false;
  if (adminOtpMessage) {
    adminOtpMessage.textContent = `Signed in as ${user.email || 'owner'}. Enter the 6-digit OTP sent to your Gmail to open the Admin Panel.`;
  }
};

const sendGmailOtp = async () => {
  if (!currentUser || !currentIsAdmin) {
    return;
  }
  if (Date.now() < otpCooldownUntil) {
    return;
  }

  if (adminOtpSendBtn) {
    adminOtpSendBtn.disabled = true;
    adminOtpSendBtn.textContent = 'Sending OTP...';
  }
  setOtpStatus('Sending 6-digit OTP to your Gmail...', 'info');

  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/otp/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.challengeToken !== 'string') {
      if (adminOtpSendBtn) {
        adminOtpSendBtn.disabled = false;
        adminOtpSendBtn.textContent = 'Send 6-Digit OTP';
      }
      setOtpStatus(
        typeof data.error === 'string' ? data.error : 'Could not send Gmail OTP.',
        'error'
      );
      return;
    }

    otpChallengeToken = data.challengeToken;
    otpChallengeExpiresAt = Date.now() + (Number(data.expiresInSec) || 300) * 1000;
    setOtpStatus(
      `6-digit OTP sent to ${typeof data.maskedEmail === 'string' ? data.maskedEmail : 'your Gmail'}. Check Inbox/Spam.`,
      'success'
    );
    startOtpSendCooldown(30);
    adminOtpInput?.focus();
  } catch {
    if (adminOtpSendBtn) {
      adminOtpSendBtn.disabled = false;
      adminOtpSendBtn.textContent = 'Send 6-Digit OTP';
    }
    setOtpStatus('Network error while requesting OTP. Try again.', 'error');
  }
};

adminOtpInput?.addEventListener('input', () => {
  adminOtpInput.value = adminOtpInput.value.replace(/\D+/g, '').slice(0, 6);
});

adminOtpSendBtn?.addEventListener('click', () => {
  void sendGmailOtp();
});

adminOtpForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentUser || !currentIsAdmin) {
    showGoogleAuthStep(
      'Sign in with your authorized Google account, then verify via 6-digit Gmail OTP.',
      false
    );
    return;
  }

  const otp = adminOtpInput?.value.trim() || '';
  if (!/^\d{6}$/.test(otp)) {
    setOtpStatus('Please enter the 6-digit numeric OTP.', 'error');
    return;
  }
  if (!otpChallengeToken || Date.now() >= otpChallengeExpiresAt) {
    setOtpStatus('Request a 6-digit OTP first before verifying.', 'error');
    return;
  }

  if (adminOtpVerifyBtn) {
    adminOtpVerifyBtn.disabled = true;
    adminOtpVerifyBtn.textContent = 'Verifying...';
  }
  setOtpStatus('Verifying OTP...', 'info');

  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/otp/verify', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        otp,
        challengeToken: otpChallengeToken,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.verified !== true) {
      setOtpStatus(
        typeof data.error === 'string' ? data.error : 'OTP verification failed.',
        'error'
      );
      return;
    }

    otpVerifiedUid = currentUser.uid;
    otpVerifiedExpiresAt = Number(data.expiresAt) || Date.now() + 2 * 60 * 60 * 1000;
    otpChallengeToken = '';
    otpChallengeExpiresAt = 0;
    if (adminOtpInput) {
      adminOtpInput.value = '';
    }
    setOtpStatus('', 'info');
    closeModal(adminAuthModal);
    populateAdminForm(activeProfile);
    setAdminStatus('');
    openModal(adminModal);
  } catch {
    setOtpStatus('Network error while verifying OTP. Try again.', 'error');
  } finally {
    if (adminOtpVerifyBtn) {
      adminOtpVerifyBtn.disabled = false;
      adminOtpVerifyBtn.textContent = 'Verify & Open Admin Panel';
    }
  }
});

const startGoogleAdminSignIn = async () => {
  pendingAdminOpen = true;
  googleProvider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    pendingAdminOpen = false;
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    let message = error instanceof Error ? `Sign-in failed: ${error.message}` : 'Sign-in failed.';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      message =
        'Sign-in was cancelled. Complete Google Sign-In and Gmail OTP to open the Admin Panel.';
    } else if (code === 'auth/popup-blocked') {
      message =
        'Popup was blocked by your browser. Click "Continue with Google" below to sign in first.';
    }
    showGoogleAuthStep(message, false);
    openModal(adminAuthModal);
  }
};

adminSignInBtn?.addEventListener('click', () => {
  void startGoogleAdminSignIn();
});

const handleAdminSignOut = async () => {
  pendingAdminOpen = false;
  clearOtpState();
  closeModal(adminModal);
  await signOut(auth);
};

adminSignOutBtn?.addEventListener('click', () => {
  void handleAdminSignOut();
});

adminAuthSignOutBtn?.addEventListener('click', () => {
  void handleAdminSignOut();
});

adminOtpSignOutBtn?.addEventListener('click', () => {
  void handleAdminSignOut();
});

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (!user) {
    currentIsAdmin = false;
    clearOtpState();
    closeModal(adminModal);
    showGoogleAuthStep(
      'Sign in with your authorized Google account, then verify via 6-digit Gmail OTP.',
      false
    );
    return;
  }

  const allowed = await isAuthorizedAdmin(user);
  if (auth.currentUser?.uid !== user.uid) {
    return;
  }
  currentIsAdmin = allowed;

  if (!allowed) {
    clearOtpState();
    closeModal(adminModal);
    showGoogleAuthStep(
      `Signed in as ${user.email || 'unknown account'}. Admin access is restricted to the portfolio owner.`,
      true
    );
    if (pendingAdminOpen) {
      pendingAdminOpen = false;
      openModal(adminAuthModal);
    }
    return;
  }

  if (adminUserEmailEl) {
    adminUserEmailEl.textContent = `Signed in as ${user.email || user.uid}`;
  }

  if (isOtpVerifiedFor(user)) {
    closeModal(adminAuthModal);
    populateAdminForm(activeProfile);
    setAdminStatus('');
    if (pendingAdminOpen) {
      pendingAdminOpen = false;
      openModal(adminModal);
    }
    return;
  }

  closeModal(adminModal);
  showOtpStep(user);

  if (pendingAdminOpen) {
    pendingAdminOpen = false;
    openModal(adminAuthModal);
    if (!otpChallengeToken || Date.now() >= otpChallengeExpiresAt) {
      void sendGmailOtp();
    }
  }
});

adminForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentUser || !currentIsAdmin || !isOtpVerifiedFor(currentUser)) {
    closeModal(adminModal);
    if (currentUser && currentIsAdmin) {
      showOtpStep(currentUser);
    } else {
      showGoogleAuthStep(
        'Sign in with your authorized Google account, then verify via 6-digit Gmail OTP.',
        Boolean(currentUser)
      );
    }
    openModal(adminAuthModal);
    return;
  }

  const cleaned = collectAdminFormData();
  const payload = {
    ...cleaned,
    updatedBy: currentUser.uid,
    updatedAt: serverTimestamp(),
  };

  if (adminSaveBtn) {
    adminSaveBtn.disabled = true;
    adminSaveBtn.textContent = 'Saving...';
  }
  setAdminStatus('Publishing changes to Firebase...', 'info');

  const path = 'portfolio/main';
  try {
    await setDoc(doc(db, 'portfolio', 'main'), payload);
    renderPortfolioToDOM(cleaned);
    setAdminStatus('Saved & published live!', 'success');
  } catch (error) {
    setAdminStatus('Failed to save changes. Check permissions or fields.', 'error');
    handleFirestoreError(error, OperationType.WRITE, path);
  } finally {
    if (adminSaveBtn) {
      adminSaveBtn.disabled = false;
      adminSaveBtn.textContent = 'Save & Publish';
    }
  }
});

// Open Admin Panel triggers (Footer button, #admin / ?admin=1, Ctrl/Cmd+Shift+A)
const openAdminPanel = (fromDirectClick = false) => {
  if (currentUser && currentIsAdmin && isOtpVerifiedFor(currentUser)) {
    populateAdminForm(activeProfile);
    openModal(adminModal);
    return;
  }

  if (currentUser && currentIsAdmin) {
    showOtpStep(currentUser);
    openModal(adminAuthModal);
    if (fromDirectClick && (!otpChallengeToken || Date.now() >= otpChallengeExpiresAt)) {
      void sendGmailOtp();
    }
    return;
  }

  if (!currentUser && fromDirectClick) {
    void startGoogleAdminSignIn();
    return;
  }

  pendingAdminOpen = true;
  if (currentUser) {
    showGoogleAuthStep(
      `Signed in as ${currentUser.email || 'unknown account'}. Admin access is restricted to the portfolio owner.`,
      true
    );
  } else {
    showGoogleAuthStep(
      'Sign in with your authorized Google account, then verify via 6-digit Gmail OTP.',
      false
    );
  }
  openModal(adminAuthModal);
};

openAdminBtn?.addEventListener('click', () => {
  openAdminPanel(true);
});

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'a') {
    event.preventDefault();
    openAdminPanel(true);
  }
});

if (window.location.hash === '#admin' || new URLSearchParams(window.location.search).has('admin')) {
  openAdminPanel(false);
}
