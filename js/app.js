import { DOMAINS, STUDY_GUIDES, FORMULAS, FLASHCARDS } from './data.js';
import {
  getQuestions, getCustomQuestions, addCustomQuestion, bulkAddQuestions, deleteCustomQuestion,
  loadSharedQuestions, getSharedQuestionsCount,
  getMaterials, addMaterial, deleteMaterial,
  getNotebooks, addNotebook, deleteNotebook,
  getExamHistory, recordExamResult,
  getBookmarks, toggleBookmark,
  getSeenIds, markQuestionsSeen, resetSeenIds,
  getMissedIds, updateMissedStatus,
  getSettings, saveSettings,
  exportAllData, importAllData
} from './storage.js';
import {
  saveResourceFile, getAllResources, getResourceById, deleteResourceFile,
  formatBytes, isAdminPasswordCustom, verifyAdminPassword, setAdminPassword,
  DEFAULT_ADMIN_PASSWORD_HINT
} from './resources.js';
import {
  extractGoogleDriveInfo, isNotebookLmUrl,
  parseQuestionsFromFileText, parseHardCopyTextBlock
} from './drive.js';
import {
  isSpeechSupported, isVoiceRecognitionSupported,
  speakText, stopAllAudio, stopListening, listenForCommand, setupMediaSession
} from './speech.js';

const LETTERS = ['A', 'B', 'C', 'D'];

const state = {
  view: 'dashboard',
  studyTab: 'guides',
  libraryTab: 'resources',
  flashIndex: 0,
  flashFlipped: false,
  exam: null,
  timerHandle: null,
  adminUnlocked: false,
  resourcesCache: [],
  sharedMaterials: [],
  drive: {
    running: false,
    phase: 'idle', // idle | speaking | listening | revealed
    index: 0,
    domain: 'All',
    queue: [],
    selected: null,
    transcript: '',
    autoTimer: null,
    autoAdvance: true,
    retries: 0,
    sessionAnswered: 0,
    sessionCorrect: 0,
    sessionByDomain: {
      People: { correct: 0, total: 0 },
      Process: { correct: 0, total: 0 },
      Business: { correct: 0, total: 0 }
    }
  }
};

let deferredInstallPrompt = null;

// -------------------- Bootstrap --------------------
async function refreshResourcesCache() {
  try {
    state.resourcesCache = await getAllResources();
  } catch {
    state.resourcesCache = [];
  }
}

async function refreshSharedMaterials() {
  try {
    const res = await fetch('./materials/manifest.json', { cache: 'no-cache' });
    if (!res.ok) { state.sharedMaterials = []; return; }
    const data = await res.json();
    state.sharedMaterials = Array.isArray(data) ? data : [];
  } catch {
    state.sharedMaterials = [];
  }
}

function init() {
  applyTheme(getSettings().theme);
  registerServiceWorker();
  setupGlobalListeners();
  updateBankStatus();
  Promise.all([
    refreshResourcesCache(),
    refreshSharedMaterials(),
    loadSharedQuestions()
  ]).then(() => {
    updateBankStatus();
    if (state.view === 'dashboard' || state.view === 'library') render();
  });
  render();
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('install-btn');
    if (btn) btn.classList.remove('hidden');
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
}

function toggleTheme() {
  const next = getSettings().theme === 'light' ? 'dark' : 'light';
  saveSettings({ theme: next });
  applyTheme(next);
}

function setupGlobalListeners() {
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });
  document.querySelectorAll('[data-view-trigger]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.viewTrigger));
  });

  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);
  document.getElementById('theme-toggle-mobile')?.addEventListener('click', toggleTheme);

  document.getElementById('install-btn')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('install-btn')?.classList.add('hidden');
  });

  document.getElementById('modal-root')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-root') closeModal();
  });
}

