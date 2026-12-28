// 发版准备：根据 js/app-version.js 与 dist/ 里的 APK 生成 version.json，
// 并把最新版 APK 复制到 download/study-cockpit.apk（作为 GitHub Releases 之外的备用下载源）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, UPDATE_REPO, apkMirrorUrls } from '../js/app-version.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apkName = `study-cockpit-v${APP_VERSION}.apk`;
const apkPath = path.join(root, 'dist', apkName);

if (!fs.existsSync(apkPath)) {
  console.error(`找不到安装包：${apkPath}，请先运行 scripts/build-apk.ps1`);
  process.exit(1);
}

const notesPath = path.join(root, 'release-notes.md');
const notes = fs.existsSync(notesPath) ? fs.readFileSync(notesPath, 'utf8').trim() : '';
const size = fs.statSync(apkPath).size;

const manifest = {
  version: APP_VERSION,
  versionCode: APP_VERSION_CODE,
  publishedAt: new Date().toISOString(),
  notes,
  apkName,
  apkSize: size,
  htmlUrl: `https://github.com/${UPDATE_REPO}/releases/tag/v${APP_VERSION}`,
  apkUrls: [`https://github.com/${UPDATE_REPO}/releases/download/v${APP_VERSION}/${apkName}`, ...apkMirrorUrls()],
};

fs.writeFileSync(path.join(root, 'version.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const downloadDir = path.join(root, 'download');
fs.mkdirSync(downloadDir, { recursive: true });
fs.copyFileSync(apkPath, path.join(downloadDir, 'study-cockpit.apk'));

console.log(`version.json 已更新：v${APP_VERSION}（${(size / 1024 / 1024).toFixed(2)} MB）`);
console.log(`备用下载源：${path.relative(root, path.join(downloadDir, 'study-cockpit.apk'))}`);
