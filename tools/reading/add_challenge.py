"""新增（或更新）一個月的閱讀挑戰賽：把題目 Excel 轉成共讀站用的資料。

最簡單的用法：雙擊專案資料夾裡的「新增閱讀挑戰賽.command」，照畫面回答幾個問題。

也可以直接下指令：
  python3 tools/reading/add_challenge.py --id 2027-03 --month "3 月" --title "海洋教育" \
      --subtitle "SDG14 保育海洋生態" --open 開幕測驗.xlsx --final 挑戰賽.xlsx --cover 主視覺.png

看得懂的 Excel 有兩種（都不用另外整理）：
  1. Wayground 匯入檔：Question Text／Option 1～5／Correct Answer／Time in seconds／Answer explanation
  2. 命題工作表：題號／題幹／選項1～5／正解／解析
只用 Python 內建功能；有給 --cover 時才需要 Pillow。
"""
import argparse, datetime, json, re, sys, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'app/src/data/reading-challenges'
TEX = ROOT / 'app/public/tex'
NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
ROUND_NAMES = {'open': '開幕小測驗', 'final': '月底挑戰賽'}


class Problem(Exception):
    """題目檔有問題，訊息直接給老師看。"""


def read_rows(path):
    """讀第一張工作表，回傳 [{欄位字母: 文字}]（依儲存格位置對欄，空白格不會錯位）。"""
    try:
        z = zipfile.ZipFile(path)
    except (OSError, zipfile.BadZipFile):
        raise Problem(f'打不開這個檔案：{path}\n請確認是 .xlsx 檔（不是 .xls 或 .csv）')
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(f'{NS}si'):
            # 注音標示（rPh）不要讀進來
            shared.append(''.join(t.text or '' for r in si if r.tag != f'{NS}rPh' for t in r.iter(f'{NS}t')))
    sheets = sorted((n for n in z.namelist() if re.fullmatch(r'xl/worksheets/sheet\d+\.xml', n)), key=lambda n: int(re.search(r'\d+', n).group()))
    rows = []
    for row in ET.fromstring(z.read(sheets[0])).iter(f'{NS}row'):
        cells = {}
        for c in row.findall(f'{NS}c'):
            col = re.match(r'[A-Z]+', c.get('r', '')).group()
            v = c.find(f'{NS}v')
            if c.get('t') == 's' and v is not None:
                text = shared[int(v.text)]
            elif c.get('t') == 'inlineStr':
                text = ''.join(t.text or '' for t in c.iter(f'{NS}t'))
            else:
                text = v.text if v is not None and v.text else ''
            cells[col] = text.strip()
        rows.append(cells)
    return rows


HEADERS = {
    'q': ['question text', '題幹', '題目'],
    'type': ['question type', '題型'],
    'answer': ['correct answer', '正解', '答案'],
    'time': ['time in seconds', '秒數'],
    'explain': ['answer explanation', '解析'],
}


def parse_quiz(path):
    rows = read_rows(path)
    for i, row in enumerate(rows):
        cols, options = {}, []
        for col, text in row.items():
            t = text.lower().replace(' ', ' ').strip()
            for key, names in HEADERS.items():
                if t in names:
                    cols[key] = col
            if re.fullmatch(r'(option|選項)\s*\d', t) or re.fullmatch(r'\([a-e]\)', t):
                options.append(col)
        if 'q' in cols and 'answer' in cols and len(options) >= 2:
            break
    else:
        raise Problem(f'{Path(path).name}：找不到標題列。需要「題幹（Question Text）、選項、正解（Correct Answer）」這幾欄')

    questions = []
    for n, row in enumerate(rows[i + 1:], 1):
        q = row.get(cols['q'], '')
        if not q:
            continue
        opts = [(c, row.get(c, '')) for c in options]
        filled = [t for _, t in opts if t]
        raw = row.get(cols['answer'], '')
        where = f'{Path(path).name} 第 {n} 題「{q[:14]}…」'
        if len(filled) < 2:
            raise Problem(f'{where}：選項少於兩個')
        if len(set(filled)) != len(filled):
            raise Problem(f'{where}：有兩個選項一模一樣')
        # 正解可能是數字（1 起算）、字母，或整句選項文字
        letter = re.fullmatch(r'\(?([A-Ea-e])\)?', raw)
        number = re.fullmatch(r'([1-5])(\.0)?', raw)
        if raw in filled and not number:
            answer = raw
        elif number or letter:
            k = int(number.group(1)) - 1 if number else 'abcde'.index(letter.group(1).lower())
            answer = opts[k][1] if k < len(opts) else ''
        else:
            answer = ''
        if not answer:
            raise Problem(f'{where}：看不懂正解「{raw}」（請填第幾個選項，或和選項一模一樣的文字；目前不支援複選題）')
        explain = row.get(cols.get('explain', ''), '')
        if re.match(r'^正解[：:]', explain):
            explain = ''  # 只是重複答案，不算解析
        item = {'q': q, 'options': filled, 'answer': filled.index(answer)}
        seconds = row.get(cols.get('time', ''), '')
        if re.fullmatch(r'\d+(\.0)?', seconds):
            item['time'] = int(float(seconds))
        if explain:
            item['explain'] = explain
        questions.append(item)
    if not questions:
        raise Problem(f'{Path(path).name}：沒有讀到任何題目')
    return questions


