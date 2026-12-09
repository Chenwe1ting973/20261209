import os
import json
import subprocess
import tempfile
import pymupdf

NOTES_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(NOTES_DIR)
SCRATCH_DIR = os.path.join(tempfile.gettempdir(), "myskill_ocr_pages")
os.makedirs(SCRATCH_DIR, exist_ok=True)
PS1 = os.path.join(NOTES_DIR, "win_ocr.ps1")

BOOKS = {
    "minervini": "股票魔法师纵横天下股市的奥秘 (交易大师系列) (米勒维尼 (Mark Minervini)) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "coulling_vpa": "量价分析：量价分析创始人威科夫的盘口解读方法 (安娜·库林) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "sperandeo": "专业投机原理 清晰（珍藏版） (Victor Sperandeo) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "bollinger": "布林线 珍藏版 (（美）布林格著；张轶译, (美)约翰·布林格著 , 张轶译, 布林格, 张轶 etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
    "turtle": "海龟交易法则 (海龟交易法则.pdf) (z-library.sk, 1lib.sk, z-lib.sk).pdf",
}

def extract_text_pages(slug, ranges, out_name):
    doc = pymupdf.open(os.path.join(ROOT, BOOKS[slug]))
    lines = []
    for label, s, e in ranges:
        lines.append(f"\n==================== {label} (PDF p.{s}-{e}) ====================\n")
        for p in range(s, min(e, len(doc)) + 1):
            txt = doc[p - 1].get_text("text").strip()
            if txt:
                lines.append(f"--- PDF p.{p} ---\n{txt}\n")
    doc.close()
    out_path = os.path.join(NOTES_DIR, out_name)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"Extracted {out_path} ({len(lines)} blocks)")

def ocr_pages(slug, page_list, tag, dpi=165):
    doc = pymupdf.open(os.path.join(ROOT, BOOKS[slug]))
    img_dir = os.path.join(SCRATCH_DIR, f"{slug}_{tag}")
    os.makedirs(img_dir, exist_ok=True)
    for p in page_list:
        if 1 <= p <= len(doc):
            pix = doc[p - 1].get_pixmap(dpi=dpi)
            pix.save(os.path.join(img_dir, f"p{p:04d}.png"))
    doc.close()
    out_json = os.path.join(SCRATCH_DIR, f"{slug}_{tag}.json")
    cmd = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS1, "-ImageDir", img_dir, "-OutJson", out_json]
    res = subprocess.run(cmd, capture_output=True, text=True)
    print(f"OCR {slug}_{tag}: rc={res.returncode} {res.stdout.strip()} {res.stderr.strip()}")
    with open(out_json, "r", encoding="utf-8-sig") as f:
        data = json.load(f)
    out_txt = os.path.join(NOTES_DIR, f"_{slug}_{tag}_ocr.txt")
    with open(out_txt, "w", encoding="utf-8") as f:
        for k in sorted(data.keys()):
            f.write(f"\n=== {k} ===\n{data[k]}\n")
    return out_txt

if __name__ == "__main__":
    # 1. Text PDFs: Minervini key chapters (Ch 3 SEPA, Ch 5 Trend Template, Ch 10 VCP & Pivot, Ch 13 Stop-loss)
    extract_text_pages("minervini", [
        ("第3章 SEPA策略", 38, 43),
        ("第5章 四阶段与趋势模板", 72, 100),
        ("第10章 波动收缩规律VCP与转折点", 226, 289),
        ("第13章 风险管理与止损", 355, 368),
    ], "_minervini_core_text.txt")

    # 2. Text PDFs: Coulling VPA key chapters (Ch 4, 5, 6, 7, 11)
    extract_text_pages("coulling_vpa", [
        ("第四章 量价分析的首要原则", 56, 84),
        ("第五章 吸筹派筹与买卖高峰", 85, 121),
        ("第六章 K线形态与放量止跌止涨", 122, 153),
        ("第七章 支撑阻力与突破确认", 154, 180),
        ("第十一章 综合运用", 251, 274),
    ], "_coulling_core_text.txt")

    # 3. Scanned PDFs:
    # Turtle: check pages 21-28 (TOC?) + 238-266 (Original Turtle Trading Rules appendix!)
    ocr_pages("turtle", list(range(21, 29)) + list(range(235, 268)), "toc_and_rules")

    # Sperandeo: Chapter 7 (1-2-3 & 2B, PDF ~p.82-99) + key pages of Ch 27 (PDF ~p.365-380)
    ocr_pages("sperandeo", list(range(82, 100)), "ch7_123_2b")

    # Bollinger: Ch 8 (%b & BandWidth, PDF p.70-77), Ch 15-16 (Squeeze & Breakout, PDF p.124-139), Ch 19-20 (Method II & III, PDF p.158-170), Ch 23 (Rules, PDF p.181-185)
    ocr_pages("bollinger", list(range(70, 78)) + list(range(124, 140)) + list(range(158, 171)) + list(range(181, 186)), "core_rules")
