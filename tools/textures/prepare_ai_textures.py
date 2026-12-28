"""把 AI 生成的材質（素材/AI生成素材/）整理成網站用的貼圖（app/public/tex/）。
做三件事：壓平大範圍明暗（重複貼時才不會看到一塊一塊）、修接縫、縮小壓縮。
用法（在專案資料夾）：python3 tools/textures/prepare_ai_textures.py   需要 Pillow
"""
from PIL import Image, ImageFilter, ImageChops, ImageEnhance
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, '素材', 'AI生成素材')
OUT = os.path.join(ROOT, 'app', 'public', 'tex')
os.makedirs(OUT, exist_ok=True)


def load(name, mode='RGB'):
    return Image.open(os.path.join(SRC, name + '.png')).convert(mode)


def flatten(im, radius=90, amount=0.85):
    """減去大範圍的明暗起伏，保留細節（邊緣先環繞延伸，模糊才不會有框）"""
    w, h = im.size
    big = Image.new('RGB', (w * 3, h * 3))
    for i in range(3):
        for j in range(3):
            big.paste(im, (i * w, j * h))
    low = big.filter(ImageFilter.GaussianBlur(radius)).crop((w, h, w * 2, h * 2))
    mean = low.resize((1, 1), Image.BOX).resize((w, h))
    diff = ImageChops.add(ImageChops.subtract(im, low, 1, 128), mean, 1, -128)
    return Image.blend(im, diff, amount)


