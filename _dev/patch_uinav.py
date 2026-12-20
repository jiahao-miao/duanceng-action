#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把扩展面板的顶部 tab 改成左侧竖排导航栏（统一「导航栏在左边」）。"""
import os
import re

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
CSS = os.path.join(ROOT, "_dev", "expansion.css")

OLD_TABS = """.exp-tabs {
  display: flex;
  gap: 6px;
  margin-left: 10px;
  flex-wrap: wrap;
}"""

NEW_TABS = """/* 主体：左侧导航栏 + 右侧内容区 */
.exp-main {
  flex: 1 1 auto;
  display: flex;
  min-height: 0;
}

.exp-tabs {
  flex: 0 0 auto;
  width: 98px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 12px 0;
  background: linear-gradient(180deg, rgba(0, 0, 0, .34), rgba(0, 0, 0, .16));
  border-right: 1px solid var(--exp-line);
  overflow-y: auto;
  overflow-x: hidden;
}

.exp-tabs::-webkit-scrollbar {
  width: 0;
}"""

OLD_TAB = """.exp-tab {
  padding: 6px 13px;
  font-size: 12px;
  letter-spacing: 1px;
  color: var(--exp-muted);
  background: rgba(255, 255, 255, .045);
  border: 1px solid transparent;
  cursor: pointer;
  transition: .14s;
  white-space: nowrap;
}"""

NEW_TAB = """.exp-tab {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 13px 11px;
  font-size: 12.5px;
  letter-spacing: 1px;
  color: var(--exp-muted);
  background: transparent;
  border: 0;
  border-left: 3px solid transparent;
  cursor: pointer;
  transition: .14s;
  text-align: left;
  white-space: nowrap;
}

.exp-tab i {
  font-style: normal;
  font-size: 15px;
  width: 17px;
  text-align: center;
  opacity: .8;
}"""

OLD_SEL = """.exp-tab.sel {
  color: #12160f;
  background: var(--exp-orange);
  border-color: var(--exp-orange);
  font-weight: 700;
}"""

NEW_SEL = """.exp-tab.sel {
  color: #10150a;
  background: linear-gradient(90deg, var(--exp-orange), var(--exp-orange-2));
  border-left-color: var(--exp-lime);
  font-weight: 700;
}

.exp-tab.sel i {
  opacity: 1;
}"""

# 小屏适配里给 tabs 更窄
OLD_MEDIA = """  .exp-head {
    padding: 8px 13px;
    gap: 10px;
  }"""
NEW_MEDIA = """  .exp-head {
    padding: 8px 13px;
    gap: 10px;
  }

  .exp-tabs {
    width: 76px;
    padding: 6px 0;
  }

  .exp-tab {
    padding: 9px 8px;
    font-size: 11px;
    gap: 6px;
  }

  .exp-tab i {
    font-size: 13px;
    width: 14px;
  }"""


def main() -> None:
    with open(CSS, "r", encoding="utf-8") as f:
        css = f.read()

    before = len(css)
    ok = 0
    for desc, old, new in [
        ("tabs 容器", OLD_TABS, NEW_TABS),
        ("tab 按钮", OLD_TAB, NEW_TAB),
        ("tab 选中态", OLD_SEL, NEW_SEL),
        ("小屏适配", OLD_MEDIA, NEW_MEDIA),
    ]:
        if old in css:
            css = css.replace(old, new, 1)
            ok += 1
            print(f"  [OK] {desc}")
        else:
            print(f"  [跳过] 未匹配: {desc}")

    with open(CSS, "w", encoding="utf-8", newline="") as f:
        f.write(css)

    print(f"\nCSS {before} -> {len(css)} 字节，替换 {ok}/4")


if __name__ == "__main__":
    main()
