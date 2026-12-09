import os
import json
import subprocess
import tempfile
import pymupdf

NOTES_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(NOTES_DIR)
SCRATCH_DIR = os.path.join(tempfile.gettempdir(), "myskill_ocr_pages")
os.makedirs(SCRATCH_DIR, exist_ok=True)
os.makedirs(NOTES_DIR, exist_ok=True)

BOOKS = {
    "minervini": "股票魔法师纵横天下股市的奥秘 (交易大师系列) (米勒维尼 (Mark Minervini)) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "coulling_vpa": "量价分析：量价分析创始人威科夫的盘口解读方法 (安娜·库林) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "sperandeo": "专业投机原理 清晰（珍藏版） (Victor Sperandeo) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "bollinger": "布林线 珍藏版 (（美）布林格著；张轶译, (美)约翰·布林格著 , 张轶译, 布林格, 张轶 etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "turtle": "海龟交易法则 (海龟交易法则.pdf) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
}

def dump_text_tocs():
    for slug in ["minervini", "coulling_vpa"]:
        doc = pymupdf.open(os.path.join(ROOT, BOOKS[slug]))
        toc = doc.get_toc()
        out_path = os.path.join(NOTES_DIR, f"_{slug}_toc.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump({"pages": len(doc), "toc": toc}, f, ensure_ascii=False, indent=2)
        print(f"Dumped TOC for {slug}: {len(toc)} entries, {len(doc)} pages")
        doc.close()

def ocr_page_range(slug, start_page, end_page, dpi=180):
    """start_page and end_page are 1-based inclusive."""
    doc = pymupdf.open(os.path.join(ROOT, BOOKS[slug]))
    img_dir = os.path.join(SCRATCH_DIR, f"{slug}_{start_page}_{end_page}")
    os.makedirs(img_dir, exist_ok=True)
    for p in range(start_page, min(end_page, len(doc)) + 1):
        pix = doc[p - 1].get_pixmap(dpi=dpi)
        pix.save(os.path.join(img_dir, f"p{p:04d}.png"))
    doc.close()
    out_json = os.path.join(SCRATCH_DIR, f"{slug}_{start_page}_{end_page}.json")
    ps1 = os.path.join(NOTES_DIR, "win_ocr.ps1")
    cmd = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-ImageDir", img_dir, "-OutJson", out_json]
    res = subprocess.run(cmd, capture_output=True, text=True)
    print(f"OCR {slug} p.{start_page}-{end_page}: rc={res.returncode} {res.stdout.strip()} {res.stderr.strip()}")
    with open(out_json, "r", encoding="utf-8-sig") as f:
        return json.load(f)

if __name__ == "__main__":
    dump_text_tocs()
    for slug, end_p in [("sperandeo", 24), ("bollinger", 20), ("turtle", 20)]:
        data = ocr_page_range(slug, 1, end_p, dpi=170)
        out_txt = os.path.join(NOTES_DIR, f"_{slug}_front_ocr.txt")
        with open(out_txt, "w", encoding="utf-8") as f:
            for k in sorted(data.keys()):
                f.write(f"\n=== {k} ===\n{data[k]}\n")
        print(f"Saved {out_txt}")
