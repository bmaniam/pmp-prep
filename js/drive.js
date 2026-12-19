// Question Importers (CSV, JSON, Hard-Copy Text Parser)

export function extractGoogleDriveInfo(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  // Match file IDs in common Google Drive / Docs / Sheets / Slides URLs
  const patterns = [
    { regex: /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/, kind: 'file' },
    { regex: /drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/, kind: 'folder' },
    { regex: /docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/, kind: 'doc' },
    { regex: /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/, kind: 'sheet' },
    { regex: /docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]+)/, kind: 'slide' },
    { regex: /[?&]id=([a-zA-Z0-9_-]+)/, kind: 'file' }
  ];

  for (const p of patterns) {
    const m = trimmed.match(p.regex);
    if (m && m[1]) {
      const id = m[1];
      let embedUrl = '';
      if (p.kind === 'file') embedUrl = `https://drive.google.com/file/d/${id}/preview`;
      if (p.kind === 'doc') embedUrl = `https://docs.google.com/document/d/${id}/preview`;
      if (p.kind === 'sheet') embedUrl = `https://docs.google.com/spreadsheets/d/${id}/preview`;
      if (p.kind === 'slide') embedUrl = `https://docs.google.com/presentation/d/${id}/preview`;
      if (p.kind === 'folder') embedUrl = `https://drive.google.com/embeddedfolderview?id=${id}#list`;
      return { id, kind: p.kind, originalUrl: trimmed, embedUrl };
    }
  }
  return null;
}

export function isNotebookLmUrl(url) {
  return typeof url === 'string' && /notebooklm\.google\.com/i.test(url);
}

/**
 * Parse questions from JSON or CSV text.
 * CSV expected columns: domain,topic,stem,optionA,optionB,optionC,optionD,answer,explanation
 * where answer is A/B/C/D or 0/1/2/3.
 */
export function parseQuestionsFromFileText(text, fileName = '') {
  const lower = fileName.toLowerCase();
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (lower.endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const raw = JSON.parse(trimmed);
    const arr = Array.isArray(raw) ? raw : (Array.isArray(raw.questions) ? raw.questions : []);
    return arr
      .filter((q) => q.stem && Array.isArray(q.options) && q.options.length >= 2)
      .map((q) => ({
        domain: normalizeDomain(q.domain),
        topic: q.topic || 'Imported',
        stem: String(q.stem).trim(),
        options: q.options.slice(0, 4).map((o) => String(o).trim()),
        answer: normalizeAnswerIndex(q.answer),
        explanation: q.explanation ? String(q.explanation).trim() : 'No explanation provided yet.'
      }));
  }

  // CSV fallback
  const rows = parseCSV(trimmed);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name, fallbacks = []) => {
    for (const k of [name, ...fallbacks]) {
      const i = header.indexOf(k);
      if (i !== -1) return i;
    }
    return -1;
  };

  const cStem = idx('stem', ['question', 'prompt']);
  const cA = idx('optiona', ['a', 'option a', 'choicea']);
  const cB = idx('optionb', ['b', 'option b', 'choiceb']);
  const cC = idx('optionc', ['c', 'option c', 'choicec']);
  const cD = idx('optiond', ['d', 'option d', 'choiced']);
  const cAns = idx('answer', ['correct', 'key']);
  const cDom = idx('domain', ['category']);
  const cTopic = idx('topic', ['subtopic', 'area']);
  const cExp = idx('explanation', ['rationale', 'notes']);

  if (cStem === -1 || cA === -1 || cB === -1) return [];

  const results = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const stem = (row[cStem] || '').trim();
    if (!stem) continue;
    const options = [row[cA], row[cB], row[cC], row[cD]]
      .filter((v) => v !== undefined && String(v).trim() !== '')
      .map((v) => String(v).trim());
    if (options.length < 2) continue;
    results.push({
      domain: normalizeDomain(cDom !== -1 ? row[cDom] : 'Process'),
      topic: cTopic !== -1 && row[cTopic] ? row[cTopic].trim() : 'Imported CSV',
      stem,
      options,
      answer: normalizeAnswerIndex(cAns !== -1 ? row[cAns] : 0),
      explanation: cExp !== -1 && row[cExp] ? row[cExp].trim() : 'Imported from CSV.'
    });
  }
  return results;
}

/**
 * Smart parser for text scanned from hard-copy PMP books (e.g. Google Lens / phone camera OCR)
 * Supports format:
 *   Question text...
 *   A. Choice one
 *   B. Choice two
 *   C. Choice three
 *   D. Choice four
 *   Answer: B
 *   Explanation: ...
 */
export function parseHardCopyTextBlock(rawText) {
  const lines = rawText
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) return null;

  const optRegex = /^([A-Da-d])[\.\)\:\-]\s*(.+)$/;
  const ansRegex = /^(?:answer|correct|ans|key)[\s\:\-]+([A-Da-d])\b/i;
  const expRegex = /^(?:explanation|rationale|reason|note)[\s\:\-]+(.+)$/i;

  const stemLines = [];
  const options = ['', '', '', ''];
  let foundOption = false;
  let answer = 0;
  const expLines = [];
  let inExp = false;

  for (const line of lines) {
    const ansMatch = line.match(ansRegex);
    if (ansMatch) {
      answer = normalizeAnswerIndex(ansMatch[1]);
      inExp = false;
      continue;
    }
    const expMatch = line.match(expRegex);
    if (expMatch) {
      expLines.push(expMatch[1].trim());
      inExp = true;
      continue;
    }
    if (inExp) {
      expLines.push(line);
      continue;
    }
    const optMatch = line.match(optRegex);
    if (optMatch) {
      foundOption = true;
      const idx = optMatch[1].toUpperCase().charCodeAt(0) - 65;
      if (idx >= 0 && idx < 4) options[idx] = optMatch[2].trim();
      continue;
    }
    if (!foundOption) stemLines.push(line);
  }

  const cleanOptions = options.filter(Boolean);
  if (!stemLines.length || cleanOptions.length < 2) return null;

  return {
    stem: stemLines.join(' '),
    options: options.map((o) => o || '').slice(0, Math.max(cleanOptions.length, 4)),
    answer: Math.min(answer, cleanOptions.length - 1),
    explanation: expLines.join(' ') || ''
  };
}

function normalizeDomain(d) {
  const s = String(d || '').toLowerCase();
  if (s.includes('peo')) return 'People';
  if (s.includes('bus')) return 'Business';
  return 'Process';
}

function normalizeAnswerIndex(ans) {
  if (typeof ans === 'number' && ans >= 0 && ans <= 3) return ans;
  const s = String(ans || 'A').trim().toUpperCase();
  if (['0', '1', '2', '3'].includes(s)) return Number(s);
  const code = s.charCodeAt(0) - 65;
  return code >= 0 && code <= 3 ? code : 0;
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}
