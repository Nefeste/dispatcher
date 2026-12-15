"""Собрать открытый архив обеих карт из файлов игры. Python 3, без сети."""
import base64
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[2]
# Только данные местности и зависимости сборщиков. Не копируем каталоги целиком.
SHARED = (
    'tools/map/areas.ts', 'tools/map/fetch.ts', 'tools/map/build.ts', 'tools/map/addr.ts',
    'tools/map/landmarks.ts', 'tools/map/blocks.ts',
    'tools/city/fetch.py', 'tools/city/build.py', 'tools/city/nodes.ts',
    'src/map/format.ts', 'src/map/load.ts', 'src/map/address.ts', 'src/map/landmarks.ts',
    'src/engine/core/hash.ts', 'src/ui/map/palette.ts', 'src/ui/theme.ts',
    'assets/map/nn-districts.json', 'content/geography/nn.json',
)


def digest(data):
    return sha256(data).hexdigest()


def collect():
    files = {path: (ROOT / path).read_bytes() for path in SHARED}
    files['README.md'] = (ROOT / 'tools/map/archive.md').read_bytes()
    geography = json.loads(files['content/geography/nn.json'])
    for area in ('nn-center', 'nn-avtozavod'):
        for layer in ('', '.addr', '.landmarks', '.blocks'):
            prefix = area + layer
            passport = f'assets/map/{prefix}.json'
            files[passport] = (ROOT / passport).read_bytes()
            meta = json.loads(files[passport])
            if meta['id'] != area or meta['licence'] != 'ODbL-1.0':
                raise ValueError(passport)
            path = (f'assets/map/{prefix}.png' if layer == '.blocks'
                    else f'src/map/generated/{prefix}.ts')
            data = files[path] = (ROOT / path).read_bytes()
            output = meta if layer == '.blocks' else meta['output']
            if not layer:
                # Паспорт дорог подписывает распакованный граф, а не текст модуля.
                chunks = re.findall(rb"'([A-Za-z0-9+/=]+)'", data)
                data = files[f'maps/{area}.bin'] = base64.b64decode(b''.join(chunks), validate=True)
                if len(geography['maps'][area]['at']) != output['nodes']:
                    raise ValueError('Узлы районов: ' + area)
            if output.get('file', path) != path or digest(data) != output['sha256']:
                raise ValueError('Не совпадает с паспортом: ' + path)
    files['SHA256SUMS'] = ''.join(f'{digest(files[p])}  {p}\n' for p in sorted(files)).encode()
    return files


def publish(path):
    files = collect()
    with ZipFile(path, 'w') as archive:
        for name in sorted(files):
            entry = ZipInfo(name)  # фиксированное время, одинаковый порядок и права
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, files[name], compress_type=ZIP_DEFLATED)
    print(digest(path.read_bytes()), path)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('python3 tools/map/publish.py maps.zip')
    publish(Path(sys.argv[1]))
