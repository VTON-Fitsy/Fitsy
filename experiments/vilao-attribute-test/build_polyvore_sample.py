"""Lấy mẫu Polyvore cho bài đo thuộc tính: N outfit (tập disjoint test), mỗi outfit 1 món,
xoay vòng theo 6 loại của Fitsy để mẫu cân bằng. Ghi ảnh + manifest.json vào thư mục đích.

Nguồn công khai: owj0421/polyvore-outfits (danh sách outfit) và owj0421/polyvore (ảnh + nhãn món),
lấy qua datasets-server của Hugging Face, không cần tải cả parquet.

python -I build_polyvore_sample.py OUT_DIR [N_OUTFITS=100]
"""
import json
import random
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

OUTFITS_URL = 'https://huggingface.co/datasets/owj0421/polyvore-outfits/resolve/main/disjoint_default/test.json'
FILTER_URL = 'https://datasets-server.huggingface.co/filter'

# Nhãn semantic_category của Polyvore -> loại của Fitsy.
CATEGORY_MAP = {
    'tops': 'tops', 'outerwear': 'outerwear', 'bottoms': 'bottoms', 'all-body': 'onepiece',
    'shoes': 'shoes', 'bags': 'accessories', 'accessories': 'accessories', 'hats': 'accessories',
    'jewellery': 'accessories', 'sunglasses': 'accessories', 'scarves': 'accessories',
}
ROTATION = ['tops', 'bottoms', 'shoes', 'outerwear', 'onepiece', 'accessories']


def get_json(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as res:
                return json.load(res)
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))


def item_row(item_id):
    query = urllib.parse.urlencode({
        'dataset': 'owj0421/polyvore', 'config': 'default', 'split': 'data',
        'where': f"\"item_id\"='{item_id}'", 'length': 1,
    })
    rows = get_json(f'{FILTER_URL}?{query}').get('rows', [])
    return rows[0]['row'] if rows else None


def main():
    out = Path(sys.argv[1])
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 100
    (out / 'images').mkdir(parents=True, exist_ok=True)
    outfits = get_json(OUTFITS_URL)
    random.Random(42).shuffle(outfits)
    manifest = []
    for outfit in outfits:
        if len(manifest) >= n:
            break
        target = ROTATION[len(manifest) % len(ROTATION)]
        counts = {c: sum(1 for m in manifest if m['category'] == c) for c in ROTATION}
        rows = []
        for item in outfit['items']:
            row = item_row(item['item_id'])
            if row and CATEGORY_MAP.get(row.get('category', '')):
                rows.append(row)
                if CATEGORY_MAP[row['category']] == target:
                    break
        # Đúng loại cần thì lấy; không có thì lấy loại đang ít nhất trong mẫu (tránh túi xách áp đảo).
        row = min(rows, key=lambda r: (CATEGORY_MAP[r['category']] != target, counts[CATEGORY_MAP[r['category']]]), default=None)
        if not row:
            continue
        path = out / 'images' / f"{row['item_id']}.jpg"
        urllib.request.urlretrieve(row['image']['src'], path)
        manifest.append({
            'outfit_id': outfit['set_id'], 'item_id': row['item_id'], 'image': str(path.name),
            'polyvore_category': row['category'], 'category': CATEGORY_MAP[row['category']],
            'url_name': row.get('url_name') or '', 'title': row.get('title') or '', 'description': (row.get('description') or '')[:400],
        })
        print(len(manifest), row['category'], row.get('url_name'), flush=True)
    (out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
