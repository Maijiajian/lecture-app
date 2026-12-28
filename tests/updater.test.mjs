import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, UPDATE_REPO } from '../js/app-version.js';
import { compareVersions, parseRelease, isNativeApp, currentVersion } from '../js/updater.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

test('版本号比较：主/次/修订与 v 前缀', () => {
  assert.equal(compareVersions('1.1.0', '1.0.0'), 1);
  assert.equal(compareVersions('v1.2.0', '1.10.0'), -1);
  assert.equal(compareVersions('1.1.0', '1.1.0'), 0);
  assert.equal(compareVersions('1.1.0', '1.1'), 0);
  assert.equal(compareVersions('1.1.1', '1.1.0'), 1);
});

test('解析 GitHub Release：版本号与 APK 下载地址', () => {
  const release = parseRelease({
    tag_name: 'v1.2.0',
    body: '新增 PDF 导入',
    html_url: 'https://github.com/Maijiajian/lecture-app/releases/tag/v1.2.0',
    published_at: '2026-12-28T02:00:00Z',
    assets: [
      { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt', size: 10 },
      { name: 'study-cockpit-v1.2.0.apk', browser_download_url: 'https://example.com/app.apk', size: 3400000 },
    ],
  });
  assert.equal(release.version, '1.2.0');
  assert.equal(release.apkUrl, 'https://example.com/app.apk');
  assert.equal(release.apkName, 'study-cockpit-v1.2.0.apk');
  assert.equal(release.apkSize, 3400000);
  assert.equal(release.notes, '新增 PDF 导入');
  assert.equal(parseRelease({ assets: [] }), null);
  assert.equal(parseRelease(null), null);
});

test('网页环境：没有 Android 桥接时用内置版本号', () => {
  assert.equal(isNativeApp(), false);
  assert.equal(currentVersion(), APP_VERSION);
});

test('APK 版本号与网页版保持一致（android/app/build.gradle 对齐 js/app-version.js）', () => {
  const gradle = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle'), 'utf8');
  const version = /def appVersion = '([^']+)'/.exec(gradle)?.[1];
  const versionCode = /def appVersionCode = (\d+)/.exec(gradle)?.[1];
  assert.equal(version, APP_VERSION);
  assert.equal(Number(versionCode), APP_VERSION_CODE);
});

test('更新仓库与 README 中记录的仓库一致', () => {
  assert.equal(UPDATE_REPO, 'Maijiajian/lecture-app');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(readme.includes(UPDATE_REPO));
});
