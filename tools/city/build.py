"""python3 tools/city/build.py map-src/nn — Python 3, Shapely 2, pyproj 3, Bun."""
from pathlib import Path
from hashlib import sha256
import json
import subprocess
import sys

from pyproj import Transformer
import shapely as geo
from shapely.ops import transform

ROOT = Path(__file__).resolve().parents[2]
passport = json.loads((ROOT / 'assets/map/nn-districts.json').read_text())['files']
project = Transformer.from_crs(4326, 6933, always_xy=True).transform  # равновеликая
groups = {'industrial': 0, 'railway': 0, 'port': 0, 'garages': 0, 'forest': 1,
          'grass': 1, 'cemetery': 1, 'residential': 2, 'commercial': 3, 'retail': 3}


def read(name):
    raw = (Path(sys.argv[1]) / name).read_bytes()
    if sha256(raw).hexdigest() != passport[name]['sha256']:
        raise ValueError('Другая выгрузка: ' + name)
    return json.loads(raw)


def boundary(obj):
    def rings(role):
        parts = [m for m in obj.get('members', [obj]) if m.get('role', 'outer') == role and m.get('geometry')]
        lines = [geo.LineString([(p['lon'], p['lat']) for p in m['geometry']]) for m in parts]
        return geo.union_all(list(geo.polygonize(lines).geoms))
    return rings('outer').difference(rings('inner'))


def population(qid):
    def entity(key):
        return read(key.lower())['entities'][key]
    values = []
    for claim in entity(qid)['claims']['P1082']:
        dates = claim.get('qualifiers', {}).get('P585', [])
        if not dates or claim['rank'] == 'deprecated':
            continue
        year = int(dates[0]['datavalue']['value']['time'][1:5])
        for ref in claim.get('references', []):
            for point in ref['snaks'].get('P248', []):
                key = point['datavalue']['value']['id']
                if key.lower() not in passport:
                    continue
                book = entity(key)
                title = book['labels']['ru']['value']
                url = book['claims']['P953'][0]['mainsnak']['datavalue']['value']
                if ('по муниципальным образованиям на 1 января ' + str(year) in title
                        and url.split('/')[2] in ('rosstat.gov.ru', 'www.gks.ru')):
                    values.append((year, int(claim['mainsnak']['datavalue']['value']['amount']), url))
    year, people, source = max(values)
    return dict(year=year, population=people, source=source)


def main():
    items = {}
    for name in passport:
        if name.startswith('land'):
            data = read(name)
            assert not data.get('remark')
            for obj in data['elements']:
                items[obj['type'], obj['id']] = obj
    parts = [[] for _ in range(4)]
    for item in items.values():
        tags = item.get('tags', {})
        group = groups.get(tags.get('landuse'))
        if group is None and (tags.get('leisure') == 'park' or tags.get('natural') == 'wood'):
            group = 1
        if group is not None:
            shape = boundary(item)
            if shape.area:
                parts[group].append(shape)
    land = [transform(project, geo.union_all(group)) for group in parts]
    districts, shapes = [], []
    for obj in sorted(read('districts.json')['elements'], key=lambda r: r['tags']['name']):
        shape = boundary(obj)
        assert shape.area and shape.is_valid
        shapes.append(shape)
        area = transform(project, shape)
        # Пересечения не удваивают вес земли. Приоритет у более мелких деловых и зелёных участков.
        sizes = [0.0] * 4
        rest = area
        for i in [3, 1, 0, 2]:
            sizes[i] = rest.intersection(land[i]).area
            rest = rest.difference(land[i])
        shares = [round(x / sum(sizes) * 100, 2) for x in sizes]
        district = dict(id=obj['id'], name=obj['tags']['name'], area=round(area.area / 1e6, 2),
                        shares=shares, kind=shares.index(max(shares)) if max(shares) > 40 else 4,
                        **population(obj['tags']['wikidata']))
        print(district['name'], district['area'], shares, district['year'], flush=True)
        districts.append(district)
    maps = {}
    for m in json.loads(subprocess.check_output(['bun', 'tools/city/nodes.ts'], cwd=ROOT)):
        frame = geo.box(*m['bounds'])
        points = geo.points(m['nodes'])
        codes = ['-'] * len(points)
        labels = []
        for i, shape in enumerate(shapes):
            inside = shape.intersection(frame)
            for j in geo.covers(shape, points).nonzero()[0]:
                codes[j] = str(i)
            if not inside.area:
                continue
            w, s, e, n = frame.bounds
            center = max(geo.get_parts(inside), key=lambda g: g.area).representative_point()
            labels.append(dict(index=i, share=round(100 * inside.area / frame.area, 2),
                               x=round((center.x-w)/(e-w), 5), y=round((n-center.y)/(n-s), 5)))
        print(m['id'], 'без района', codes.count('-'), flush=True)
        maps[m['id']] = dict(at=''.join(codes), labels=labels)
    result = dict(id='nn', area=round(transform(project, geo.union_all(shapes)).area / 1e6, 2),
                  districts=districts, maps=maps, **population('Q891'))
    (ROOT / 'content/geography/nn.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
