# -*- coding: utf-8 -*-
"""隶书开场字幕 v2：华文隶书无黑描边 + 柔和投影 + 字间距 + 英文一并烤进图。"""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FONT_CN = 'C:/Windows/Fonts/STLITI.TTF'      # 华文隶书：纤细精致
FONT_EN = 'C:/Windows/Fonts/arial.ttf'       # 英文用干净细体
DST = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/超级舌阿蜥_微信小游戏端-1207/stage_intro'
os.makedirs(DST, exist_ok=True)

titles = [
    ('森林', 'FOREST', 'forest'), ('农村', 'COUNTRYSIDE', 'rural'),
    ('上海', 'SHANGHAI', 'shanghai'), ('杭州', 'HANGZHOU', 'hangzhou'),
    ('广州', 'GUANGZHOU', 'guangzhou'), ('香港', 'HONG KONG', 'hongkong'),
    ('迪拜', 'DUBAI', 'dubai'), ('东京', 'TOKYO', 'tokyo'),
    ('巴黎', 'PARIS', 'paris'), ('纽约', 'NEW YORK', 'newyork'),
    ('墨西哥城', 'MEXICO CITY', 'mexicocity'), ('台北夜市', 'TAIPEI NIGHT', 'taipeinight'),
]

SCALE = 3
CN_SIZE = 62 * SCALE       # 中文字号
EN_SIZE = 13 * SCALE       # 英文缩小，作为副标题
CN_GAP = int(CN_SIZE * 0.14)   # 字间距缩小（原 0.30）
EN_GAP = int(EN_SIZE * 0.16)
PAD = int(CN_SIZE * 0.45)
EN_TOP_GAP = -int(CN_SIZE * 0.11)  # 英文上移贴近中文（原 +0.05），中文实际字底 PAD+159 不重叠
SHADOW_BLUR = 7 * SCALE
SHADOW_OFF = 3 * SCALE

font_cn = ImageFont.truetype(FONT_CN, CN_SIZE)
font_en = ImageFont.truetype(FONT_EN, EN_SIZE)

def text_w(font, s, gap):
    widths = [font.getbbox(c)[2] - font.getbbox(c)[0] for c in s]
    return sum(widths) + gap * max(0, len(s) - 1), widths

for title, en, slug in titles:
    cn_w, cn_widths = text_w(font_cn, title, CN_GAP)
    en_w, en_widths = text_w(font_en, en, EN_GAP)
    W = max(cn_w, en_w) + PAD * 2
    H = CN_SIZE + EN_TOP_GAP + EN_SIZE + PAD * 2 + SHADOW_OFF
    cn_y = PAD
    en_y = PAD + CN_SIZE + EN_TOP_GAP

    # 投影层：整块文字的柔和暗影（不是黑描边）
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    x = PAD + (cn_w - cn_w) / 2
    for ch, cw in zip(title, cn_widths):
        bbox = font_cn.getbbox(ch)
        sd.text((x - bbox[0], cn_y - bbox[1] + SHADOW_OFF), ch, font=font_cn, fill=(0, 0, 0, 150))
        x += cw + CN_GAP
    x = PAD + (max(cn_w, en_w) - en_w) / 2
    for ch, cw in zip(en, en_widths):
        bbox = font_en.getbbox(ch)
        sd.text((x - bbox[0], en_y - bbox[1] + SHADOW_OFF), ch, font=font_en, fill=(0, 0, 0, 140))
        x += cw + EN_GAP
    shadow = shadow.filter(ImageFilter.GaussianBlur(SHADOW_BLUR))

    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    img = Image.alpha_composite(img, shadow)
    d = ImageDraw.Draw(img)
    # 中文：纯白填充，无描边
    x = PAD + (max(cn_w, en_w) - cn_w) / 2
    for ch, cw in zip(title, cn_widths):
        bbox = font_cn.getbbox(ch)
        d.text((x - bbox[0], cn_y - bbox[1]), ch, font=font_cn, fill=(255, 255, 255, 255))
        x += cw + CN_GAP
    # 英文：白色 + 极细深色描边保证在亮背景上可读
    x = PAD + (max(cn_w, en_w) - en_w) / 2
    for ch, cw in zip(en, en_widths):
        bbox = font_en.getbbox(ch)
        d.text((x - bbox[0], en_y - bbox[1]), ch, font=font_en, fill=(255, 255, 255, 255),
               stroke_width=max(1, int(EN_SIZE * 0.06)), stroke_fill=(40, 48, 60, 220))
        x += cw + EN_GAP

    bbox = img.getbbox()
    if bbox: img = img.crop(bbox)
    out = os.path.join(DST, 'title_' + slug + '.png')
    img.save(out)
    print('%-6s %-12s -> %-20s %s' % (title, en, os.path.basename(out), img.size))

# 总览预览
prev = Image.new('RGB', (960, 900), (72, 92, 125))
d = ImageDraw.Draw(prev)
x, y = 30, 30
for title, en, slug in titles:
    im = Image.open(os.path.join(DST, 'title_' + slug + '.png'))
    im.thumbnail((290, 150), Image.LANCZOS)
    if x + im.width > 930: x = 30; y += 170
    prev.paste(im, (x, y), im)
    x += 310
prev.save('/tmp/intro_titles_v2_preview.png')
print('预览 /tmp/intro_titles_v2_preview.png')
