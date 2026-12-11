// из anamnez: plugins/with-release-no-internet.js @ d05c615
// Сеть в релизе нужна только сборке с включённым RuStore Pay (В5, docs/05-process.md).
//
// blockedPermissions в app.json убрал бы INTERNET из обеих сборок, а отладочной он нужен,
// чтобы брать код у Metro. Поэтому разрешения вырезаются манифестом варианта release:
// сборщик манифестов Android сливает android/app/src/release/AndroidManifest.xml поверх
// основного, и tools:node="remove" убирает разрешение — в том числе пришедшее из библиотек.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const REMOVED = ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE', 'android.permission.RECEIVE_BOOT_COMPLETED'];

const manifest = removed => `<?xml version="1.0" encoding="utf-8"?>
<!-- Создано plugins/with-release-no-internet.js. Не править руками. -->
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
${removed.map(p => `    <uses-permission android:name="${p}" tools:node="remove" />`).join('\n')}
</manifest>
`;

const withReleaseNoInternet = config => withDangerousMod(config, ['android', async c => {
  const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'release');
  fs.mkdirSync(dir, { recursive: true });
  const pay = process.env.EXPO_PUBLIC_STORE !== 'other' && Boolean(process.env.EXPO_PUBLIC_RUSTORE_APP_ID?.trim());
  fs.writeFileSync(path.join(dir, 'AndroidManifest.xml'), manifest(pay ? [] : REMOVED));
  return c;
}]);

module.exports = withReleaseNoInternet;
module.exports.REMOVED = REMOVED;