function navigate(view) {
  if (state.view === 'drive' && view !== 'drive') {
    stopDriveSession();
  }
  state.view = view;
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  render();
  document.getElementById('view-root')?.focus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateBankStatus() {
  const total = getQuestions().length;
  const custom = getCustomQuestions().length;
  const el = document.getElementById('bank-status');
  if (el) el.textContent = `${total} questions (${custom} custom) • Offline ready`;
}

function toast(msg, type = 'info') {
  const box = document.getElementById('toast-container');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function openModal(html) {
  const root = document.getElementById('modal-root');
  const card = document.getElementById('modal-card');
  if (!root || !card) return;
  card.innerHTML = html;
  root.classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-root')?.classList.add('hidden');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function domainBadge(domain) {
  const info = DOMAINS[domain] || DOMAINS.Process;
  return `<span class="badge ${info.color}">${escapeHtml(info.label || domain)}</span>`;
}

function computeStats() {
  const history = getExamHistory();
  const totalExams = history.length;
  let totalCorrect = 0;
  let totalAnswered = 0;
  const perDomain = {
    People: { correct: 0, total: 0 },
    Process: { correct: 0, total: 0 },
    Business: { correct: 0, total: 0 }
  };

  for (const ex of history) {
    totalCorrect += ex.correct || 0;
    totalAnswered += ex.total || 0;
    if (ex.byDomain) {
      for (const k of Object.keys(perDomain)) {
        if (ex.byDomain[k]) {
          perDomain[k].correct += ex.byDomain[k].correct || 0;
          perDomain[k].total += ex.byDomain[k].total || 0;
        }
      }
    }
  }
  const avg = totalAnswered ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
  return { totalExams, totalCorrect, totalAnswered, avg, perDomain, history };
}

// -------------------- Main Render Dispatcher --------------------
function render() {
  const root = document.getElementById('view-root');
  if (!root) return;
  updateBankStatus();

  switch (state.view) {
    case 'dashboard': renderDashboard(root); break;
    case 'study': renderStudyHub(root); break;
    case 'exam': renderExamView(root); break;
    case 'drive': renderDriveMode(root); break;
    case 'library': renderLibrary(root); break;
    case 'analytics': renderAnalytics(root); break;
    default: renderDashboard(root);
  }
}

// -------------------- 1. Dashboard --------------------
function renderDashboard(root) {
  const questions = getQuestions();
  const materials = getMaterials();
  const notebooks = getNotebooks();
  const stats = computeStats();

  const domainCounts = { People: 0, Process: 0, Business: 0 };
  questions.forEach((q) => { if (domainCounts[q.domain] !== undefined) domainCounts[q.domain]++; });

  root.innerHTML = `
    <div class="hero-banner">
      <div>
        <h1>Welcome to Your PMP Command Center</h1>
        <p>Study all three exam domains, run timed mock exams, pull materials from Google Drive &amp; NotebookLM, add hard-copy book questions, and practice hands-free on long drives via Bluetooth.</p>
      </div>
      <div class="hero-actions">
        <button class="btn btn-white" id="dash-start-exam">📝 Start Quick Quiz</button>
        <button class="btn btn-white-outline" id="dash-start-drive">🚗 Launch Drive Mode</button>
      </div>
    </div>

    <div class="grid-4">
      <div class="card-flat">
        <div class="stat-label">Question Bank</div>
        <div class="stat-value">${questions.length}</div>
        <div class="stat-note">${getCustomQuestions().length} custom added</div>
      </div>
      <div class="card-flat">
        <div class="stat-label">Overall Accuracy</div>
        <div class="stat-value">${stats.totalAnswered ? `${stats.avg}%` : '—'}</div>
        <div class="stat-note">${stats.totalExams} session${stats.totalExams === 1 ? '' : 's'} logged</div>
      </div>
      <div class="card-flat">
        <div class="stat-label">Saved Materials</div>
        <div class="stat-value">${materials.length}</div>
        <div class="stat-note">Drive links &amp; notes</div>
      </div>
      <div class="card-flat">
        <div class="stat-label">NotebookLM Hubs</div>
        <div class="stat-value">${notebooks.length}</div>
        <div class="stat-note">Linked study notebooks</div>
      </div>
    </div>

    <h2 class="section-title">Quick Launch</h2>
    <div class="grid-3">
      <div class="card card-clickable" id="ql-study">
        <div style="font-size:1.5rem">📚</div>
        <h3 style="margin:8px 0 4px">Study Hub &amp; Formulas</h3>
        <p class="stat-note">ECO domain summaries, EVM &amp; PERT formula cheat sheet, and flip flashcards.</p>
      </div>
      <div class="card card-clickable" id="ql-drive">
        <div style="font-size:1.5rem">🚗</div>
        <h3 style="margin:8px 0 4px">Hands-Free Drive Mode</h3>
        <p class="stat-note">Bluetooth audio reads questions &amp; A–D options aloud and listens for your spoken answer.</p>
      </div>
      <div class="card card-clickable" id="ql-library">
        <div style="font-size:1.5rem">📁</div>
        <h3 style="margin:8px 0 4px">Supporting Materials</h3>
        <p class="stat-note">Upload, preview &amp; download PDFs, images, and notes, plus add hard-copy book questions.</p>
      </div>
    </div>

    <h2 class="section-title">PMP Exam Domain Breakdown</h2>
    <div class="card">
      <div class="grid-3">
        ${Object.values(DOMAINS).map((d) => {
          const acc = stats.perDomain[d.id]?.total
            ? Math.round((stats.perDomain[d.id].correct / stats.perDomain[d.id].total) * 100)
            : null;
          const barClass = acc === null ? '' : acc >= 75 ? 'success' : acc >= 55 ? 'warning' : 'danger';
          return `
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                ${domainBadge(d.id)}
                <span class="stat-note"><strong>${d.weight}%</strong> of exam</span>
              </div>
              <div style="font-size:0.86rem;margin-bottom:8px;color:var(--text-muted)">${domainCounts[d.id]} questions • ${acc !== null ? `${acc}% accuracy` : 'Not tested yet'}</div>
              <div class="progress-track">
                <div class="progress-fill ${barClass}" style="width:${acc !== null ? acc : 0}%"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  document.getElementById('dash-start-exam').addEventListener('click', () => {
    startExamSession({ domain: 'All', count: Math.min(10, questions.length), mode: 'practice', minutes: 15 });
    navigate('exam');
  });
  document.getElementById('dash-start-drive').addEventListener('click', () => navigate('drive'));
  document.getElementById('ql-study').addEventListener('click', () => navigate('study'));
  document.getElementById('ql-drive').addEventListener('click', () => navigate('drive'));
  document.getElementById('ql-library').addEventListener('click', () => navigate('library'));
}

// -------------------- 2. Study Hub --------------------
function renderStudyHub(root) {
  const materials = getMaterials();
  const fc = FLASHCARDS[state.flashIndex % FLASHCARDS.length];

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Study Hub</h1>
        <p class="page-subtitle">Core PMP concepts, formulas, flashcards, and your saved Google Drive / NotebookLM notes.</p>
      </div>
      <button class="btn btn-primary" id="study-add-btn">➕ Add Material</button>
    </div>

    <div class="tabs">
      <button class="tab-btn ${state.studyTab === 'guides' ? 'active' : ''}" data-stab="guides">Domain Guides</button>
      <button class="tab-btn ${state.studyTab === 'formulas' ? 'active' : ''}" data-stab="formulas">Formulas Cheat Sheet</button>
      <button class="tab-btn ${state.studyTab === 'flashcards' ? 'active' : ''}" data-stab="flashcards">Flashcards (${FLASHCARDS.length})</button>
      <button class="tab-btn ${state.studyTab === 'saved' ? 'active' : ''}" data-stab="saved">My Materials (${materials.length})</button>
    </div>

    <div id="study-tab-body"></div>
  `;

  root.querySelectorAll('[data-stab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studyTab = btn.dataset.stab;
      renderStudyHub(root);
    });
  });

  document.getElementById('study-add-btn').addEventListener('click', () => {
    state.libraryTab = 'resources';
    navigate('library');
  });

  const body = document.getElementById('study-tab-body');

  if (state.studyTab === 'guides') {
    body.innerHTML = `
      <div class="grid-3">
        ${STUDY_GUIDES.map((g) => `
          <div class="card">
            <div style="margin-bottom:10px">${domainBadge(g.domain)}</div>
            <h3 style="margin:0 0 10px">${escapeHtml(g.title)}</h3>
            <ul style="padding-left:18px;margin:0;line-height:1.6;font-size:0.9rem;color:var(--text-muted)">
              ${g.bullets.map((b) => `<li style="margin-bottom:6px">${escapeHtml(b)}</li>`).join('')}
            </ul>
            <button class="btn btn-secondary btn-sm" style="margin-top:14px" data-quiz-domain="${g.domain}">Practice ${g.domain} →</button>
          </div>
        `).join('')}
      </div>
    `;
    body.querySelectorAll('[data-quiz-domain]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.quizDomain;
        startExamSession({ domain: d, count: 10, mode: 'practice', minutes: 15 });
        navigate('exam');
      });
    });
  } else if (state.studyTab === 'formulas') {
    body.innerHTML = `
      <div class="card" style="overflow-x:auto">
        <table class="formula-table">
          <thead>
            <tr><th>Metric</th><th>Formula</th><th>How to Read It</th></tr>
          </thead>
          <tbody>
            ${FORMULAS.map((f) => `
              <tr>
                <td><strong>${escapeHtml(f.name)}</strong></td>
                <td class="formula-code">${escapeHtml(f.formula)}</td>
                <td style="color:var(--text-muted)">${escapeHtml(f.meaning)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (state.studyTab === 'flashcards') {
    body.innerHTML = `
      <div class="card" style="max-width:700px;margin:0 auto">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <span class="badge badge-neutral">Card ${state.flashIndex + 1} of ${FLASHCARDS.length}</span>
          <button class="btn btn-ghost btn-sm" id="fc-speak">🔊 Read Aloud</button>
        </div>
        <div class="flashcard" id="fc-card">
          ${state.flashFlipped
            ? `<div class="badge badge-business" style="margin-bottom:12px">Answer</div><div class="flashcard-def">${escapeHtml(fc.def)}</div>`
            : `<div class="badge badge-people" style="margin-bottom:12px">Tap to Flip</div><div class="flashcard-term">${escapeHtml(fc.term)}</div>`
          }
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:16px;gap:10px">
          <button class="btn btn-secondary" id="fc-prev">← Previous</button>
          <button class="btn btn-primary" id="fc-flip">${state.flashFlipped ? 'Show Term' : 'Show Answer'}</button>
          <button class="btn btn-secondary" id="fc-next">Next →</button>
        </div>
      </div>
    `;
    const flip = () => { state.flashFlipped = !state.flashFlipped; renderStudyHub(root); };
    document.getElementById('fc-card').addEventListener('click', flip);
    document.getElementById('fc-flip').addEventListener('click', flip);
    document.getElementById('fc-prev').addEventListener('click', () => {
      state.flashIndex = (state.flashIndex - 1 + FLASHCARDS.length) % FLASHCARDS.length;
      state.flashFlipped = false;
      renderStudyHub(root);
    });
    document.getElementById('fc-next').addEventListener('click', () => {
      state.flashIndex = (state.flashIndex + 1) % FLASHCARDS.length;
      state.flashFlipped = false;
      renderStudyHub(root);
    });
    document.getElementById('fc-speak').addEventListener('click', () => {
      speakText(state.flashFlipped ? `${fc.term}. ${fc.def}` : fc.term, { rate: getSettings().speechRate });
    });
  } else {
    body.innerHTML = renderMaterialsListHtml(materials);
    bindMaterialActions(body, () => renderStudyHub(root));
  }
}

// -------------------- 3. Exam Simulator --------------------
function startExamSession({ domain = 'All', count = 10, mode = 'practice', minutes = 15, onlyBookmarked = false, poolFilter = 'all' }) {
  stopTimer();
  let pool = getQuestions();
  if (domain !== 'All') {
    pool = pool.filter((q) => q.domain === domain);
  }

  const effectiveFilter = onlyBookmarked ? 'bookmarked' : poolFilter;
  if (effectiveFilter === 'bookmarked') {
    const bm = new Set(getBookmarks());
    pool = pool.filter((q) => bm.has(q.id));
  } else if (effectiveFilter === 'missed') {
    const missed = new Set(getMissedIds());
    pool = pool.filter((q) => missed.has(q.id));
  } else if (effectiveFilter === 'unseen') {
    const seen = new Set(getSeenIds());
    const unseen = pool.filter((q) => !seen.has(q.id));
    if (unseen.length) {
      pool = unseen;
    } else if (pool.length) {
      toast('All questions in this domain have been seen! Resetting to shuffle full bank.', 'info');
    }
  }

  if (!pool.length) {
    toast('No questions match that filter yet.', 'error');
    return false;
  }
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(count, pool.length));
  state.exam = {
    mode, // practice | timed
    domain,
    questions: shuffled,
    currentIndex: 0,
    answers: {},
    flagged: new Set(),
    finished: false,
    secondsLeft: mode === 'timed' ? minutes * 60 : null,
    startedAt: Date.now()
  };

  if (mode === 'timed') {
    state.timerHandle = setInterval(() => {
      if (!state.exam || state.exam.finished) { stopTimer(); return; }
      state.exam.secondsLeft -= 1;
      const el = document.getElementById('exam-timer');
      if (el) el.textContent = formatTime(Math.max(0, state.exam.secondsLeft));
      if (state.exam.secondsLeft <= 0) {
        finishExam();
      }
    }, 1000);
  }
  return true;
}

function stopTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function finishExam() {
  stopTimer();
  if (!state.exam || state.exam.finished) return;
  state.exam.finished = true;

  let correct = 0;
  const correctIds = [];
  const wrongIds = [];
  const seenIds = [];
  const byDomain = {
    People: { correct: 0, total: 0 },
    Process: { correct: 0, total: 0 },
    Business: { correct: 0, total: 0 }
  };

  state.exam.questions.forEach((q, idx) => {
    const picked = state.exam.answers[idx];
    const isRight = picked === q.answer;
    if (picked !== undefined) seenIds.push(q.id);
    if (isRight) {
      correct++;
      correctIds.push(q.id);
    } else if (picked !== undefined) {
      wrongIds.push(q.id);
    }
    if (byDomain[q.domain]) {
      byDomain[q.domain].total++;
      if (isRight) byDomain[q.domain].correct++;
    }
  });

  markQuestionsSeen(seenIds);
  updateMissedStatus(correctIds, wrongIds);

  const total = state.exam.questions.length;
  recordExamResult({
    domain: state.exam.domain,
    mode: state.exam.mode,
    correct,
    total,
    pct: total ? Math.round((correct / total) * 100) : 0,
    byDomain
  });
  render();
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderExamView(root) {
  const allQs = getQuestions();
  const allCount = allQs.length;
  const bmCount = getBookmarks().length;
  const seenSet = new Set(getSeenIds());
  const seenCount = allQs.filter((q) => seenSet.has(q.id)).length;
  const unseenCount = Math.max(0, allCount - seenCount);
  const missedCount = getMissedIds().length;

  if (!state.exam) {
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Exam Simulator</h1>
          <p class="page-subtitle">No-repeat mock exams with countdown timers. Choose a preset or build your own session.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge badge-business">${unseenCount} unseen</span>
          <span class="badge badge-neutral">${seenCount} seen</span>
          ${missedCount ? `<span class="badge badge-danger">${missedCount} missed</span>` : ''}
          ${seenCount ? `<button class="btn btn-ghost btn-sm" id="ex-reset-seen">↻ Reset Seen</button>` : ''}
        </div>
      </div>

      <h3 style="margin:0 0 10px">Timed Mock Exam Presets</h3>
      <div class="grid-4" style="margin-bottom:20px">
        <div class="card card-clickable" data-preset="quick">
          <div class="stat-label">Warm-Up</div>
          <div style="font-size:1.25rem;font-weight:800;margin:4px 0">10 Qs • 12 min</div>
          <div class="stat-note">Practice • instant feedback</div>
        </div>
        <div class="card card-clickable" data-preset="mini40">
          <div class="stat-label">Mini Mock</div>
          <div style="font-size:1.25rem;font-weight:800;margin:4px 0">40 Qs • 60 min</div>
          <div class="stat-note">Timed • unseen priority</div>
        </div>
        <div class="card card-clickable" data-preset="sprint60">
          <div class="stat-label">Sprint Mock</div>
          <div style="font-size:1.25rem;font-weight:800;margin:4px 0">60 Qs • 60 min</div>
          <div class="stat-note">Timed • fast exam pace</div>
        </div>
        <div class="card card-clickable" data-preset="part60">
          <div class="stat-label">PMP Part / Full</div>
          <div style="font-size:1.25rem;font-weight:800;margin:4px 0">60 Qs • 75 min</div>
          <div class="stat-note">Timed • real exam ratio</div>
        </div>
      </div>

      <div class="card" style="max-width:740px">
        <h3 style="margin-top:0">Custom Exam Builder</h3>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="ex-domain">Domain Focus</label>
            <select id="ex-domain" class="select">
              <option value="All">All Domains (${allCount} available)</option>
              <option value="People">People (42% weight)</option>
              <option value="Process">Process (50% weight)</option>
              <option value="Business">Business Environment (8% weight)</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="ex-pool">Question Pool (No-Repeat)</label>
            <select id="ex-pool" class="select">
              <option value="unseen" selected>Unseen Only — No Repeats (${unseenCount})</option>
              <option value="missed">Missed Questions Only (${missedCount})</option>
              <option value="bookmarked">Bookmarked Only (${bmCount})</option>
              <option value="all">All Questions (${allCount})</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="ex-mode">Exam Mode</label>
            <select id="ex-mode" class="select">
              <option value="timed" selected>Timed Mock Exam</option>
              <option value="practice">Practice (instant explanation)</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="ex-count">Number of Questions</label>
            <input id="ex-count" type="number" class="input" min="1" max="500" value="40" />
          </div>
          <div class="form-group">
            <label class="form-label" for="ex-mins">Timer (minutes)</label>
            <input id="ex-mins" type="number" class="input" min="1" max="300" value="60" />
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
          <button class="btn btn-primary btn-lg" id="ex-launch">Start Custom Session</button>
          ${missedCount ? `<button class="btn btn-danger btn-lg" id="ex-missed">Drill Missed (${missedCount})</button>` : ''}
          ${bmCount ? `<button class="btn btn-secondary btn-lg" id="ex-bm">★ Bookmarked (${bmCount})</button>` : ''}
        </div>
      </div>
    `;

    const presets = {
      quick: { domain: 'All', count: 10, mode: 'practice', minutes: 12, poolFilter: 'unseen' },
      mini40: { domain: 'All', count: 40, mode: 'timed', minutes: 60, poolFilter: 'unseen' },
      sprint60: { domain: 'All', count: 60, mode: 'timed', minutes: 60, poolFilter: 'unseen' },
      part60: { domain: 'All', count: 60, mode: 'timed', minutes: 75, poolFilter: 'unseen' }
    };
    root.querySelectorAll('[data-preset]').forEach((card) => {
      card.addEventListener('click', () => {
        const ok = startExamSession(presets[card.dataset.preset]);
        if (ok) render();
      });
    });

    document.getElementById('ex-reset-seen')?.addEventListener('click', () => {
      resetSeenIds();
      toast('Seen history cleared! All questions are unseen again.', 'success');
      render();
    });

    document.getElementById('ex-launch').addEventListener('click', () => {
      const ok = startExamSession({
        domain: document.getElementById('ex-domain').value,
        poolFilter: document.getElementById('ex-pool').value,
        mode: document.getElementById('ex-mode').value,
        count: Math.max(1, Number(document.getElementById('ex-count').value) || 10),
        minutes: Math.max(1, Number(document.getElementById('ex-mins').value) || 60)
      });
      if (ok) render();
    });
    document.getElementById('ex-missed')?.addEventListener('click', () => {
      const ok = startExamSession({ poolFilter: 'missed', count: missedCount, mode: 'practice', minutes: 30 });
      if (ok) render();
    });
    document.getElementById('ex-bm')?.addEventListener('click', () => {
      const ok = startExamSession({ onlyBookmarked: true, count: bmCount, mode: 'practice', minutes: 20 });
      if (ok) render();
    });
    return;
  }

  const ex = state.exam;
  if (ex.finished) {
    const correct = ex.questions.reduce((acc, q, i) => acc + (ex.answers[i] === q.answer ? 1 : 0), 0);
    const pct = Math.round((correct / ex.questions.length) * 100);
    const statusBadge = pct >= 75
      ? '<span class="badge badge-business">Above Target Ready</span>'
      : pct >= 60
        ? '<span class="badge badge-warning">Borderline — Keep Reviewing</span>'
        : '<span class="badge badge-danger">Needs More Focus</span>';

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Session Summary: ${pct}% (${correct}/${ex.questions.length})</h1>
          <div style="margin-top:6px">${statusBadge}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary" id="ex-new">New Exam</button>
          <button class="btn btn-secondary" id="ex-stats">View Analytics</button>
        </div>
      </div>

      <div class="list-stack">
        ${ex.questions.map((q, i) => {
          const picked = ex.answers[i];
          const ok = picked === q.answer;
          return `
            <div class="card-flat">
              <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
                <div><strong>Q${i + 1}.</strong> ${domainBadge(q.domain)}</div>
                <span class="badge ${ok ? 'badge-business' : 'badge-danger'}">${ok ? '✓ Correct' : '✕ Incorrect'}</span>
              </div>
              <div style="font-weight:600;margin-bottom:8px">${escapeHtml(q.stem)}</div>
              <div style="font-size:0.88rem;color:var(--text-muted);margin-bottom:6px">
                Your answer: <strong>${picked !== undefined ? `${LETTERS[picked]}. ${escapeHtml(q.options[picked])}` : 'Skipped'}</strong><br/>
                Correct answer: <strong style="color:var(--success)">${LETTERS[q.answer]}. ${escapeHtml(q.options[q.answer])}</strong>
              </div>
              <div class="explanation-box">${escapeHtml(q.explanation)}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    document.getElementById('ex-new').addEventListener('click', () => { state.exam = null; render(); });
    document.getElementById('ex-stats').addEventListener('click', () => navigate('analytics'));
    return;
  }

  // Active question
  const q = ex.questions[ex.currentIndex];
  const picked = ex.answers[ex.currentIndex];
  const showExp = ex.mode === 'practice' && picked !== undefined;
  const isBm = getBookmarks().includes(q.id);
  const isFlagged = ex.flagged.has(ex.currentIndex);

  root.innerHTML = `
    <div class="exam-topbar">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <strong>Question ${ex.currentIndex + 1} / ${ex.questions.length}</strong>
        ${domainBadge(q.domain)}
        <span class="badge badge-neutral">${escapeHtml(q.topic || '')}</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${ex.mode === 'timed' ? `<span class="timer-pill" id="exam-timer">⏱ ${formatTime(ex.secondsLeft)}</span>` : ''}
        <button class="btn btn-ghost btn-sm" id="ex-speak">🔊 Read</button>
        <button class="btn btn-ghost btn-sm" id="ex-flag">${isFlagged ? '🚩 Flagged' : '🏳 Flag'}</button>
        <button class="btn btn-ghost btn-sm" id="ex-bookmark">${isBm ? '★ Saved' : '☆ Save'}</button>
        <button class="btn btn-danger btn-sm" id="ex-finish">Finish</button>
      </div>
    </div>

    <div class="card">
      <div class="question-stem">${escapeHtml(q.stem)}</div>
      <div class="options-list">
        ${q.options.map((opt, idx) => {
          let cls = 'option-btn';
          if (showExp) {
            if (idx === q.answer) cls += ' correct';
            else if (idx === picked) cls += ' wrong';
          } else if (idx === picked) {
            cls += ' selected';
          }
          return `
            <button class="${cls}" data-opt="${idx}">
              <span class="option-letter">${LETTERS[idx]}</span>
              <span>${escapeHtml(opt)}</span>
            </button>
          `;
        }).join('')}
      </div>

      ${showExp ? `<div class="explanation-box"><strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ''}

      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:20px;gap:10px;flex-wrap:wrap">
        <button class="btn btn-secondary" id="ex-prev" ${ex.currentIndex === 0 ? 'disabled' : ''}>← Previous</button>
        <button class="btn btn-primary" id="ex-next">${ex.currentIndex === ex.questions.length - 1 ? 'Submit Exam ✓' : 'Next Question →'}</button>
      </div>

      <div class="q-nav-grid">
        ${ex.questions.map((_, i) => {
          const classes = ['q-dot'];
          if (i === ex.currentIndex) classes.push('current');
          if (ex.flagged.has(i)) classes.push('flagged');
          else if (ex.answers[i] !== undefined) classes.push('answered');
          return `<button class="${classes.join(' ')}" data-jump="${i}">${i + 1}</button>`;
        }).join('')}
      </div>
    </div>
  `;

  root.querySelectorAll('[data-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ex.answers[ex.currentIndex] = Number(btn.dataset.opt);
      render();
    });
  });
  root.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ex.currentIndex = Number(btn.dataset.jump);
      render();
    });
  });

  document.getElementById('ex-prev').addEventListener('click', () => {
    if (ex.currentIndex > 0) { ex.currentIndex--; render(); }
  });
  document.getElementById('ex-next').addEventListener('click', () => {
    if (ex.currentIndex < ex.questions.length - 1) { ex.currentIndex++; render(); }
    else finishExam();
  });
  document.getElementById('ex-finish').addEventListener('click', () => finishExam());
  document.getElementById('ex-flag').addEventListener('click', () => {
    if (ex.flagged.has(ex.currentIndex)) ex.flagged.delete(ex.currentIndex);
    else ex.flagged.add(ex.currentIndex);
    render();
  });
  document.getElementById('ex-bookmark').addEventListener('click', () => {
    const saved = toggleBookmark(q.id);
    toast(saved ? 'Question bookmarked' : 'Removed from bookmarks', 'success');
    render();
  });
  document.getElementById('ex-speak').addEventListener('click', () => {
    const text = `${q.stem}. ` + q.options.map((o, i) => `Option ${LETTERS[i]}: ${o}.`).join(' ');
    speakText(text, { rate: getSettings().speechRate });
  });
}

// -------------------- 4. Hands-Free Bluetooth Drive Mode --------------------
function ensureDriveQueue() {
  if (!state.drive.queue.length) {
    let pool = getQuestions();
    if (state.drive.domain !== 'All') pool = pool.filter((q) => q.domain === state.drive.domain);
    const seen = new Set(getSeenIds());
    const unseen = pool.filter((q) => !seen.has(q.id));
    const source = unseen.length ? unseen : pool;
    state.drive.queue = [...source].sort(() => Math.random() - 0.5);
    state.drive.index = 0;
  }
}

function saveDriveSessionToHistory() {
  if (!state.drive.sessionAnswered) return;
  const total = state.drive.sessionAnswered;
  const correct = state.drive.sessionCorrect;
  recordExamResult({
    domain: `${state.drive.domain} (Drive Mode)`,
    mode: 'drive',
    correct,
    total,
    pct: total ? Math.round((correct / total) * 100) : 0,
    byDomain: state.drive.sessionByDomain
  });
  state.drive.sessionAnswered = 0;
  state.drive.sessionCorrect = 0;
  state.drive.sessionByDomain = {
    People: { correct: 0, total: 0 },
    Process: { correct: 0, total: 0 },
    Business: { correct: 0, total: 0 }
  };
}

function stopDriveSession({ save = false } = {}) {
  state.drive.running = false;
  state.drive.phase = 'idle';
  state.drive.retries = 0;
  if (state.drive.autoTimer) {
    clearTimeout(state.drive.autoTimer);
    state.drive.autoTimer = null;
  }
  stopAllAudio();
  if (save) {
    saveDriveSessionToHistory();
    toast('Drive Mode session saved to Analytics!', 'success');
  }
}

async function runDriveQuestion() {
  ensureDriveQueue();
  if (!state.drive.queue.length) return;
  const q = state.drive.queue[state.drive.index % state.drive.queue.length];
  state.drive.running = true;
  state.drive.selected = null;
  state.drive.transcript = '';
  state.drive.retries = 0;
  state.drive.phase = 'speaking';
  if (state.drive.autoTimer) { clearTimeout(state.drive.autoTimer); state.drive.autoTimer = null; }

  setupMediaSession({
    title: `PMP Q${(state.drive.index % state.drive.queue.length) + 1}: ${q.topic}`,
    subtitle: `${q.domain} Domain • Bluetooth Drive Mode`,
    onPlayPause: () => {
      if (state.drive.running) { stopDriveSession({ save: true }); render(); }
      else { runDriveQuestion(); }
    },
    onPrev: () => runDriveQuestion(),
    onNext: () => nextDriveQuestion()
  });

  if (state.view === 'drive') render();

  const settings = getSettings();
  const speechBody = `Question ${state.drive.sessionAnswered + 1}. ${q.stem}. `
    + q.options.map((o, i) => `${LETTERS[i]}. ${o}.`).join(' ')
    + (isVoiceRecognitionSupported() ? ' Say A, B, C, D, or Repeat.' : '');

  await speakText(speechBody, { rate: settings.speechRate });

  if (!state.drive.running) return;

  if (isVoiceRecognitionSupported()) {
    startDriveListen();
  } else {
    state.drive.phase = 'idle';
    if (state.view === 'drive') render();
    state.drive.autoTimer = setTimeout(() => {
      if (state.drive.running && state.drive.selected === null) revealDriveAnswer(null);
    }, settings.driveAutoAdvanceSec * 1000);
  }
}

function startDriveListen() {
  state.drive.phase = 'listening';
  if (state.view === 'drive') render();
  listenForCommand({
    onTranscript: (t) => {
      state.drive.transcript = t;
      if (state.view === 'drive') render();
    },
    onCommand: async (cmd) => {
      if (cmd.type === 'answer') {
        revealDriveAnswer(cmd.index);
      } else if (cmd.type === 'repeat') {
        runDriveQuestion();
      } else if (cmd.type === 'next') {
        nextDriveQuestion();
      } else if (cmd.type === 'reveal') {
        revealDriveAnswer(null);
      } else if (cmd.type === 'score') {
        const a = state.drive.sessionAnswered;
        const c = state.drive.sessionCorrect;
        const pct = a ? Math.round((c / a) * 100) : 0;
        await speakText(
          a ? `You have answered ${a} question${a === 1 ? '' : 's'}, with ${c} correct, ${pct} percent. Say A, B, C, D, or Repeat.`
            : 'No answers saved yet in this drive session. Say A, B, C, D, or Repeat.',
          { rate: getSettings().speechRate }
        );
        if (state.drive.running) startDriveListen();
      } else if (cmd.type === 'stop') {
        const a = state.drive.sessionAnswered;
        const c = state.drive.sessionCorrect;
        stopDriveSession({ save: true });
        render();
        if (a) {
          speakText(`Session saved. You got ${c} out of ${a} correct. Drive safely!`, { rate: getSettings().speechRate });
        }
      }
    },
    onEnd: async (reason) => {
      if (reason === 'handled' || !state.drive.running || state.drive.phase !== 'listening') return;
      if (reason === 'not-allowed' || reason === 'service-not-allowed') {
        state.drive.phase = 'idle';
        toast('Microphone permission denied. Tap Voice Answer or allow mic access.', 'error');
        if (state.view === 'drive') render();
        return;
      }
      if (state.drive.retries < 2) {
        state.drive.retries += 1;
        state.drive.phase = 'speaking';
        if (state.view === 'drive') render();
        await speakText("Didn't catch that. Say A, B, C, D, Repeat, or Next.", { rate: getSettings().speechRate });
        if (state.drive.running) startDriveListen();
      } else {
        state.drive.phase = 'idle';
        if (state.view === 'drive') render();
      }
    }
  });
}

async function revealDriveAnswer(pickedIndex) {
  stopListening();
  if (state.drive.autoTimer) { clearTimeout(state.drive.autoTimer); state.drive.autoTimer = null; }
  const q = state.drive.queue[state.drive.index % state.drive.queue.length];
  state.drive.selected = pickedIndex;
  state.drive.phase = 'revealed';

  let prefix = '';
  if (pickedIndex === null) {
    prefix = `The correct answer is ${LETTERS[q.answer]}. `;
  } else {
    state.drive.sessionAnswered += 1;
    if (state.drive.sessionByDomain[q.domain]) {
      state.drive.sessionByDomain[q.domain].total += 1;
    }
    markQuestionsSeen([q.id]);
    if (pickedIndex === q.answer) {
      state.drive.sessionCorrect += 1;
      if (state.drive.sessionByDomain[q.domain]) {
        state.drive.sessionByDomain[q.domain].correct += 1;
      }
      updateMissedStatus([q.id], []);
      prefix = `Answer ${LETTERS[pickedIndex]} saved. Correct! `;
    } else {
      updateMissedStatus([], [q.id]);
      prefix = `Answer ${LETTERS[pickedIndex]} saved. Incorrect. The correct answer is ${LETTERS[q.answer]}. `;
    }
  }

  if (state.view === 'drive') render();

  await speakText(`${prefix}${q.explanation}`, { rate: getSettings().speechRate });

  // Continuous eyes-free loop: automatically move to next question!
  if (state.drive.running && state.drive.autoAdvance) {
    state.drive.autoTimer = setTimeout(() => {
      if (state.drive.running) nextDriveQuestion();
    }, 1200);
  }
}

function nextDriveQuestion() {
  if (state.drive.autoTimer) { clearTimeout(state.drive.autoTimer); state.drive.autoTimer = null; }
  ensureDriveQueue();
  state.drive.index = (state.drive.index + 1) % state.drive.queue.length;
  runDriveQuestion();
}

function renderDriveMode(root) {
  ensureDriveQueue();
  const q = state.drive.queue[state.drive.index % state.drive.queue.length];
  const settings = getSettings();
  const ttsOk = isSpeechSupported();
  const micOk = isVoiceRecognitionSupported();

  const statusText = state.drive.phase === 'speaking'
    ? 'Speaking over audio…'
    : state.drive.phase === 'listening'
      ? 'Listening for A / B / C / D / Repeat / Next…'
      : state.drive.phase === 'revealed'
        ? 'Answer revealed'
        : 'Ready for hands-free session';

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Hands-Free Drive Mode</h1>
        <p class="page-subtitle">Pairs with your car Bluetooth speaker &amp; steering-wheel buttons (Play/Pause, Previous = Repeat, Next = Skip).</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <select id="drive-domain" class="select" style="width:auto">
          <option value="All" ${state.drive.domain === 'All' ? 'selected' : ''}>All Domains</option>
          <option value="People" ${state.drive.domain === 'People' ? 'selected' : ''}>People</option>
          <option value="Process" ${state.drive.domain === 'Process' ? 'selected' : ''}>Process</option>
          <option value="Business" ${state.drive.domain === 'Business' ? 'selected' : ''}>Business</option>
        </select>
        <label style="font-size:0.84rem;color:var(--text-muted);display:flex;align-items:center;gap:6px">
          Speed
          <input type="range" id="drive-rate" min="0.75" max="1.35" step="0.05" value="${settings.speechRate}" />
        </label>
      </div>
    </div>

    ${!ttsOk ? `<div class="callout callout-warning">Your browser does not support Web Speech synthesis. Open this app in Chrome, Edge, or Safari for Bluetooth audio playback.</div>` : ''}

    <div class="drive-shell">
      <div class="drive-status-bar">
        <div style="display:flex;align-items:center;font-weight:700">
          <span class="pulse-dot ${state.drive.phase === 'speaking' ? 'speaking' : state.drive.phase === 'listening' ? 'listening' : ''}"></span>
          <span>${statusText}</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge badge-business">Score: ${state.drive.sessionCorrect}/${state.drive.sessionAnswered}</span>
          <span class="badge badge-neutral">Q${(state.drive.index % state.drive.queue.length) + 1} / ${state.drive.queue.length}</span>
          ${domainBadge(q.domain)}
        </div>
      </div>

      <div class="drive-question-text">${escapeHtml(q.stem)}</div>

      <div class="drive-options-grid">
        ${q.options.map((o, i) => {
          let cls = 'drive-option-big';
          if (state.drive.phase === 'revealed') {
            if (i === q.answer) cls += ' correct';
            else if (i === state.drive.selected) cls += ' wrong';
          }
          return `<button class="${cls}" data-dopt="${i}"><strong>${LETTERS[i]}.</strong> ${escapeHtml(o)}</button>`;
        }).join('')}
      </div>

      ${state.drive.phase === 'revealed'
        ? `<div class="explanation-box" style="margin-bottom:18px;color:#f8fafc"><strong>Correct: ${LETTERS[q.answer]}.</strong> ${escapeHtml(q.explanation)}</div>`
        : ''
      }

      <div class="drive-controls">
        <button class="drive-btn-huge primary" id="drv-play">
          <span class="emoji">${state.drive.running ? '🔁' : '▶️'}</span>
          <span>${state.drive.running ? 'Repeat Q' : 'Start Audio'}</span>
        </button>
        <button class="drive-btn-huge mic" id="drv-mic" ${!micOk ? 'disabled' : ''}>
          <span class="emoji">🎙️</span>
          <span>${micOk ? 'Voice Answer' : 'No Mic API'}</span>
        </button>
        <button class="drive-btn-huge" id="drv-reveal">
          <span class="emoji">💡</span>
          <span>Reveal Ans</span>
        </button>
        <button class="drive-btn-huge" id="drv-next">
          <span class="emoji">⏭️</span>
          <span>Next Q</span>
        </button>
      </div>

      ${state.drive.running ? `<button class="drive-btn-huge stop" id="drv-stop" style="width:100%;margin-top:12px;min-height:58px;flex-direction:row"><span class="emoji">⏹️</span><span>Stop &amp; Save Session</span></button>` : ''}

      <div class="drive-transcript">
        <strong>Voice / Status Log:</strong>
        ${state.drive.transcript ? `Heard: "${escapeHtml(state.drive.transcript)}"` : 'Say "A", "B", "C", "D", "Repeat", "Score", "Next", or "Stop". Answers save automatically and advance to the next question.'}
      </div>
    </div>

    <div class="callout" style="margin-top:16px">
      <strong>Tip for Long Drives &amp; Android Auto:</strong> Connect your phone to your car via Bluetooth before driving. Keep the screen mounted and locked out of distraction—steering-wheel <strong>Next</strong> skips to the next question and <strong>Previous</strong> repeats the current question. (Native Android Auto dashboard UI is planned for Phase 3.)
    </div>
  `;

  document.getElementById('drive-domain').addEventListener('change', (e) => {
    state.drive.domain = e.target.value;
    state.drive.queue = [];
    state.drive.index = 0;
    stopDriveSession();
    render();
  });
  document.getElementById('drive-rate').addEventListener('change', (e) => {
    saveSettings({ speechRate: Number(e.target.value) });
  });
  document.getElementById('drv-play').addEventListener('click', () => runDriveQuestion());
  document.getElementById('drv-mic').addEventListener('click', () => {
    state.drive.running = true;
    startDriveListen();
  });
  document.getElementById('drv-reveal').addEventListener('click', () => revealDriveAnswer(null));
  document.getElementById('drv-next').addEventListener('click', () => nextDriveQuestion());
  document.getElementById('drv-stop')?.addEventListener('click', () => { stopDriveSession({ save: true }); render(); });

  root.querySelectorAll('[data-dopt]').forEach((btn) => {
    btn.addEventListener('click', () => revealDriveAnswer(Number(btn.dataset.dopt)));
  });
}

// -------------------- 5. Google Drive, NotebookLM & Hard-Copy Import --------------------
function renderLibrary(root) {
  const materials = getMaterials();
  const notebooks = getNotebooks();
  const customQs = getCustomQuestions();

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Supporting Materials</h1>
        <p class="page-subtitle">Store and preview your PMP PDFs, images, and notes in one place—plus add hard-copy practice questions.</p>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${state.libraryTab === 'resources' ? 'active' : ''}" data-ltab="resources">📁 PDFs &amp; Files (${state.sharedMaterials.length + state.resourcesCache.length})</button>
      <button class="tab-btn ${state.libraryTab === 'hardcopy' ? 'active' : ''}" data-ltab="hardcopy">📷 Hard-Copy Qs (${customQs.length})</button>
      <button class="tab-btn ${state.libraryTab === 'bulk' ? 'active' : ''}" data-ltab="bulk">📦 CSV / JSON / Backup</button>
    </div>

    <div id="lib-body"></div>
  `;

  root.querySelectorAll('[data-ltab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.libraryTab = btn.dataset.ltab;
      renderLibrary(root);
    });
  });

  const body = document.getElementById('lib-body');

  if (state.libraryTab === 'resources') {
    renderResourcesTab(body, root);
    return;
  }

  if (state.libraryTab === 'hardcopy') {
    body.innerHTML = `
      <div class="callout callout-success">
        <strong>Best workflow for Hard-Copy Questions:</strong> On your phone, snap a page with <strong>Google Lens / Live Text</strong> to copy the text, paste it below, and click <strong>Auto-Parse</strong> — it fills the question, A–D options, answer, and explanation automatically! You can also attach a photo for side-by-side reference while typing.
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 style="margin-top:0">1. Snap Photo or Paste Scanned Text</h3>
          <div class="form-group">
            <label class="form-label">Reference Photo (Camera / Image)</label>
            <input type="file" id="hc-photo" accept="image/*" capture="environment" class="input" />
            <img id="hc-preview" class="photo-preview hidden" alt="Scanned page preview" />
          </div>
          <div class="form-group">
            <label class="form-label">Paste Scanned Question Text</label>
            <textarea id="hc-raw" class="textarea" style="min-height:145px" placeholder="Two team members disagree on a schedule...&#10;A. Escalate immediately&#10;B. Facilitate a collaborative discussion&#10;C. Delay the project&#10;D. Ignore the conflict&#10;Answer: B&#10;Explanation: Servant leaders collaborate first."></textarea>
          </div>
          <button class="btn btn-secondary" id="hc-parse">✨ Auto-Parse Into Form →</button>
        </div>

        <div class="card">
          <h3 style="margin-top:0">2. Review &amp; Save Question</h3>
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Domain</label>
              <select id="q-domain" class="select">
                <option value="People">People</option>
                <option value="Process" selected>Process</option>
                <option value="Business">Business Environment</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Topic</label>
              <input id="q-topic" class="input" placeholder="e.g., Risk, Agile, EVM" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Question Stem</label>
            <textarea id="q-stem" class="textarea" style="min-height:74px" placeholder="Enter the question…"></textarea>
          </div>
          <div class="form-grid">
            <input id="q-opt-0" class="input" placeholder="Option A" />
            <input id="q-opt-1" class="input" placeholder="Option B" />
            <input id="q-opt-2" class="input" placeholder="Option C" />
            <input id="q-opt-3" class="input" placeholder="Option D" />
          </div>
          <div class="form-grid" style="margin-top:10px">
            <div class="form-group">
              <label class="form-label">Correct Answer</label>
              <select id="q-ans" class="select">
                <option value="0">A</option>
                <option value="1">B</option>
                <option value="2">C</option>
                <option value="3">D</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Explanation</label>
              <input id="q-exp" class="input" placeholder="Why this answer is best" />
            </div>
          </div>
          <button class="btn btn-primary" id="q-save">➕ Add to Question Bank</button>
        </div>
      </div>

      <h3 class="section-title">Your Custom Questions (${customQs.length})</h3>
      ${customQs.length ? `
        <div class="list-stack">
          ${customQs.map((q) => `
            <div class="list-row">
              <div style="flex:1;min-width:220px">
                <div>${domainBadge(q.domain)} <strong>${escapeHtml(q.stem)}</strong></div>
                <div class="list-row-meta">Correct: ${LETTERS[q.answer]} • ${escapeHtml(q.topic || 'Custom')}</div>
              </div>
              <button class="btn btn-ghost btn-sm" data-del-q="${q.id}">Delete</button>
            </div>
          `).join('')}
        </div>
      ` : `<div class="card-flat stat-note">No custom questions yet. Paste or type one above and it will immediately appear in Exam Simulator and Drive Mode.</div>`}
    `;

    document.getElementById('hc-photo').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const img = document.getElementById('hc-preview');
      img.src = URL.createObjectURL(file);
      img.classList.remove('hidden');
    });

    document.getElementById('hc-parse').addEventListener('click', () => {
      const parsed = parseHardCopyTextBlock(document.getElementById('hc-raw').value);
      if (!parsed) {
        toast('Could not detect A/B/C/D lines. Check formatting and try again.', 'error');
        return;
      }
      document.getElementById('q-stem').value = parsed.stem;
      parsed.options.forEach((o, i) => {
        const el = document.getElementById(`q-opt-${i}`);
        if (el) el.value = o;
      });
      document.getElementById('q-ans').value = String(parsed.answer);
      document.getElementById('q-exp').value = parsed.explanation;
      toast('Parsed! Review and click Add to Question Bank.', 'success');
    });

    document.getElementById('q-save').addEventListener('click', () => {
      const stem = document.getElementById('q-stem').value.trim();
      const options = [0, 1, 2, 3].map((i) => document.getElementById(`q-opt-${i}`).value.trim()).filter(Boolean);
      if (!stem || options.length < 2) {
        toast('Please enter a question and at least 2 options.', 'error');
        return;
      }
      addCustomQuestion({
        domain: document.getElementById('q-domain').value,
        topic: document.getElementById('q-topic').value.trim() || 'Hard-Copy Book',
        stem,
        options,
        answer: Math.min(Number(document.getElementById('q-ans').value), options.length - 1),
        explanation: document.getElementById('q-exp').value.trim() || 'Added from hard-copy practice book.'
      });
      toast('Question added to your bank & Drive Mode!', 'success');
      renderLibrary(root);
    });

    body.querySelectorAll('[data-del-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteCustomQuestion(btn.dataset.delQ);
        renderLibrary(root);
      });
    });
  } else {
    body.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <h3 style="margin-top:0">Import Questions (CSV or JSON)</h3>
          <p class="stat-note">CSV columns: <code>domain,topic,stem,optionA,optionB,optionC,optionD,answer,explanation</code></p>
          <input type="file" id="bulk-file" accept=".csv,.json,.txt" class="input" style="margin:12px 0" />
          <button class="btn btn-primary" id="bulk-import">Import File</button>
        </div>

        <div class="card">
          <h3 style="margin-top:0">Full Backup &amp; Restore</h3>
          <p class="stat-note">Export all your custom questions, Google Drive links, NotebookLM hubs, and exam history as JSON to move between laptop and phone.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
            <button class="btn btn-secondary" id="backup-export">⬇️ Download Backup</button>
            <label class="btn btn-ghost" style="cursor:pointer">
              ⬆️ Restore Backup
              <input type="file" id="backup-import" accept=".json" class="hidden" />
            </label>
          </div>
        </div>
      </div>
    `;

    document.getElementById('bulk-import').addEventListener('click', async () => {
      const file = document.getElementById('bulk-file').files?.[0];
      if (!file) { toast('Choose a CSV or JSON file first.', 'error'); return; }
      try {
        const text = await file.text();
        const items = parseQuestionsFromFileText(text, file.name);
        if (!items.length) { toast('No valid questions found in that file.', 'error'); return; }
        const n = bulkAddQuestions(items);
        toast(`Imported ${n} questions!`, 'success');
        updateBankStatus();
      } catch (err) {
        toast(`Import failed: ${err.message}`, 'error');
      }
    });

    document.getElementById('backup-export').addEventListener('click', () => {
      const blob = new Blob([exportAllData()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pmp-prep-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('Backup downloaded!', 'success');
    });

    document.getElementById('backup-import').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        importAllData(await file.text());
        toast('Backup restored!', 'success');
        renderLibrary(root);
      } catch {
        toast('Invalid backup file.', 'error');
      }
    });
  }
}

function renderResourcesTab(body, root) {
  const items = state.resourcesCache;
  const unlocked = state.adminUnlocked;
  const isCustomPw = isAdminPasswordCustom();

  body.innerHTML = `
    <div class="card" style="margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <h3 style="margin:0">Study Resources Vault</h3>
          <span class="admin-badge ${unlocked ? 'unlocked' : 'locked'}">${unlocked ? '🔓 Admin Mode Unlocked' : '🔒 Read-Only (View Mode)'}</span>
        </div>
        <p class="stat-note" style="margin:6px 0 0">Drop PDFs, images, slides, and notes directly inside the app—no Google Drive API setup required. Anyone can preview or download; only Admin can upload or delete.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${unlocked
          ? `<button class="btn btn-secondary btn-sm" id="res-change-pw">🔑 Change Password</button>
             <button class="btn btn-ghost btn-sm" id="res-lock">🔒 Lock Admin</button>`
          : `<button class="btn btn-primary btn-sm" id="res-unlock">🔐 Admin Unlock</button>`
        }
      </div>
    </div>

    ${unlocked ? `
      <div class="grid-2" style="margin-bottom:18px">
        <div class="card">
          <div id="res-dropzone-notes" class="dropzone" tabindex="0" role="button" aria-label="Drag and drop study notes here">
            <div class="dropzone-icon">📘</div>
            <div class="dropzone-title">Notes</div>
            <div class="dropzone-sub">Drag &amp; drop study notes, PMBOK PDFs, slides, or images here (or click to browse)</div>
            <input type="file" id="res-file-notes" multiple accept=".pdf,image/*,.txt,.md,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv" class="hidden" />
          </div>
        </div>
        <div class="card">
          <div id="res-dropzone-questions" class="dropzone" tabindex="0" role="button" aria-label="Drag and drop question files here">
            <div class="dropzone-icon">❓</div>
            <div class="dropzone-title">Questions</div>
            <div class="dropzone-sub">Drag &amp; drop quiz PDFs, mock exam sheets, or question files here (or click to browse)</div>
            <input type="file" id="res-file-questions" multiple accept=".pdf,image/*,.txt,.md,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.json" class="hidden" />
          </div>
        </div>
      </div>
    ` : `
      <div class="callout" style="margin-bottom:16px">
        Viewing as a student/friend. Click <strong>Admin Unlock</strong> above to drag-and-drop new <strong>Notes</strong> or <strong>Questions</strong> files, or delete files.${!isCustomPw ? ` (Initial password: <code>${DEFAULT_ADMIN_PASSWORD_HINT}</code> — change it once unlocked.)` : ''}
      </div>
    `}

    ${state.sharedMaterials.length ? `
      <h3 style="margin:0 0 10px">Shared Library from GitHub (${state.sharedMaterials.length})</h3>
      <div class="list-stack" style="margin-bottom:18px">
        ${state.sharedMaterials.map((s, idx) => {
          const isPdf = s.mimeType === 'application/pdf' || /\.pdf$/i.test(s.fileName || '');
          const isImg = (s.mimeType || '').startsWith('image/');
          const icon = isPdf ? '📄' : isImg ? '🖼️' : '📎';
          return `
            <div class="list-row">
              <div style="flex:1;min-width:220px">
                <div>${icon} ${domainBadge(s.domain || 'Process')} <strong>${escapeHtml(s.title)}</strong> <span class="badge badge-business">Shared</span></div>
                <div class="list-row-meta">${escapeHtml(s.fileName || '')}${s.size ? ` • ${formatBytes(s.size)}` : ''}</div>
              </div>
              <div class="row-actions">
                ${(isPdf || isImg) ? `<button class="btn btn-primary btn-sm" data-shared-preview="${idx}">Preview</button>` : ''}
                <a class="btn btn-secondary btn-sm" href="${escapeHtml(s.url)}" download="${escapeHtml(s.fileName || '')}">Download</a>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}

    ${(() => {
      const noteItems = items.filter((r) => r.category !== 'questions');
      const qItems = items.filter((r) => r.category === 'questions');
      const renderGroup = (title, icon, list, emptyMsg) => `
        <h3 style="margin:14px 0 10px">${icon} ${title} (${list.length})</h3>
        ${list.length ? `
          <div class="list-stack" style="margin-bottom:14px">
            ${list.map((r) => {
              const isPdf = r.mimeType === 'application/pdf' || /\.pdf$/i.test(r.fileName);
              const isImg = (r.mimeType || '').startsWith('image/');
              const fIcon = isPdf ? '📄' : isImg ? '🖼️' : '📎';
              return `
                <div class="list-row">
                  <div style="flex:1;min-width:220px">
                    <div>${fIcon} <strong>${escapeHtml(r.title)}</strong></div>
                    <div class="list-row-meta">${escapeHtml(r.fileName)} • ${formatBytes(r.size)}</div>
                  </div>
                  <div class="row-actions">
                    ${(isPdf || isImg) ? `<button class="btn btn-primary btn-sm" data-res-preview="${r.id}">Preview</button>` : ''}
                    <button class="btn btn-secondary btn-sm" data-res-download="${r.id}">Download</button>
                    ${unlocked ? `<button class="btn btn-ghost btn-sm" data-res-del="${r.id}">Delete</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : `<div class="card-flat stat-note" style="margin-bottom:14px">${emptyMsg}</div>`}
      `;
      return renderGroup('Notes', '📘', noteItems, unlocked ? 'No notes uploaded yet. Drag & drop files into the Notes box above.' : 'No notes uploaded yet.')
           + renderGroup('Questions', '❓', qItems, unlocked ? 'No question files uploaded yet. Drag & drop files into the Questions box above.' : 'No question files uploaded yet.');
    })()}

    <h3 style="margin:14px 0 10px">🌐 Free External Practice Resources</h3>
    <div class="list-stack" style="margin-bottom:14px">
      <div class="list-row">
        <div style="flex:1;min-width:220px">
          <div>🔗 <span class="badge badge-business">Free</span> <strong>Oliver F. Lehmann — Free PMP Practice Questions</strong></div>
          <div class="list-row-meta">Online self-assessment test and free downloadable PDF question sets by Oliver F. Lehmann (Project Business Training) • oliverlehmann.com</div>
        </div>
        <div class="row-actions">
          <a class="btn btn-primary btn-sm" href="https://oliverlehmann.com/free/free-pmp-practice-questions/" target="_blank" rel="noopener noreferrer">Open Site ↗</a>
        </div>
      </div>
    </div>

    <div class="callout callout-warning" style="margin-top:16px">
      <strong>Storage note for sharing:</strong> Right now uploaded files are stored locally inside this browser (IndexedDB), which supports large PDFs and images offline with zero API setup. If you later host this app online and want every friend to automatically see the exact same uploaded PDFs on their own phones, we can connect a shared cloud bucket (like Firebase Storage) in Phase 2.
    </div>
  `;

  document.getElementById('res-unlock')?.addEventListener('click', () => openAdminUnlockModal(() => renderLibrary(root)));
  document.getElementById('res-lock')?.addEventListener('click', () => {
    state.adminUnlocked = false;
    toast('Admin mode locked (Read-Only).', 'info');
    renderLibrary(root);
  });
  document.getElementById('res-change-pw')?.addEventListener('click', () => openChangePasswordModal());

  // Drag & drop upload handlers (Notes & Questions)
  if (unlocked) {
    const wireDropzone = (dzId, inputId, category, label) => {
      const dz = document.getElementById(dzId);
      const fileInput = document.getElementById(inputId);
      if (!dz || !fileInput) return;

      const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        let count = 0;
        for (const file of files) {
          try {
            await saveResourceFile({
              file,
              title: file.name.replace(/\.[^.]+$/, ''),
              category
            });
            count++;
          } catch (err) {
            toast(`Failed to save ${file.name}: ${err.message}`, 'error');
          }
        }
        if (count) {
          await refreshResourcesCache();
          toast(`Uploaded ${count} file${count === 1 ? '' : 's'} to ${label}!`, 'success');
          renderLibrary(root);
        }
      };

      dz.addEventListener('click', () => fileInput.click());
      dz.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
      });
      fileInput.addEventListener('change', (e) => handleFiles(e.target.files));
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        handleFiles(e.dataTransfer?.files);
      });
    };

    wireDropzone('res-dropzone-notes', 'res-file-notes', 'notes', 'Notes');
    wireDropzone('res-dropzone-questions', 'res-file-questions', 'questions', 'Questions');
  }

  // Shared GitHub library previews
  body.querySelectorAll('[data-shared-preview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = state.sharedMaterials[Number(btn.dataset.sharedPreview)];
      if (!s) return;
      const isImg = (s.mimeType || '').startsWith('image/');
      openModal(`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;flex-wrap:wrap">
          <h3 style="margin:0">${escapeHtml(s.title)}</h3>
          <div style="display:flex;gap:8px">
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(s.url)}" download="${escapeHtml(s.fileName || '')}">Download</a>
            <button class="btn btn-ghost btn-sm" id="mod-close">Close</button>
          </div>
        </div>
        ${isImg
          ? `<img src="${escapeHtml(s.url)}" alt="${escapeHtml(s.title)}" style="max-width:100%;max-height:72vh;display:block;margin:0 auto;border-radius:10px" />`
          : `<iframe src="${escapeHtml(s.url)}" style="width:100%;height:72vh;border:1px solid var(--border);border-radius:10px;background:#fff"></iframe>`
        }
      `);
      document.getElementById('mod-close').addEventListener('click', closeModal);
    });
  });

  // Preview, Download, Delete actions
  body.querySelectorAll('[data-res-preview]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const rec = await getResourceById(btn.dataset.resPreview);
      if (!rec?.blob) return;
      const blobUrl = URL.createObjectURL(rec.blob);
      const isImg = (rec.mimeType || '').startsWith('image/');
      openModal(`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;flex-wrap:wrap">
          <h3 style="margin:0">${escapeHtml(rec.title)}</h3>
          <div style="display:flex;gap:8px">
            <a class="btn btn-secondary btn-sm" href="${blobUrl}" download="${escapeHtml(rec.fileName)}">Download</a>
            <button class="btn btn-ghost btn-sm" id="mod-close">Close</button>
          </div>
        </div>
        ${isImg
          ? `<img src="${blobUrl}" alt="${escapeHtml(rec.title)}" style="max-width:100%;max-height:72vh;display:block;margin:0 auto;border-radius:10px" />`
          : `<iframe src="${blobUrl}" style="width:100%;height:72vh;border:1px solid var(--border);border-radius:10px;background:#fff"></iframe>`
        }
      `);
      document.getElementById('mod-close').addEventListener('click', () => {
        URL.revokeObjectURL(blobUrl);
        closeModal();
      });
    });
  });

  body.querySelectorAll('[data-res-download]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const rec = await getResourceById(btn.dataset.resDownload);
      if (!rec?.blob) return;
      const url = URL.createObjectURL(rec.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = rec.fileName || rec.title;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
  });

  body.querySelectorAll('[data-res-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await deleteResourceFile(btn.dataset.resDel);
      await refreshResourcesCache();
      toast('Resource deleted.', 'info');
      renderLibrary(root);
    });
  });
}

