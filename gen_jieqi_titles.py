# -*- coding: utf-8 -*-
"""24节气毛笔字贴图：华文新魏深墨字（写在相框白边上），无阴影，6x4 sprite sheet。
渲染时按格子裁切，避免 24 个小文件与主包膨胀。

2026-12-07 v5（用户定案：两个字要「同高」、但不要把字放大得比另一个还大）：
  · 字号全表统一（SIZE=144），只在**竖直方向**把每个字的墨迹拉到同一高度 INK_H：
    宽度保持新魏原比例不变 → 「小」不会被等比放大成又宽又胖（v2 的问题），
    「大/雪」「小/寒」的顶边、底边则完全齐平（v3/v4 底对齐时「小」看着吊在下面，已废）。
  · 先按 SUPER=230（1.6 倍）渲染再缩，笔画边缘不糊。
  · 左缘固定 INK_LEFT（2x）、整组垂直居中 → 相册图里更靠左、上下留白对称。
"""
import os
from PIL import Image, ImageDraw, ImageFont

DST = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/超级舌阿蜥_微信小游戏端-1207/jieqi_titles'
FONT = 'C:/Windows/Fonts/STXINWEI.TTF'      # 华文新魏：毛笔魏碑风，比行楷更端正清朗
NAMES = [
    '立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑',
    '立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至','小寒','大寒'
]
COLS, ROWS = 6, 4
CW, CH = 360, 180         # 2x 分辨率（渲染端缩到 320x160 / 90x45，字不糊）
SIZE = 144                # 统一字号
SUPER = 230               # 1.6 倍超采样渲染，缩下来更脆
INK_H = 114               # 统一墨迹高度（2x）：只拉高，不拉宽
GAP = 14                  # 字与字的间隙（2x）
INK_LEFT = 6              # 整组字的左边缘在格内的位置（2x）


def _render(c, fsize):
    """按给定字号渲染单字并裁到墨迹紧贴（描边随字号等比，粗细一致）。"""
    im = Image.new('RGBA', (760, 760), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, fsize)
    sw = max(1, int(round(2 * fsize / SIZE)))
    d.text((380, 560), c, font=f, fill=(42, 34, 26, 255),
           stroke_width=sw, stroke_fill=(42, 34, 26, 255), anchor='ls')
    bb = im.getbbox()
    if bb is None:
        raise RuntimeError('空字: ' + c)
    return im.crop(bb)


def glyph_img(c):
    """单字：竖直方向拉到 INK_H，宽度按 SIZE 下的自然比例（不随高度一起放大）。"""
    g = _render(c, SUPER)
    w = max(1, int(round(g.width * SIZE / float(SUPER))))   # 144 号时的自然墨迹宽度
    return g.resize((w, INK_H), Image.LANCZOS)


SHEET_W, SHEET_H = CW * COLS, CH * ROWS
sheet = Image.new('RGBA', (SHEET_W, SHEET_H), (0, 0, 0, 0))
glyphs = {c: glyph_img(c) for c in sorted(set(''.join(NAMES)))}

for i, name in enumerate(NAMES):
    col, row = i % COLS, i // COLS
    ox, oy = col * CW, row * CH
    gs = [glyphs[c] for c in name]
    total = sum(g.width for g in gs) + GAP * (len(gs) - 1)
    if INK_LEFT + total > CW:
        raise RuntimeError('节气字超格: ' + name)
    y = (CH - INK_H) // 2                      # 等高 → 顶边、底边同时齐平，整组垂直居中
    x = INK_LEFT
    for g in gs:
        sheet.alpha_composite(g, (ox + x, oy + y))
        x += g.width + GAP

# 自检：24 格都必须有字且不得串格（曾因 ox 重复相加导致奇数格全空）
alpha = sheet.getchannel('A').load()
for i in range(len(NAMES)):
    ox, oy = (i % COLS) * CW, (i // COLS) * CH
    xs = [x for x in range(ox, ox + CW) for y in range(oy, oy + CH) if alpha[x, y] > 10]
    if not xs or max(xs) >= ox + CW or min(xs) < ox:
        raise RuntimeError('节气字串格: ' + NAMES[i])

os.makedirs(DST, exist_ok=True)
out = os.path.join(DST, 'sheet.png')
# 贴图要进主包：重采样后的 alpha 是连续值，PNG 压不动（315KB）。把 alpha 量化到 32 级
# （步长 8/255≈3%，最终显示尺寸下看不出台阶），文件立刻降到 ~245KB，省下主包空间。
_a = sheet.getchannel('A').point(lambda v: min(255, ((v + 4) // 8) * 8))
sheet.putalpha(_a)
sheet.save(out, optimize=True)
print('saved', out, sheet.size, os.path.getsize(out), 'bytes')
