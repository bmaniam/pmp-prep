#!/usr/bin/env python3
"""Scan materials/ folder and regenerate materials/manifest.json.
Run before pushing to GitHub so every friend automatically sees new PDFs/files:
    python3 scripts/sync_materials.py
"""
import json
import mimetypes
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAT_DIR = ROOT / "materials"
MANIFEST = MAT_DIR / "manifest.json"
ALLOWED = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt", ".md", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".csv"}

def infer_domain(name: str) -> str:
    low = name.lower()
    if "people" in low or "team" in low or "leader" in low or "agile" in low:
        return "People"
    if "business" in low or "value" in low or "compliance" in low:
        return "Business"
    return "Process"

def main():
    MAT_DIR.mkdir(exist_ok=True)
    items = []
    for p in sorted(MAT_DIR.rglob("*")):
        if not p.is_file() or p.name == "manifest.json" or p.name.startswith("."):
            continue
        if p.suffix.lower() not in ALLOWED:
            continue
        rel = p.relative_to(ROOT).as_posix()
        mime, _ = mimetypes.guess_type(p.name)
        items.append({
            "id": f"shared-{rel}",
            "title": p.stem.replace("_", " ").replace("-", " "),
            "fileName": p.name,
            "mimeType": mime or "application/octet-stream",
            "size": p.stat().st_size,
            "domain": infer_domain(p.name),
            "url": f"./{rel}",
            "shared": True
        })

    MANIFEST.write_text(json.dumps(items, indent=2), encoding="utf-8")
    print(f"Updated {MANIFEST} with {len(items)} shared material(s).")

if __name__ == "__main__":
    main()