function openAdminUnlockModal(onSuccess) {
  const isCustomPw = isAdminPasswordCustom();
  openModal(`
    <h3 style="margin-top:0">🔐 Unlock Admin Mode</h3>
    <p class="stat-note" style="margin-top:0">Enter the admin password to upload, drag-and-drop, or delete study resources.${!isCustomPw ? ` Default password: <code>${DEFAULT_ADMIN_PASSWORD_HINT}</code>` : ''}</p>
    <div class="form-group">
      <label class="form-label">Admin Password</label>
      <input id="admin-pw-input" type="password" class="input" placeholder="Enter password…" autofocus />
    </div>
    <div id="admin-pw-err" class="stat-note" style="color:var(--danger);margin-bottom:10px"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button class="btn btn-ghost" id="mod-close">Cancel</button>
      <button class="btn btn-primary" id="admin-pw-submit">Unlock</button>
    </div>
  `);
  const submit = async () => {
    const val = document.getElementById('admin-pw-input').value;
    const ok = await verifyAdminPassword(val);
    if (ok) {
      state.adminUnlocked = true;
      closeModal();
      toast('Admin Mode unlocked!', 'success');
      if (onSuccess) onSuccess();
    } else {
      document.getElementById('admin-pw-err').textContent = 'Incorrect password. Try again.';
    }
  };
  document.getElementById('admin-pw-submit').addEventListener('click', submit);
  document.getElementById('admin-pw-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });
  document.getElementById('mod-close').addEventListener('click', closeModal);
}

function openChangePasswordModal() {
  openModal(`
    <h3 style="margin-top:0">🔑 Change Admin Password</h3>
    <p class="stat-note" style="margin-top:0">Your new password is stored hashed with SHA-256 in this browser.</p>
    <div class="form-group">
      <label class="form-label">New Password (min 4 characters)</label>
      <input id="new-pw-input" type="password" class="input" placeholder="Enter new password…" />
    </div>
    <div class="form-group">
      <label class="form-label">Confirm New Password</label>
      <input id="new-pw-confirm" type="password" class="input" placeholder="Re-enter password…" />
    </div>
    <div id="new-pw-err" class="stat-note" style="color:var(--danger);margin-bottom:10px"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button class="btn btn-ghost" id="mod-close">Cancel</button>
      <button class="btn btn-primary" id="new-pw-save">Save Password</button>
    </div>
  `);
  document.getElementById('new-pw-save').addEventListener('click', async () => {
    const p1 = document.getElementById('new-pw-input').value;
    const p2 = document.getElementById('new-pw-confirm').value;
    const errEl = document.getElementById('new-pw-err');
    if (p1.length < 4) { errEl.textContent = 'Password must be at least 4 characters.'; return; }
    if (p1 !== p2) { errEl.textContent = 'Passwords do not match.'; return; }
    await setAdminPassword(p1);
    closeModal();
    toast('Admin password updated!', 'success');
  });
  document.getElementById('mod-close').addEventListener('click', closeModal);
}

function renderMaterialsListHtml(materials) {
  if (!materials.length) {
    return `<div class="card-flat stat-note">No saved materials yet. Add a Google Drive link or NotebookLM note above.</div>`;
  }
  return `
    <div class="list-stack">
      ${materials.map((m) => `
        <div class="list-row">
          <div style="flex:1;min-width:220px">
            <div>${domainBadge(m.domain || 'Process')} <strong>${escapeHtml(m.title)}</strong></div>
            <div class="list-row-meta">${escapeHtml(m.summary || m.source || 'Saved material')}</div>
          </div>
          <div class="row-actions">
            ${m.embedUrl ? `<button class="btn btn-primary btn-sm" data-mat-preview="${m.id}">Preview</button>` : ''}
            ${m.url ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(m.url)}" target="_blank" rel="noopener">Open ↗</a>` : ''}
            ${m.id !== 'mat-welcome' ? `<button class="btn btn-ghost btn-sm" data-mat-del="${m.id}">Delete</button>` : ''}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function bindMaterialActions(container, onDone) {
  container.querySelectorAll('[data-mat-preview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = getMaterials().find((x) => x.id === btn.dataset.matPreview);
      if (!m?.embedUrl) return;
      openModal(`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h3 style="margin:0">${escapeHtml(m.title)}</h3>
          <div style="display:flex;gap:8px">
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(m.url)}" target="_blank" rel="noopener">Open in Drive ↗</a>
            <button class="btn btn-ghost btn-sm" id="mod-close">Close</button>
          </div>
        </div>
        <iframe src="${escapeHtml(m.embedUrl)}" style="width:100%;height:68vh;border:1px solid var(--border);border-radius:10px;background:#fff" allowfullscreen></iframe>
      `);
      document.getElementById('mod-close').addEventListener('click', closeModal);
    });
  });

  container.querySelectorAll('[data-mat-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deleteMaterial(btn.dataset.matDel);
      onDone();
    });
  });
}