def seamless(im, band=0.12):
    """邊緣和「錯位半張」的自己交叉淡化，四邊就接得起來"""
    w, h = im.size
    off = ImageChops.offset(im, w // 2, h // 2)
    b = int(min(w, h) * band)
    mask = Image.new('L', (w, h), 255)
    px = mask.load()
    for y in range(h):
        dy = min(y, h - 1 - y)
        for x in range(w):
            d = min(x, w - 1 - x, dy)
            if d < b:
                px[x, y] = int(255 * (d / b))
    return Image.composite(im, off, mask)


def save(im, name, size=512, q=82):
    if isinstance(size, int):
        size = (size, size)
    im = im.resize(size, Image.LANCZOS)
    if im.mode == 'RGBA':
        im.save(os.path.join(OUT, name + '.webp'), quality=q, method=6)
        f = name + '.webp'
    else:
        im.save(os.path.join(OUT, name + '.jpg'), quality=q, optimize=True)
        f = name + '.jpg'
    print(f, im.size, os.path.getsize(os.path.join(OUT, f)) // 1024, 'KB')


# ---------- 會重複貼的材質 ----------
for n, (flat, seam, bright, size) in {
    'granite': (1.0, True, 1.0, 512), 'terrazzo': (0.7, False, 1.08, 512), 'track': (1.0, True, 1.0, 512),
    'turf': (1.0, True, 0.92, 512), 'lawn': (0.9, True, 1.15, 512), 'concrete': (0.95, True, 1.0, 512),
    'brick': (0.9, False, 1.75, 512), 'stone': (0.5, True, 1.1, 512), 'plaster': (0.6, True, 1.0, 512),
    'roof': (0.8, False, 1.0, 512), 'deck': (0.5, False, 1.0, 512), 'asphalt': (0.9, True, 1.05, 512),
    'courtgreen': (0.8, True, 1.0, 512), 'soil': (0.8, True, 1.25, 256), 'woodlight': (0.6, True, 1.0, 256),
    'rust': (0.3, False, 1.0, 512),
}.items():
    im = load('t_' + n)
    if flat:
        im = flatten(im, amount=flat)
    if seam:
        im = seamless(im)
    if bright != 1:
        im = ImageEnhance.Brightness(im).enhance(bright)
    save(im, n, size)
save(load('i_floor'), 'woodfloor', 512)
strip = load('s_canopy')
save(strip, 'canopy', (1024, 128), 82)

# ---------- 門窗、室內 ----------
save(load('f_window'), 'window', (768, 512), 80)
save(load('f_winext'), 'winext', (768, 512), 80)
save(load('f_door'), 'door', (384, 684), 80)
save(load('i_mural'), 'mural', (1536, 658), 80)
save(load('i_shelf'), 'shelf', (768, 512), 82)
save(load('i_sign'), 'readsign', (1024, 256), 85)

# ---------- 去背植物：裁到實際範圍，底部貼齊 ----------
for n, size in (('leafbroad', 512), ('leafbanyan', 512), ('juniper', (384, 512)), ('banana', 512),
                ('rice', (512, 256)), ('shrub', (512, 192)), ('grass', (256, 128))):
    im = load('c_' + n, 'RGBA')
    box = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    save(im.crop(box), n, size, 80)
im = load('g_leaves', 'RGBA')
save(im, 'leaves', 256, 85)

# ---------- 天空與遠山：左右接縫處淡化，裁掉太高的天空 ----------
sky = load('p_sky')
w, h = sky.size
band = w // 24
edge = sky.crop((0, 0, band, h))
right = sky.crop((w - band, 0, w, h))
grad = Image.linear_gradient('L').rotate(90).resize((band, h))
sky.paste(Image.composite(edge.transpose(Image.FLIP_LEFT_RIGHT), right, grad), (w - band, 0))
save(sky, 'sky', (4096, 1024), 80)

# 吹落葉的防水布、閱讀挑戰賽各月主視覺（quiz-blank 給還沒做主視覺的新主題用）
save(load('t_tarp'), 'tarp', 512)
for k in ('sep', 'oct', 'nov', 'blank'):
    save(load('q_' + k), 'quiz-' + k, (1024, 576), 84)


# ---------- 仙草花：AI 把「透明格子」畫成白灰底，自己去背；邊緣往內收 1 像素，顏色往外補，才不會有白邊 ----------
im = load('c_xiancao')
r, g, b = im.split()
hi = ImageChops.lighter(ImageChops.lighter(r, g), b)
lo = ImageChops.darker(ImageChops.darker(r, g), b)
colour = ImageChops.subtract(hi, lo).point(lambda v: 255 if v > 22 else 0)   # 有顏色的＝植物
dark = lo.point(lambda v: 255 if v < 185 else 0)
alpha = ImageChops.lighter(colour, dark).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
solid = Image.composite(im, Image.new('RGB', im.size), alpha.point(lambda v: 255 if v > 200 else 0)).convert('RGBA')
solid.putalpha(alpha.point(lambda v: 255 if v > 200 else 0))
fill = Image.new('RGBA', im.size, (120, 110, 90, 255))
for rad in (24, 10, 4, 2):
    pre = solid.convert('RGBa').filter(ImageFilter.GaussianBlur(rad)).convert('RGBA')
    pre.putalpha(pre.getchannel('A').point(lambda v: 255 if v > 8 else 0))
    fill.alpha_composite(pre)
fill.alpha_composite(solid)
fill.putalpha(alpha)
save(fill.crop(alpha.point(lambda v: 255 if v > 40 else 0).getbbox()), 'xiancao', (640, 456), 84)

# ---------- 雞舍木板：裁成剛好 7 片，左右接縫淡化（重複貼用） ----------
im = load('t_pine')
w, h = im.size
im = im.crop((0, int(h * 0.0067), w, int(h * 0.9767)))
band = w // 8
right = im.crop((w - band, 0, w, im.height))
im = im.crop((0, 0, w - band, im.height))
grad = Image.linear_gradient('L').rotate(90).resize((band, im.height))
im.paste(Image.composite(im.crop((0, 0, band, im.height)), right, grad), (0, 0))
im = ImageEnhance.Brightness(ImageEnhance.Color(im).enhance(0.82)).enhance(0.86)
save(im, 'pine', 512)

# ---------- 雞舍招牌：從實景照片裁，轉正、去掉橢圓外的木板 ----------
from PIL import ImageDraw
src = os.path.join(ROOT, '素材', '第一輪素材', 'S__168706089_0.jpg')
if os.path.exists(src):
    im = Image.open(src).convert('RGB')
    k = im.width / 1500
    quad = [v * k for v in (446, 339, 446, 409, 639, 421, 639, 354)]  # 左上、左下、右下、右上
    sign = im.transform((512, 192), Image.QUAD, quad, Image.BICUBIC).convert('RGBA')
    m = Image.new('L', (1024, 384), 0)
    ImageDraw.Draw(m).ellipse((10, 10, 1014, 374), fill=255)
    sign.putalpha(m.resize((512, 192), Image.LANCZOS))
    sign.save(os.path.join(ROOT, 'app', 'public', 'textures', 'coop-sign.png'), optimize=True)
