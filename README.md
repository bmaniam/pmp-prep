# PMP Prep & Drive Mode

A zero-build, offline-ready Progressive Web App (PWA) for PMP exam preparation—designed to run on both laptops and phones, with **GitHub Pages** as your centralized single source of truth.

## Features
- **Dashboard & Analytics** — Track readiness across *People (42%)*, *Process (50%)*, and *Business Environment (8%)*.
- **Study Hub** — Domain guides, EVM/PERT/Critical Path formula cheat sheet, and flip flashcards with read-aloud audio.
- **Exam Simulator** — Practice mode (instant explanations) and timed mock exams with flagging and bookmarking.
- **Hands-Free Bluetooth Drive Mode** — Web Speech API reads questions & A–D options aloud, listens for spoken answers (`A / B / C / D / Repeat / Explain / Next`), and maps Bluetooth steering-wheel media buttons.
- **Supporting Materials** — Shared PDFs/images loaded straight from `materials/` in GitHub, plus a password-protected local **Admin Upload Vault** (default password: `pmp-admin`, change anytime).
- **Hard-Copy & Bulk Question Importer** — Snap/paste scanned text from books or bulk import thousands of questions via CSV/JSON.

## Centralized GitHub Pages Workflow (Free Hosting)
1. **Add shared PDFs / study files** into the `materials/` folder and run:
   ```bash
   python3 scripts/sync_materials.py
   ```
   This updates `materials/manifest.json` automatically so every user sees the new files.
2. **Add shared questions** (hundreds or thousands) into `data/questions.json`.
   Each item follows:
   ```json
   {
     "domain": "Process",
     "topic": "Risk Management",
     "stem": "Question text...",
     "options": ["Option A", "Option B", "Option C", "Option D"],
     "answer": 1,
     "explanation": "Why B is correct."
   }
   ```
3. **Push to GitHub `main` branch** — `.github/workflows/deploy-pages.yml` automatically deploys the updated app to GitHub Pages.
   In your GitHub repo settings: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Run Locally
```bash
python3 -m http.server 8088
```
Then open `http://localhost:8088`.
