import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, UPDATE_REPO } from '../js/app-version.js';
import {
  compareVersions,
  parseRelease,
  parseManifest,
  manifestSources,
  candidateApkUrls,
  isNativeApp,
  currentVersion,
} from '../js/updater.js';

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
    tag_name: `v${APP_VERSION}`,
    body: '新增 PDF 导入',
    html_url: `https://github.com/Maijiajian/lecture-app/releases/tag/v${APP_VERSION}`,
    published_at: '2026-12-28T02:00:00Z',
    assets: [
      { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt', size: 10 },
      { name: `study-cockpit-v${APP_VERSION}.apk`, browser_download_url: 'https://example.com/app.apk', size: 3400000 },
    ],
  });
  assert.equal(release.version, APP_VERSION);
  assert.equal(release.apkUrl, 'https://example.com/app.apk');
  assert.equal(release.apkName, `study-cockpit-v${APP_VERSION}.apk`);
  assert.equal(release.apkSize, 3400000);
  assert.equal(release.notes, '新增 PDF 导入');
  assert.equal(release.apkUrls[0], 'https://example.com/app.apk');
  assert.ok(release.apkUrls.length > 1, '应该带上仓库内的备用下载镜像');
  // 发布时间早于当前版本的旧 Release 不追加大版本号的镜像（避免下到内容和版本号对不上的包）
  const older = parseRelease({ tag_name: 'v1.0.0', assets: [] });
  assert.deepEqual(older.apkUrls, []);
  assert.equal(parseRelease({ assets: [] }), null);
  assert.equal(parseRelease(null), null);
});

test('解析 version.json 清单：版本号、说明与多个下载地址', () => {
  const release = parseManifest({
    version: '1.3.0',
    notes: '修复自动更新',
    publishedAt: '2026-12-28T08:00:00.000Z',
    apkName: 'study-cockpit-v1.3.0.apk',
    apkSize: 3456789,
    apkUrls: ['https://github.com/o/r/releases/download/v1.3.0/app.apk', 'https://example.com/app.apk'],
  });
  assert.equal(release.version, '1.3.0');
  assert.equal(release.apkName, 'study-cockpit-v1.3.0.apk');
  assert.equal(release.apkSize, 3456789);
  assert.equal(release.apkUrl, 'https://github.com/o/r/releases/download/v1.3.0/app.apk');
  assert.deepEqual(release.apkUrls.slice(0, 2), [
    'https://github.com/o/r/releases/download/v1.3.0/app.apk',
    'https://example.com/app.apk',
  ]);
  assert.equal(parseManifest({ version: '' }), null);
  assert.equal(parseManifest(null), null);
});

test('更新源要有多个，避免单一地址访问不了就永远收不到更新', () => {
  const sources = manifestSources(1700000000000);
  assert.ok(sources.length >= 3);
  assert.ok(sources.some((s) => s.url.includes('/version.json')));
  assert.ok(sources.some((s) => s.url.includes('api.github.com')));
  assert.ok(sources.every((s) => s.url.startsWith('https://')));
  // 带时间戳，避免 CDN 缓存住旧清单
  assert.ok(sources.filter((s) => s.url.includes('version.json')).every((s) => s.url.includes('t=1700000000000')));
});

test('下载地址去重，并补上仓库里的备用镜像', () => {
  const urls = candidateApkUrls({
    version: APP_VERSION,
    apkUrls: ['https://github.com/o/r/releases/download/v1.3.0/app.apk', 'https://github.com/o/r/releases/download/v1.3.0/app.apk'],
  });
  assert.equal(urls[0], 'https://github.com/o/r/releases/download/v1.3.0/app.apk');
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.some((u) => u.endsWith('download/study-cockpit.apk')));
  assert.deepEqual(candidateApkUrls('https://example.com/a.apk'), ['https://example.com/a.apk']);
  assert.deepEqual(candidateApkUrls(null), []);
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

test('version.json 清单与版本号 / build.gradle 保持一致', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
  assert.equal(manifest.version, APP_VERSION);
  assert.equal(manifest.versionCode, APP_VERSION_CODE);
  assert.equal(manifest.apkName, `study-cockpit-v${APP_VERSION}.apk`);
  // 至少要有 Releases 附件 + 仓库内镜像两类下载地址
  assert.ok(manifest.apkUrls.length >= 2);
  assert.ok(manifest.apkUrls[0].includes(`/releases/download/v${APP_VERSION}/`));
  assert.ok(manifest.apkUrls.some((u) => u.endsWith('download/study-cockpit.apk')));
  assert.ok(manifest.publishedAt && !Number.isNaN(new Date(manifest.publishedAt).getTime()));
});
