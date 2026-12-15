# Нижний Новгород · Карты «Диспетчера 03»

Данные карт © [участники OpenStreetMap](https://www.openstreetmap.org/copyright).
Производная база доступна по [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
Map data © OpenStreetMap contributors. The derived database is available under ODbL 1.0.
The two road graphs in `maps/` can be read offline with `src/map/format.ts`.
Run `sha256sum -c SHA256SUMS` in the extracted directory to check all files.

- `nn-center` — Нагорная часть и Канавино. `nn-avtozavod` — Автозаводский и Ленинский районы.
- `maps/*.bin` — графы дорог и слои отрисовки DSPM. Координаты в полуметрах от северо-западного угла,
  на восток и юг. Длины дорог в сантиметрах. В `src/map/generated/` те же графы в base64,
  адреса и ориентиры по узлам. В `assets/map/` подложки кварталов и паспорта с запросами,
  датами и SHA-256. Для дорог выходная сумма относится к .bin, для адресов и ориентиров
  к модулю TypeScript, для кварталов к PNG.
- `content/geography/nn.json` — районы и привязка узлов. Отдельные сведения о населении взяты
  из Wikidata (CC0), ссылки на бюллетени Росстата есть у записей. Редакции и источники
  приведены в `assets/map/nn-districts.json`. Вымышленные больницы и подстанции в архив не входят.

## Как прочитать обе карты

После распаковки выполните в корне архива (Bun 1.3.11, интернет и установка пакетов не нужны)

```sh
sha256sum -c SHA256SUMS
bun tools/city/nodes.ts > nodes.json
bun -e 'import {readMap} from "./src/map/format"; for (const id of ["nn-center","nn-avtozavod"]) { const m = readMap(await Bun.file("maps/"+id+".bin").bytes()); console.log(m.id, m.nodes.x.length, m.edges.a.length) }'
```

## Как собрать новые слои

Работайте в отдельной копии. Команды перезаписывают модули и паспорта. Для второго района
замените значение id на `nn-avtozavod`. Новая выгрузка Overpass может отличаться от исходной.
Готовые данные выше позволяют использовать точный снимок без обращения к зеркалам.

```sh
id=nn-center
bun tools/map/fetch.ts "$id"
bun tools/map/build.ts "$id"
bun tools/map/fetch.ts "$id" --addr
bun tools/map/addr.ts "$id"
bun tools/map/fetch.ts "$id" --landmarks
bun tools/map/landmarks.ts "$id"
bun tools/map/blocks.ts "$id" --fetch
```

Для районов нужны Python 3, Shapely 2, pyproj 3 и Bun. Сначала выполните
`python3 tools/city/fetch.py map-src/nn`, затем `python3 tools/city/build.py map-src/nn`.
Сборщик принимает только входы с контрольными суммами из паспорта. Если зеркало вернуло
другие байты, проверьте изменения перед пересборкой. Сырые ответы сервисов в архив не входят.