// -------------------- 6. Analytics --------------------
function renderAnalytics(root) {
  const stats = computeStats();
  const weakest = Object.entries(stats.perDomain)
    .filter(([, v]) => v.total > 0)
    .map(([k, v]) => ({ domain: k, pct: Math.round((v.correct / v.total) * 100) }))
    .sort((a, b) => a.pct - b.pct)[0];

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Progress &amp; Analytics</h1>
        <p class="page-subtitle">Track accuracy across People, Process, and Business Environment to target weak areas before exam day.</p>
      </div>
      ${weakest ? `<button class="btn btn-primary" id="an-weak">Drill Weakest: ${weakest.domain} (${weakest.pct}%)</button>` : ''}
    </div>

    <div class="grid-3" style="margin-bottom:20px">
      <div class="card">
        <div class="stat-label">Sessions Completed</div>
        <div class="stat-value">${stats.totalExams}</div>
      </div>
      <div class="card">
        <div class="stat-label">Questions Answered</div>
        <div class="stat-value">${stats.totalAnswered}</div>
      </div>
      <div class="card">
        <div class="stat-label">Average Score</div>
        <div class="stat-value">${stats.totalAnswered ? `${stats.avg}%` : '—'}</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px">
      <h3 style="margin-top:0">Accuracy by Domain</h3>
      ${Object.values(DOMAINS).map((d) => {
        const entry = stats.perDomain[d.id];
        const pct = entry.total ? Math.round((entry.correct / entry.total) * 100) : 0;
        const cls = !entry.total ? '' : pct >= 75 ? 'success' : pct >= 55 ? 'warning' : 'danger';
        return `
          <div style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;margin-bottom:6px">
              <span>${domainBadge(d.id)} <strong>${entry.correct}/${entry.total}</strong> correct</span>
              <strong>${entry.total ? `${pct}%` : 'No data'}</strong>
            </div>
            <div class="progress-track"><div class="progress-fill ${cls}" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join('')}
    </div>

    <h3 class="section-title">Recent Exam History</h3>
    ${stats.history.length ? `
      <div class="list-stack">
        ${stats.history.map((h) => `
          <div class="list-row">
            <div>
              <strong>${escapeHtml(h.domain)} • ${h.mode === 'timed' ? 'Timed Mock' : 'Practice'}</strong>
              <div class="list-row-meta">${new Date(h.completedAt).toLocaleString()}</div>
            </div>
            <span class="badge ${h.pct >= 75 ? 'badge-business' : h.pct >= 55 ? 'badge-warning' : 'badge-danger'}">${h.pct}% (${h.correct}/${h.total})</span>
          </div>
        `).join('')}
      </div>
    ` : `<div class="card-flat stat-note">Complete your first quiz in the Exam Simulator to see score trends here.</div>`}
  `;

  document.getElementById('an-weak')?.addEventListener('click', () => {
    startExamSession({ domain: weakest.domain, count: 10, mode: 'practice', minutes: 15 });
    navigate('exam');
  });
}

// Start App
init();
