import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// AC-08: Qualidade, Zero Regressões e No-God-Files < 500L
describe('Version Parity & Release Integrity — APK 0.2.11', () => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const rootMobile = path.resolve(__dirname, '../..');
  const appJsonPath = path.join(rootMobile, 'app.json');
  const pkgJsonPath = path.join(rootMobile, 'package.json');
  const buildGradlePath = path.join(rootMobile, 'android/app/build.gradle');

  it('mobile/app.json possui version 0.2.11 e versionCode 65', () => {
    const raw = fs.readFileSync(appJsonPath, 'utf8');
    const parsed = JSON.parse(raw);
    assert.strictEqual(parsed.expo.version, '0.2.11');
    assert.strictEqual(parsed.expo.android.versionCode, 65);
  });

  it('mobile/package.json possui version 0.2.11', () => {
    const raw = fs.readFileSync(pkgJsonPath, 'utf8');
    const parsed = JSON.parse(raw);
    assert.strictEqual(parsed.version, '0.2.11');
  });

  it('mobile/android/app/build.gradle possui versionName 0.2.11 e versionCode 65', () => {
    const raw = fs.readFileSync(buildGradlePath, 'utf8');
    assert.ok(raw.includes('versionCode 65'), 'build.gradle deve conter versionCode 65');
    assert.ok(raw.includes('versionName "0.2.11"'), 'build.gradle deve conter versionName "0.2.11"');
  });

  it('mobile/android/app/src/main/res/values/strings.xml possui expo_runtime_version 0.2.5', () => {
    const stringsPath = path.join(rootMobile, 'android/app/src/main/res/values/strings.xml');
    if (!fs.existsSync(stringsPath)) return;
    const raw = fs.readFileSync(stringsPath, 'utf8');
    assert.ok(
      raw.includes('<string name="expo_runtime_version">0.2.5</string>'),
      'strings.xml deve conter expo_runtime_version 0.2.5 para não quebrar OTA',
    );
  });

  it('vito_home_widget.xml não usa tags proibidas em RemoteViews (<View>/<Space>)', () => {
    const widgetPath = path.join(rootMobile, 'android/app/src/main/res/layout/vito_home_widget.xml');
    if (!fs.existsSync(widgetPath)) return;
    const raw = fs.readFileSync(widgetPath, 'utf8');
    assert.ok(!/<View\b/.test(raw), 'vito_home_widget.xml não pode conter <View> (use <FrameLayout>)');
    assert.ok(!/<Space\b/.test(raw), 'vito_home_widget.xml não pode conter <Space> (use <FrameLayout>)');
  });
});
