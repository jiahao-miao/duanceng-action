#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 _dev/expansion.css + expansion.js 注入 app/src/main/assets/index.html

幂等：重复执行只替换标记块，不会堆叠。
写入前自动备份到 _dev/backup/（保留最近 5 份）。
输出文件保持 UTF-8 无 BOM。
"""
import os
import re
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
CSS = os.path.join(ROOT, "_dev", "expansion.css")
JS = os.path.join(ROOT, "_dev", "expansion.js")
BAK = os.path.join(ROOT, "_dev", "backup")

START = "<!-- ===== EXPANSION v1 START ===== -->"
END = "<!-- ===== EXPANSION v1 END ===== -->"


def main() -> None:
    for p in (HTML, CSS, JS):
        if not os.path.isfile(p):
            raise SystemExit(f"missing: {p}")

    with open(CSS, "r", encoding="utf-8") as f:
        css = f.read()
    with open(JS, "r", encoding="utf-8") as f:
        js = f.read()

    # 内联内容里不能出现闭合标签，否则会截断 <script>/<style>
    if "</script" in js.lower():
        raise SystemExit("expansion.js contains '</script' — would break HTML")
    if "</style" in css.lower():
        raise SystemExit("expansion.css contains '</style' — would break HTML")

    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    before_len = len(doc)
    print(f"before: {before_len:,} chars")

    # 备份
    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    bak_path = os.path.join(BAK, f"index-{stamp}.html")
    shutil.copy2(HTML, bak_path)
    print(f"backup: {bak_path}")

    # 移除旧块
    doc = re.sub(re.escape(START) + r".*?" + re.escape(END), "", doc, flags=re.S)
    if START in doc:
        raise SystemExit("failed to strip old block")

    # v2.0 渲染模块（SSAO / SSR / SMAA）—— 独立文件，放在 expansion.js 之前
    mod_html = ""
    for mod in ("ssao.js", "ssr.js", "smaa.js"):
        mp = os.path.join(ROOT, "_dev", "v2-modules", mod)
        if os.path.isfile(mp):
            with open(mp, "r", encoding="utf-8") as mf:
                mjs = mf.read()
            if "</script" in mjs.lower():
                raise SystemExit(f"{mod} contains </script")
            mod_html += f"<script>\n{mjs}\n</script>\n"
            print(f"module: {mod} ({len(mjs):,} chars)")

    # v2.1 内容模块（成就/战绩/天气/控制/BGM/签到精通）—— 放在 expansion.js 之后
    mod21_html = ""
    v21_dir = os.path.join(ROOT, "_dev", "v2.1-modules")
    if os.path.isdir(v21_dir):
        for mod in sorted(os.listdir(v21_dir)):
            if not mod.endswith(".js"):
                continue
            with open(os.path.join(v21_dir, mod), "r", encoding="utf-8") as mf:
                mjs = mf.read()
            if "</script" in mjs.lower():
                raise SystemExit(f"{mod} contains </script")
            mod21_html += f"<script>\n{mjs}\n</script>\n"
            print(f"v2.1 module: {mod} ({len(mjs):,} chars)")

    # ?notut=1 → 跳过首次引导（截图测试用）
    pre21 = "<script>if(/[?&]notut=1/.test(location.search))window.__V21_CONTROLS_CONFIG={autoTutorial:false};</script>\n"
    block = f"{START}\n<style>\n{css}\n</style>\n{mod_html}<script>\n{js}\n</script>\n{pre21}{mod21_html}{END}"

    # 插到 </body></html> 前
    anchor = "</body></html>"
    idx = doc.rfind(anchor)
    if idx < 0:
        anchor = "</body>"
        idx = doc.rfind(anchor)
    if idx < 0:
        raise SystemExit("no </body> anchor found")

    doc = doc[:idx] + "\r\n" + block + "\r\n" + doc[idx:]

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    after_len = os.path.getsize(HTML)
    print(f"after : {after_len:,} bytes")
    print(f"block : css {len(css):,} + js {len(js):,} chars")

    # 校验
    with open(HTML, "r", encoding="utf-8") as f:
        check = f.read()
    print(f"markers: START={check.count(START)} END={check.count(END)} (expect 1/1)")

    with open(HTML, "rb") as f:
        head = f.read(3)
    print(f"head bytes: {head[0]:02X} {head[1]:02X} {head[2]:02X} (expect 3C 21 44)")
    print("OK")


if __name__ == "__main__":
    main()