def save_cover(src, cid):
    try:
        from PIL import Image, ImageOps
    except ImportError:
        print('（這台電腦沒有 Pillow，先用預設圖；把圖交給 Claude 也可以處理）')
        return None
    name = f'quiz-{cid}.jpg'
    try:
        im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    except OSError:
        raise Problem(f'打不開主視覺圖片：{src}')
    ImageOps.fit(im, (1024, 576), Image.LANCZOS).save(TEX / name, quality=84, optimize=True)
    return name


def load(path, default):
    return json.loads(path.read_text('utf-8')) if path.exists() else default


def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', 'utf-8')


def add(cid, month=None, title=None, subtitle=None, rounds=None, cover=None, tex=None):
    if not re.fullmatch(r'20\d\d-(0[1-9]|1[0-2])(-[a-z0-9]+)?', cid):
        raise Problem(f'代號「{cid}」格式不對，要像 2027-03')
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f'{cid}.json'
    data = load(path, {'id': cid, 'month': '', 'title': '', 'subtitle': '', 'cover': 'quiz-blank.jpg', 'rounds': []})
    data['month'] = month or data['month'] or f'{int(cid[5:7])} 月'
    data['title'] = title or data['title']
    data['subtitle'] = subtitle if subtitle is not None else data['subtitle']
    if not data['title']:
        raise Problem('還沒有主題名稱')
    parsed = [(rid, parse_quiz(file)) for rid, file in (rounds or [])]  # 全部讀成功才開始寫檔
    for rid, questions in parsed:
        entry = {'id': rid, 'name': ROUND_NAMES.get(rid, rid), 'questions': questions}
        data['rounds'] = [r for r in data['rounds'] if r['id'] != rid] + [entry]
    data['rounds'].sort(key=lambda r: list(ROUND_NAMES).index(r['id']) if r['id'] in ROUND_NAMES else 9)
    if not data['rounds']:
        raise Problem('至少要有一個題目檔')
    if cover:
        data['cover'] = save_cover(cover, cid) or data['cover']
    if tex:
        data['cover'] = tex
    dump(path, data)
    index = load(OUT / 'index.json', {'challenges': []})
    index['challenges'] = sorted(set(index['challenges']) | {cid})
    dump(OUT / 'index.json', index)
    return data


def ask(prompt, default=''):
    hint = f'（直接按 Enter＝{default}）' if default else ''
    return input(f'{prompt}{hint}：').strip() or default


def ask_file(prompt):
    # 把檔案從 Finder 拖進視窗，路徑可能帶引號或反斜線跳脫
    raw = input(f'{prompt}\n  把檔案拖進這個視窗再按 Enter；沒有就直接按 Enter：').strip()
    if raw[:1] in '\'"' and raw[-1:] == raw[:1]:
        raw = raw[1:-1]
    return re.sub(r'\\(.)', r'\1', raw)


def interactive():
    print('\n📚 新增閱讀挑戰賽\n' + '─' * 32)
    today = datetime.date.today()
    cid = ask('哪一年哪一月？例如 2027-03', f'{today.year}-{today.month:02d}')
    old = load(OUT / f'{cid}.json', {})
    if old:
        print(f'  這個月已經有「{old["title"]}」，會更新它。')
    title = ask('主題名稱，例如 海洋教育', old.get('title', ''))
    subtitle = ask('副標題，例如 SDG14 保育海洋生態', old.get('subtitle', ''))
    rounds = [(rid, f) for rid, f in ((r, ask_file(f'\n「{n}」的題目 Excel')) for r, n in ROUND_NAMES.items()) if f]
    cover = ask_file('\n主視覺圖片（橫式；沒有會用預設圖）')
    data = add(cid, None, title, subtitle, rounds, cover or None)
    report(data)
    print('\n下一步：請 Claude「幫我檢查並發布共讀站的新主題」，網站就會更新。')


def report(data):
    print(f'\n✅ 完成：{data["month"]}「{data["title"]}」')
    for r in data['rounds']:
        print(f'   {r["name"]} {len(r["questions"])} 題，其中 {sum("explain" in q for q in r["questions"])} 題有解析')


def main():
    p = argparse.ArgumentParser(description='新增閱讀挑戰賽')
    p.add_argument('--id')
    for k in ('month', 'title', 'subtitle', 'open', 'final', 'cover', 'tex'):
        p.add_argument(f'--{k}')
    a = p.parse_args()
    try:
        if not a.id:
            return interactive()
        report(add(a.id, a.month, a.title, a.subtitle, [(r, getattr(a, r)) for r in ROUND_NAMES if getattr(a, r)], a.cover, a.tex))
    except Problem as e:
        print(f'\n⚠️  {e}\n（沒有改到任何檔案）')
        sys.exit(1)
    except (KeyboardInterrupt, EOFError):
        print('\n已取消')
        sys.exit(1)


if __name__ == '__main__':
    main()
