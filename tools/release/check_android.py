"""Два чистых Expo prebuild без ключей и Gradle. Запуск из корня после npm ci."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
ANDROID = '{http://schemas.android.com/apk/res/android}'
TOOLS = '{http://schemas.android.com/tools}'
APP_ID = '123456789'  # только для локального prebuild
SCHEME = 'gornitsadispatcherpay'
PACKAGE = 'games.gornitsa.dispatcher'
NETWORK = {'android.permission.' + name for name in ('INTERNET', 'ACCESS_NETWORK_STATE', 'RECEIVE_BOOT_COMPLETED')}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def backup(main, app):
    check(app.get(ANDROID + 'allowBackup') == 'true', 'Отключена копия Android')
    expected = [('database', name) for name in ('RKStorage', 'RKStorage-journal', 'RKStorage-wal')]
    for attr, filename, sections in (
        ('fullBackupContent', 'dispatcher_backup_rules', ['.']),
        ('dataExtractionRules', 'dispatcher_data_extraction_rules', ['cloud-backup', 'device-transfer']),
    ):
        check(app.get(ANDROID + attr) == '@xml/' + filename, attr)
        xml = ET.parse(main / 'res/xml' / (filename + '.xml'))
        for section in sections:
            rules = xml.find(section)
            check(rules is not None, section)
            entries = [(x.get('domain'), x.get('path')) for x in rules if x.tag == 'include']
            check(sorted(entries) == sorted(expected) and len(rules) == len(expected), f'{filename}: {section}')


def inspect(project, paid):
    expo = json.loads((ROOT / 'app.json').read_text())['expo']
    app = project / 'android/app'
    main = app / 'src/main'
    gradle = (app / 'build.gradle').read_text()
    for key, value in [('applicationId', PACKAGE), ('versionName', expo['version']), ('versionCode', expo['android']['versionCode'])]:
        check(re.search(rf"""^\s*{key}\s+['"]?{re.escape(str(value))}['"]?\s*$""", gradle, re.M), key)
    manifest = ET.parse(main / 'AndroidManifest.xml')
    application = manifest.find('application')
    check(application is not None, 'Нет application')
    backup(main, application)
    meta = {v.get(ANDROID + 'name'): v.get(ANDROID + 'value') for v in application.findall('meta-data')}
    check(meta.get('console_app_id_value') == (APP_ID if paid else None), 'Номер приложения')
    check(meta.get('sdk_pay_scheme_value') == (SCHEME if paid else None), 'Схема RuStore')
    activity = next(a for a in application.findall('activity') if a.get(ANDROID + 'name') == '.MainActivity')
    schemes = [v.get(ANDROID + 'scheme') for v in activity.findall('intent-filter/data')]
    check(schemes.count(SCHEME) == int(paid), 'Возврат в MainActivity')
    java = main / 'java' / PACKAGE.replace('.', '/')
    check(('ru.rustore.sdk-wrapper.react-native:pay:' in gradle) == paid, 'Зависимость Pay')
    check((java / 'MainApplication.kt').read_text().count('add(RuStoreReactPayPackage())') == int(paid), 'Регистрация Pay')
    check((java / 'MainActivity.kt').read_text().count('RuStoreReactPayModule.processIntent(') == 2 * int(paid),
          'Возврат из банка при запуске и при открытой игре')
    release = ET.parse(app / 'src/release/AndroidManifest.xml')
    removed = {v.get(ANDROID + 'name') for v in release.findall('uses-permission') if v.get(TOOLS + 'node') == 'remove'}
    check(removed & NETWORK == (set() if paid else NETWORK), 'Правила сети в манифесте release')


def build(paid):
    with TemporaryDirectory(prefix='dispatcher-prebuild-') as directory:
        project = Path(directory)
        for filename in ('app.json', 'package.json', 'package-lock.json'):
            shutil.copyfile(ROOT / filename, project / filename)
        for folder in ('plugins', 'assets'):
            shutil.copytree(ROOT / folder, project / folder)
        (project / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
        env = dict(os.environ, EXPO_OFFLINE='1', EXPO_NO_TELEMETRY='1', EXPO_NO_DOTENV='1',
                   EXPO_PUBLIC_STORE='rustore', EXPO_PUBLIC_RUSTORE_APP_ID=APP_ID if paid else '')
        subprocess.run(['node', 'node_modules/expo/bin/cli', 'prebuild', '--no-install', '--platform', 'android',
                        '--template', './node_modules/expo/template.tgz'], cwd=project, env=env, check=True)
        inspect(project, paid)
        print('Проверен prebuild', 'с RuStore Pay' if paid else 'без SDK', flush=True)


if __name__ == '__main__':
    for mode in (True, False):
        build(mode)
