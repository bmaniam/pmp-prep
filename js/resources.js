// IndexedDB Vault for uploaded study resources (PDFs, images, notes, docs)
// + Client-side Admin Password gate (SHA-256 hashed)

const DB_NAME = 'pmp_prep_resources_db';
const DB_VERSION = 1;
const STORE_NAME = 'resources';
const ADMIN_HASH_KEY = 'pmp_admin_pw_hash_v1';
const DEFAULT_ADMIN_PW = 'pmp-admin';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveResourceFile({ file, title, category = 'notes', domain = 'Process', notes = '' }) {
  const db = await openDB();
  const id = `res-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const record = {
    id,
    title: (title || file?.name || 'Untitled Resource').trim(),
    fileName: file?.name || '',
    mimeType: file?.type || 'application/octet-stream',
    size: file?.size || 0,
    category: category === 'questions' ? 'questions' : 'notes',
    domain,
    notes: notes.trim(),
    blob: file || null,
    createdAt: new Date().toISOString()
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllResources() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const items = req.result || [];
      items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getResourceById(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteResourceFile(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ---------- Admin Password Gate (SHA-256) ----------
async function sha256(text) {
  const enc = new TextEncoder().encode(`pmp-vault::${text}`);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function isAdminPasswordCustom() {
  return Boolean(localStorage.getItem(ADMIN_HASH_KEY));
}

export async function verifyAdminPassword(input) {
  const stored = localStorage.getItem(ADMIN_HASH_KEY);
  if (!stored) {
    return input === DEFAULT_ADMIN_PW;
  }
  const hashed = await sha256(input);
  return hashed === stored;
}

export async function setAdminPassword(newPassword) {
  const hashed = await sha256(newPassword);
  localStorage.setItem(ADMIN_HASH_KEY, hashed);
}

export const DEFAULT_ADMIN_PASSWORD_HINT = DEFAULT_ADMIN_PW;
