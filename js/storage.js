import { STARTER_QUESTIONS } from './data.js';

let SHARED_QUESTIONS = [];

export async function loadSharedQuestions() {
  try {
    const res = await fetch('./data/questions.json', { cache: 'no-cache' });
    if (!res.ok) return 0;
    const data = await res.json();
    const arr = Array.isArray(data) ? data : (Array.isArray(data.questions) ? data.questions : []);
    SHARED_QUESTIONS = arr
      .filter((q) => q && q.stem && Array.isArray(q.options) && q.options.length >= 2)
      .map((q, i) => ({
        ...q,
        id: q.id || `q-shared-${i}`,
        domain: q.domain || 'Process',
        isShared: true
      }));
    return SHARED_QUESTIONS.length;
  } catch {
    return 0;
  }
}

export function getSharedQuestionsCount() {
  return SHARED_QUESTIONS.length;
}

const KEYS = {
  questions: 'pmp_questions_v1',
  materials: 'pmp_materials_v1',
  exams: 'pmp_exam_history_v1',
  notebooks: 'pmp_notebooks_v1',
  settings: 'pmp_settings_v1',
  bookmarks: 'pmp_bookmarks_v1',
  seen: 'pmp_seen_ids_v1',
  missed: 'pmp_missed_ids_v1'
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

export function getQuestions() {
  const custom = readJSON(KEYS.questions, []);
  return [...STARTER_QUESTIONS, ...SHARED_QUESTIONS, ...custom];
}

export function getCustomQuestions() {
  return readJSON(KEYS.questions, []);
}

export function addCustomQuestion(q) {
  const list = getCustomQuestions();
  const entry = {
    ...q,
    id: q.id || `q-custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    isCustom: true,
    createdAt: new Date().toISOString()
  };
  list.unshift(entry);
  writeJSON(KEYS.questions, list);
  return entry;
}

export function bulkAddQuestions(items) {
  const list = getCustomQuestions();
  const now = Date.now();
  const created = items.map((q, i) => ({
    ...q,
    id: q.id || `q-imp-${now}-${i}`,
    isCustom: true,
    createdAt: new Date().toISOString()
  }));
  writeJSON(KEYS.questions, [...created, ...list]);
  return created.length;
}

export function deleteCustomQuestion(id) {
  const list = getCustomQuestions().filter((q) => q.id !== id);
  writeJSON(KEYS.questions, list);
}

// Study Materials (Google Drive links, NotebookLM notes, local uploads, plain notes)
export function getMaterials() {
  return readJSON(KEYS.materials, [
    {
      id: 'mat-welcome',
      title: 'PMP Exam Content Outline (Quick Guide)',
      source: 'built-in',
      domain: 'Process',
      summary: 'Use the "Drive & Import" tab to link your Google Drive folders/files, save your NotebookLM hub, or scan/enter hard-copy practice questions.',
      url: '',
      createdAt: new Date().toISOString()
    }
  ]);
}

export function addMaterial(mat) {
  const list = getMaterials();
  const entry = {
    ...mat,
    id: `mat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: new Date().toISOString()
  };
  list.unshift(entry);
  writeJSON(KEYS.materials, list);
  return entry;
}

export function deleteMaterial(id) {
  const list = getMaterials().filter((m) => m.id !== id);
  writeJSON(KEYS.materials, list);
}

// NotebookLM Hubs
export function getNotebooks() {
  return readJSON(KEYS.notebooks, []);
}

export function addNotebook(nb) {
  const list = getNotebooks();
  const entry = {
    ...nb,
    id: `nb-${Date.now()}`,
    createdAt: new Date().toISOString()
  };
  list.unshift(entry);
  writeJSON(KEYS.notebooks, list);
  return entry;
}

export function deleteNotebook(id) {
  const list = getNotebooks().filter((n) => n.id !== id);
  writeJSON(KEYS.notebooks, list);
}

// Exam History
export function getExamHistory() {
  return readJSON(KEYS.exams, []);
}

export function recordExamResult(result) {
  const list = getExamHistory();
  list.unshift({
    ...result,
    id: `ex-${Date.now()}`,
    completedAt: new Date().toISOString()
  });
  writeJSON(KEYS.exams, list.slice(0, 50));
}

// Bookmarks
export function getBookmarks() {
  return readJSON(KEYS.bookmarks, []);
}

export function toggleBookmark(questionId) {
  const set = new Set(getBookmarks());
  if (set.has(questionId)) set.delete(questionId);
  else set.add(questionId);
  writeJSON(KEYS.bookmarks, Array.from(set));
  return set.has(questionId);
}

// Seen & Missed Question Tracking (for No-Repeat Mock Exams)
export function getSeenIds() {
  return readJSON(KEYS.seen, []);
}

export function markQuestionsSeen(ids) {
  if (!Array.isArray(ids) || !ids.length) return;
  const set = new Set(getSeenIds());
  ids.forEach((id) => { if (id) set.add(id); });
  writeJSON(KEYS.seen, Array.from(set));
}

export function resetSeenIds() {
  writeJSON(KEYS.seen, []);
}

export function getMissedIds() {
  return readJSON(KEYS.missed, []);
}

export function updateMissedStatus(correctIds = [], wrongIds = []) {
  const set = new Set(getMissedIds());
  correctIds.forEach((id) => set.delete(id));
  wrongIds.forEach((id) => { if (id) set.add(id); });
  writeJSON(KEYS.missed, Array.from(set));
}

// Settings
export function getSettings() {
  return readJSON(KEYS.settings, {
    theme: 'dark',
    speechRate: 0.96,
    autoListen: true,
    driveAutoAdvanceSec: 6,
    googleClientId: '',
    googleApiKey: ''
  });
}

export function saveSettings(partial) {
  const next = { ...getSettings(), ...partial };
  writeJSON(KEYS.settings, next);
  return next;
}

export function exportAllData() {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    customQuestions: getCustomQuestions(),
    materials: getMaterials(),
    notebooks: getNotebooks(),
    examHistory: getExamHistory(),
    bookmarks: getBookmarks()
  }, null, 2);
}

export function importAllData(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (Array.isArray(parsed.customQuestions)) writeJSON(KEYS.questions, parsed.customQuestions);
  if (Array.isArray(parsed.materials)) writeJSON(KEYS.materials, parsed.materials);
  if (Array.isArray(parsed.notebooks)) writeJSON(KEYS.notebooks, parsed.notebooks);
  if (Array.isArray(parsed.examHistory)) writeJSON(KEYS.exams, parsed.examHistory);
  if (Array.isArray(parsed.bookmarks)) writeJSON(KEYS.bookmarks, parsed.bookmarks);
}
