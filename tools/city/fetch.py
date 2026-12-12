"""Загрузить входы паспорта для сборки в отдельную папку. Обновление OSM требует нового паспорта."""
import json
from urllib.request import urlopen
from urllib.parse import urlencode
from hashlib import sha256
from pathlib import Path
import sys

passport = json.loads((Path(__file__).resolve().parents[2] / 'assets/map/nn-districts.json').read_text())
folder = Path(sys.argv[1])
folder.mkdir(parents=True, exist_ok=True)
for name, item in passport['files'].items():
    path = folder / name
    if path.exists():
        raw = path.read_bytes()
    else:
        if 'query' in item:
            query = item['query'].replace('[out:json]', '[out:json][date:"' + item['asOf'] + '"]')
            url = passport['mirrors'][0] + '?' + urlencode({'data': query})
        else:
            url = f"https://www.wikidata.org/wiki/Special:EntityData/{name.upper()}.json?revision={item['revision']}"
        with urlopen(url, timeout=180) as response:
            raw = response.read()
        if not json.loads(raw).get('entities') and not json.loads(raw).get('elements'):
            raise ValueError(name)
        path.write_bytes(raw)
    if sha256(raw).hexdigest() != item['sha256']:
        print('Отличается выгрузка, проверить дату, границы и состав перед обновлением паспорта:', name)
