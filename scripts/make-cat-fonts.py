"""Makes the fonts that let iOS move the cat along the Live Activity's progress bar (assets/widget/DaymarkCat*.ttf).

iOS suspends the app in the background, but keeps ticking countdown text. In these fonts a countdown is
invisible until its last N seconds, when the whole "0:42" turns into the running cat (two alternating
poses), and "0:00" is invisible again. One countdown per step of the bar makes the cat run along it.

Run: pip install fonttools pillow && python3 scripts/make-cat-fonts.py
"""
import io
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables.sbixGlyph import Glyph
from fontTools.ttLib.tables.sbixStrike import Strike
from PIL import Image

# Seconds each step lasts; keep in step with catSteps in src/platform/liveActivity/FocusActivity.tsx.
STEPS = [10, 30, 60, 120, 180, 300, 600, 900, 1200]
EM = 1000
PPEM = 60  # pixels per em: sharp at 20 pt on a 3x screen
root = Path(__file__).resolve().parent.parent
names = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']


def poses():
    cat = Image.open(root / 'assets/mascots/cat-run.png').convert('RGBA')
    height = round(PPEM * 0.86)
    width = round(cat.width * height / cat.height)
    canvas = (width + 4, PPEM)
    result = []
    for angle, lift in ((1, 0), (-5, 5)):  # on the ground, then mid-leap
        turned = cat.rotate(angle, Image.BICUBIC).resize((width, height), Image.LANCZOS)
        image = Image.new('RGBA', canvas)
        image.alpha_composite(turned, (2, PPEM - height - lift))
        data = io.BytesIO()
        image.quantize(128, method=Image.Quantize.FASTOCTREE).save(data, 'PNG')
        result.append(data.getvalue())
    return canvas[0] * EM // PPEM, result


def build(step, width, images):
    glyphs = ['.notdef', 'space', 'colon', *names, 'catA', 'catB']
    font = FontBuilder(EM, isTTF=True)
    font.setupGlyphOrder(glyphs)
    cmap = {0x20: 'space', 0xA0: 'space', 0x3A: 'colon', 0x2236: 'colon'}
    for digit, name in enumerate(names):
        cmap[0x30 + digit] = cmap[0x966 + digit] = name
    font.setupCharacterMap(cmap)
    empty = TTGlyphPen(None).glyph()
    pen = TTGlyphPen(None)  # the bitmap replaces this box; it only tells iOS how much room the cat needs
    for i, point in enumerate([(0, 0), (0, EM), (width, EM), (width, 0)]):
        (pen.lineTo if i else pen.moveTo)(point)
    pen.closePath()
    box = pen.glyph()
    font.setupGlyf({name: box if name.startswith('cat') else empty for name in glyphs})
    font.setupHorizontalMetrics({name: (width if name.startswith('cat') else 0, 0) for name in glyphs})
    font.setupHorizontalHeader(ascent=EM, descent=0)
    family = f'DaymarkCat{step}'
    font.setupNameTable({'familyName': family, 'styleName': 'Regular', 'uniqueFontIdentifier': family, 'fullName': family,
                         'psName': family, 'version': 'Version 1.0'})
    font.setupOS2(sTypoAscender=EM, sTypoDescender=0, sTypoLineGap=0, usWinAscent=EM, usWinDescent=0)
    font.setupPost()
    strings = []
    for left in range(1, step + 1):
        text = f'{left // 60}:{left % 60:02d}'
        strings.append('sub ' + ' '.join('colon' if c == ':' else names[int(c)] for c in text) + f" by cat{'AB'[left % 2]};")
    d = '@digit'
    addOpenTypeFeaturesFromString(font.font, f"""
languagesystem DFLT dflt; languagesystem latn dflt;
{d} = [{' '.join(names)}];
lookup CAT {{ {' '.join(strings)} }} CAT;
lookup WHOLE {{
  # Only a whole m:ss or mm:ss counts, never the end of 12:05 or part of 1:05:00.
  ignore sub [{d} colon] {d}';
  ignore sub {d}' colon {d} {d} colon, {d}' {d} colon {d} {d} colon;
  sub {d}' lookup CAT colon' {d}' {d}';
  sub {d}' lookup CAT {d}' colon' {d}' {d}';
}} WHOLE;
feature ccmp {{ lookup WHOLE; }} ccmp;
feature liga {{ lookup WHOLE; }} liga;
""")
    sbix = newTable('sbix')
    sbix.version, sbix.flags = 1, 1
    strike = Strike(ppem=PPEM, resolution=72)
    for name in glyphs:
        strike.glyphs[name] = Glyph(glyphName=name)
    for name, data in zip(('catA', 'catB'), images):
        strike.glyphs[name] = Glyph(glyphName=name, graphicType='png ', imageData=data, originOffsetX=0, originOffsetY=0)
    sbix.strikes = {PPEM: strike}
    font.font['sbix'] = sbix
    path = root / f'assets/widget/{family}.ttf'
    font.save(path)
    print(path.name, path.stat().st_size // 1024, 'KB')


cat_width, pngs = poses()
for seconds in STEPS:
    build(seconds, cat_width, pngs)
