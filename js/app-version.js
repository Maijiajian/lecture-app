// 版本信息（网页版与 APK 共用的唯一来源，改版本号时只需改这里 + android/app/build.gradle）
export const APP_VERSION = '1.3.0';
export const APP_VERSION_CODE = 13000;
// 新版本推送通道：GitHub Releases + 仓库根目录的 version.json 清单（多源备份，避免单一地址访问不了）
export const UPDATE_REPO = 'Maijiajian/lecture-app';
export const UPDATE_BRANCH = 'main';
export const UPDATE_PAGES_BASE = 'https://maijiajian.github.io/lecture-app';
// 仓库里始终保留一份「最新版 APK」副本，作为 GitHub Releases 之外的备用下载源
export const UPDATE_APK_MIRROR_PATH = 'download/study-cockpit.apk';
export const APP_LABEL = '学习驾驶舱';

// APK 的备用下载地址（GitHub Releases 之外的镜像）
export function apkMirrorUrls() {
  return [
    `${UPDATE_PAGES_BASE}/${UPDATE_APK_MIRROR_PATH}`,
    `https://raw.githubusercontent.com/${UPDATE_REPO}/${UPDATE_BRANCH}/${UPDATE_APK_MIRROR_PATH}`,
    `https://cdn.jsdelivr.net/gh/${UPDATE_REPO}@${UPDATE_BRANCH}/${UPDATE_APK_MIRROR_PATH}`,
  ];
}
