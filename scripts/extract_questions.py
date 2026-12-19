#!/usr/bin/env python3
"""
Smart PMP Question & Answer Extractor
-------------------------------------
Scans PDF, TXT, and MD files inside `raw_questions/`, intelligently matches:
  - Question stems (e.g., "1. ...", "Q1:", "Question 1")
  - Options A/B/C/D (supports "A.", "A)", "(A)")
  - Inline answers & explanations ("Answer: B", "Correct: B", "Explanation: ...")
  - Separate "Answer Key" sections at the end of a file ("1. B", "2 - D", ...)
  - Automatic PMP Domain tagging (People / Process / Business)
  - Deduplication across all files so you never get repeated questions

Usage:
  1. Put your question PDFs or TXT/MD files into `raw_questions/`
  2. Run:
       python3 scripts/extract_questions.py
  3. It writes/merges clean questions straight into `data/questions.json`.
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "raw_questions"
OUT_FILE = ROOT / "data" / "questions.json"

DOMAIN_KEYWORDS = {
    "People": [
        "team", "conflict", "servant leader", "coach", "mentor", "stakeholder",
        "virtual", "remote", "retrospective", "stand-up", "daily scrum", "morale",
        "motivation", "emotional intelligence", "charter", "negotiate", "training",
        "collaboration", "communication norm", "ground rule", "trust"
    ],
    "Business": [
        "compliance", "regulation", "regulatory", "law", "legal", "audit",
        "governance", "business case", "benefits realization", "roi", "npv",
        "irr", "strategic", "portfolio", "market", "competitor", "organizational change",
        "adoption", "sustainability", "value delivery"
    ],
    "Process": [
        "evm", "cpi", "spi", "bac", "eac", "etc", "tcpi", "float", "critical path",
        "wbs", "scope", "schedule", "budget", "cost baseline", "change control",
        "ccb", "risk register", "mitigate", "transfer", "avoid", "accept", "exploit",
        "procurement", "contract", "ffp", "cpff", "t&m", "vendor", "quality",
        "pareto", "control chart", "ishikawa", "kanban", "sprint", "backlog", "velocity"
    ]
}

Q_START_RE = re.compile(r"^(?:Question\s+|Q\.?\s*)?(\d{1,4})[\.\)\:\-]\s+(.+)$", re.IGNORECASE)
OPT_RE = re.compile(r"^\(?([A-Da-d])[\.\)\:\-]\s*(.+)$")
INLINE_ANS_RE = re.compile(r"^(?:correct\s+answer|answer|correct|ans|key)[\s\:\-]+(?:option\s*)?\(?([A-Da-d])\)?\b(.*)$", re.IGNORECASE)
EXP_RE = re.compile(r"^(?:explanation|rationale|reason|reference|justification)[\s\:\-]+(.+)$", re.IGNORECASE)
KEY_HEADER_RE = re.compile(r"^(?:answer\s+key|answers|solutions|correct\s+answers)\s*\:?$", re.IGNORECASE)
KEY_PAIR_RE = re.compile(r"^(?:Q\.?\s*)?(\d{1,4})[\.\)\:\-\s]+(?:option\s*)?\(?([A-Da-d])\)?\b(?:\s*[\-\:]\s*(.*))?$", re.IGNORECASE)


def read_file_text(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in {".txt", ".md"}:
        return path.read_text(encoding="utf-8", errors="ignore")
    if ext == ".pdf":
        # Try pypdf first
        try:
            import pypdf  # type: ignore
            reader = pypdf.PdfReader(str(path))
            return "\n".join(page.extract_text() or "" for page in reader.pages)
        except Exception:
            pass
        # Try pdfplumber
        try:
            import pdfplumber  # type: ignore
            with pdfplumber.open(str(path)) as pdf:
                return "\n".join(page.extract_text() or "" for page in pdf.pages)
        except Exception:
            pass
        # Fallback to pdftotext CLI if installed
        if shutil.which("pdftotext"):
            res = subprocess.run(
                ["pdftotext", "-layout", str(path), "-"],
                capture_output=True, text=True, check=False
            )
            if res.returncode == 0 and res.stdout.strip():
                return res.stdout
        print(f"  [!] Skipping {path.name}: install pypdf (`pip install pypdf`) or `pdftotext` to read PDFs.")
        return ""
    return ""


def infer_domain(text: str) -> str:
    low = text.lower()
    scores = {dom: 0 for dom in DOMAIN_KEYWORDS}
    for dom, kws in DOMAIN_KEYWORDS.items():
        for kw in kws:
            if kw in low:
                scores[dom] += 1
    best = max(scores, key=scores.get)
    return best if scores[best] > 0 else "Process"


def norm_key(stem: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", stem.lower()).strip()[:160]


def letter_to_idx(ch: str) -> int:
    return max(0, min(3, ord(ch.upper()) - 65))


def parse_document(text: str, source_name: str):
    lines = [l.strip() for l in text.replace("\r", "").split("\n")]
    lines = [l for l in lines if l]

    # Split off trailing "Answer Key" section if present
    answer_key = {}
    body_lines = lines
    for i, line in enumerate(lines):
        if KEY_HEADER_RE.match(line):
            body_lines = lines[:i]
            for kline in lines[i + 1:]:
                km = KEY_PAIR_RE.match(kline)
                if km:
                    qnum = km.group(1)
                    ans_idx = letter_to_idx(km.group(2))
                    note = (km.group(3) or "").strip()
                    answer_key[qnum] = (ans_idx, note)
            break

    questions = []
    cur = None
    mode = None  # stem | opt | exp
    cur_opt_idx = -1

    def flush():
        nonlocal cur
        if not cur:
            return
        opts = [o.strip() for o in cur["options"] if o.strip()]
        if len(cur["stem"]) >= 12 and len(opts) >= 2:
            qnum = cur.get("num")
            if cur["answer"] is None and qnum in answer_key:
                ans_idx, key_exp = answer_key[qnum]
                cur["answer"] = ans_idx
                if key_exp and not cur["explanation"]:
                    cur["explanation"] = key_exp
            if cur["answer"] is not None:
                full_text = f"{cur['stem']} {' '.join(opts)} {cur['explanation']}"
                questions.append({
                    "domain": infer_domain(full_text),
                    "topic": source_name,
                    "stem": cur["stem"].strip(),
                    "options": opts[:4],
                    "answer": min(cur["answer"], len(opts[:4]) - 1),
                    "explanation": cur["explanation"].strip() or "Review the corresponding PMBOK principle for this scenario."
                })
        cur = None

    for line in body_lines:
        # Check inline answer line first
        am = INLINE_ANS_RE.match(line)
        if am and cur:
            cur["answer"] = letter_to_idx(am.group(1))
            rest = am.group(2).strip(" .:-")
            if rest and re.search(r"explanation|because|rationale", rest, re.IGNORECASE):
                cur["explanation"] = re.sub(r"^(?:explanation|rationale)\s*[\:\-]?\s*", "", rest, flags=re.IGNORECASE)
                mode = "exp"
            else:
                mode = None
            continue

        em = EXP_RE.match(line)
        if em and cur:
            cur["explanation"] = (cur["explanation"] + " " + em.group(1)).strip()
            mode = "exp"
            continue

        om = OPT_RE.match(line)
        if om and cur:
            idx = letter_to_idx(om.group(1))
            cur["options"][idx] = om.group(2).strip()
            cur_opt_idx = idx
            mode = "opt"
            continue

        qm = Q_START_RE.match(line)
        if qm:
            flush()
            cur = {
                "num": qm.group(1),
                "stem": qm.group(2).strip(),
                "options": ["", "", "", ""],
                "answer": None,
                "explanation": ""
            }
            mode = "stem"
            cur_opt_idx = -1
            continue

        # Continuation lines
        if cur:
            if mode == "stem":
                cur["stem"] += " " + line
            elif mode == "opt" and 0 <= cur_opt_idx < 4:
                cur["options"][cur_opt_idx] += " " + line
            elif mode == "exp":
                cur["explanation"] += " " + line

    flush()
    return questions


def main():
    RAW_DIR.mkdir(exist_ok=True)
    OUT_FILE.parent.mkdir(exist_ok=True)

    existing = []
    if OUT_FILE.exists():
        try:
            raw = json.loads(OUT_FILE.read_text(encoding="utf-8"))
            existing = raw if isinstance(raw, list) else raw.get("questions", [])
        except Exception:
            existing = []

    seen_stems = {norm_key(q.get("stem", "")) for q in existing if q.get("stem")}
    added = 0
    files = sorted(p for p in RAW_DIR.rglob("*") if p.is_file() and p.suffix.lower() in {".pdf", ".txt", ".md"})

    if not files:
        print(f"No PDF/TXT/MD files found in {RAW_DIR}. Drop your question files there and re-run.")
        return

    for path in files:
        text = read_file_text(path)
        if not text:
            continue
        parsed = parse_document(text, path.stem.replace("_", " ").replace("-", " "))
        file_added = 0
        for q in parsed:
            key = norm_key(q["stem"])
            if key in seen_stems:
                continue
            seen_stems.add(key)
            q["id"] = f"q-ext-{len(existing) + 1}"
            existing.append(q)
            added += 1
            file_added += 1
        print(f"  {path.name}: extracted {len(parsed)} Q&A pair(s), added {file_added} unique new.")

    OUT_FILE.write_text(json.dumps(existing, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nDone! Total unique questions in {OUT_FILE}: {len(existing)} (+{added} new).")


if __name__ == "__main__":
    main()
