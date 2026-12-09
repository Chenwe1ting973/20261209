import os
import sys
import json
import fitz

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def inspect_pdfs():
    pdfs = sorted([f for f in os.listdir(ROOT) if f.lower().endswith(".pdf")])
    report = []
    for fname in pdfs:
        path = os.path.join(ROOT, fname)
        doc = fitz.open(path)
        num_pages = len(doc)
        toc = doc.get_toc()
        # Sample text across pages to check if searchable text layer exists
        sample_indices = sorted(set([
            min(i, num_pages - 1)
            for i in [0, 1, 2, 5, 10, 20, 50, num_pages // 4, num_pages // 2, (3 * num_pages) // 4]
            if num_pages > 0
        ]))
        text_chars = {}
        non_empty_samples = 0
        sample_snippets = {}
        for idx in sample_indices:
            txt = doc[idx].get_text("text").strip()
            text_chars[idx + 1] = len(txt)
            if len(txt) > 30:
                non_empty_samples += 1
                sample_snippets[idx + 1] = txt[:200].replace("\n", " ")
        info = {
            "filename": fname,
            "size_mb": round(os.path.getsize(path) / (1024 * 1024), 2),
            "pages": num_pages,
            "toc_count": len(toc),
            "toc_preview": toc[:40],
            "non_empty_samples": non_empty_samples,
            "total_samples": len(sample_indices),
            "sample_char_counts": text_chars,
            "sample_snippets": sample_snippets,
        }
        report.append(info)
        doc.close()
    out_path = os.path.join(ROOT, "notes", "_pdf_inspection.json")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    for r in report:
        print(f"=== {r['filename']} ===")
        print(f"Pages: {r['pages']}, Size: {r['size_mb']} MB, TOC items: {r['toc_count']}, Text samples: {r['non_empty_samples']}/{r['total_samples']}")
        if r["toc_preview"]:
            for item in r["toc_preview"][:15]:
                print("  TOC:", item)
        else:
            print("  No embedded TOC")
        for p, snip in list(r["sample_snippets"].items())[:2]:
            print(f"  Sample p.{p}: {snip[:120]}")

if __name__ == "__main__":
    inspect_pdfs()
