package com.maijiajian.studycockpit;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 学习驾驶舱 Android 外壳：本地 assets 里打包了整站（index.html / css / js / icons），
 * 用 WebView 以 https://appassets.androidplatform.net/ 源加载，保证 localStorage / fetch / 文件选择都正常工作。
 */
public class MainActivity extends Activity {

    private static final String APP_HOST = "appassets.androidplatform.net";
    // 网站文件打包在 assets/public 下，WebViewAssetLoader 的 /assets/ 前缀对应 APK 的 assets/ 目录
    private static final String START_URL = "https://" + APP_HOST + "/assets/public/index.html";
    private static final int REQUEST_FILE_CHOOSER = 1001;
    private static final int MAX_REDIRECTS = 6;
    // JS 桥接版本：2 起 downloadAndInstall 支持传入多个下载地址
    private static final int BRIDGE_VERSION = 2;

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#070D1C"));
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        // target="_blank" 的链接也走 shouldOverrideUrlLoading，否则在 WebView 里点了没反应
        settings.setSupportMultipleWindows(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (host != null && host.equals(APP_HOST)) return false;
                // 学校平台（教务、课程管理、WebVPN、上课回放）在应用内页面打开；
                // 其余站外链接（GitHub 等）交给系统浏览器
                if (isCampusHost(host)) {
                    openWebPage(uri.toString(), host);
                    return true;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // 没有可用浏览器时忽略
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivityForResult(Intent.createChooser(intent, getString(R.string.file_chooser_title)), REQUEST_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
            }
        });

        webView.addJavascriptInterface(new Bridge(), "AndroidApp");

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#070D1C"));
        root.addView(webView);
        setContentView(root);

        webView.loadUrl(START_URL);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // 回到前台时让网页侧再检查一次更新（网页里有 30 分钟节流）
        if (webView != null) {
            webView.evaluateJavascript("window.onAppResume && window.onAppResume();", null);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQUEST_FILE_CHOOSER) {
            if (fileCallback != null) {
                Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                fileCallback.onReceiveValue(result);
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        // 站内是 Hash 路由：不在首页时返回首页，在首页时退出应用
        webView.evaluateJavascript("(function(){try{return location.hash||''}catch(e){return ''}})()", value -> {
            String hash = value == null ? "" : value.replace("\"", "");
            if (hash.isEmpty() || "#/dashboard".equals(hash)) {
                finish();
            } else {
                webView.evaluateJavascript("location.hash='#/dashboard'", null);
            }
        });
    }

    /* ------------------------- JS 桥接 ------------------------- */

    private class Bridge {

        @JavascriptInterface
        public String getVersionName() {
            return versionName();
        }

        @JavascriptInterface
        public int getVersionCode() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                return info.versionCode;
            } catch (Exception e) {
                return 0;
            }
        }

        @JavascriptInterface
        public int getBridgeVersion() {
            return BRIDGE_VERSION;
        }

        @JavascriptInterface
        public boolean isNative() {
            return true;
        }

        @JavascriptInterface
        public void toast(String message) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, String.valueOf(message), Toast.LENGTH_SHORT).show());
        }

        @JavascriptInterface
        public void openExternal(String url) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
            }
        }

        /** 在应用内的网页窗口里打开链接（上课回放、教务系统等需要登录的页面） */
        @JavascriptInterface
        public void openInApp(String url, String title) {
            openWebPage(url, title);
        }

        /** 下载新版本 APK 并拉起系统安装界面；urls 可以是单个地址，也可以是 JSON 数组（依次重试） */
        @JavascriptInterface
        public void downloadAndInstall(final String urlList, final String fileName) {
            final List<String> urls = parseUrlList(urlList);
            if (urls.isEmpty()) return;
            String name = fileName == null || fileName.isEmpty() ? "study-cockpit-update.apk" : fileName.replaceAll("[^A-Za-z0-9._-]", "_");
            if (!name.toLowerCase(Locale.ROOT).endsWith(".apk")) name = name + ".apk";
            final String safeName = name;
            notifyUpdate("start", 0, "开始下载更新包…");
            new Thread(() -> {
                File dir = new File(getExternalFilesDir(null), "apk");
                if (!dir.exists() && !dir.mkdirs()) {
                    notifyUpdate("error", 0, "无法创建下载目录");
                    return;
                }
                File target = new File(dir, safeName);
                String lastError = "";
                for (int i = 0; i < urls.size(); i++) {
                    String url = urls.get(i);
                    if (i > 0) {
                        notifyUpdate("retry", 0, "上一个下载源不可用（" + lastError + "），正在切换备用下载源…");
                    }
                    try {
                        if (target.exists() && !target.delete()) {
                            // 删除旧文件失败时直接覆盖写
                        }
                        download(url, target);
                        runOnUiThread(() -> {
                            notifyUpdate("downloaded", 100, "下载完成，正在打开安装界面…");
                            installApk(target);
                        });
                        return;
                    } catch (Exception e) {
                        lastError = e.getMessage() == null ? e.toString() : e.getMessage();
                    }
                }
                notifyUpdate("error", 0, "所有下载源都失败了（" + lastError + "）");
            }, "apk-download").start();
        }
    }

    /* ------------------------- 应用内网页窗口 ------------------------- */

    private static boolean isCampusHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.endsWith("scut.edu.cn") || h.endsWith("cqvip.com");
    }

    private void openWebPage(String url, String title) {
        if (url == null || url.trim().isEmpty()) return;
        try {
            Intent intent = new Intent(this, WebPageActivity.class);
            intent.putExtra(WebPageActivity.EXTRA_URL, url.trim());
            intent.putExtra(WebPageActivity.EXTRA_TITLE, title == null ? "" : title);
            startActivity(intent);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
            }
        }
    }

    /** urlList 支持 "https://a.apk" 这样的单个地址，也支持 JSON 数组 ["https://a", "https://b"] */
    private static List<String> parseUrlList(String urlList) {
        List<String> urls = new ArrayList<>();
        if (urlList == null) return urls;
        String text = urlList.trim();
        if (text.isEmpty()) return urls;
        if (text.startsWith("[")) {
            try {
                JSONArray array = new JSONArray(text);
                for (int i = 0; i < array.length(); i++) {
                    String url = array.optString(i, "").trim();
                    if (!url.isEmpty() && !urls.contains(url)) urls.add(url);
                }
                return urls;
            } catch (Exception ignored) {
                // 解析失败时按单地址处理
            }
        }
        urls.add(text);
        return urls;
    }

    private String versionName() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (Exception e) {
            return "";
        }
    }

    private void notifyUpdate(String status, int progress, String message) {
        if (webView == null) return;
        try {
            JSONObject payload = new JSONObject();
            payload.put("status", status);
            payload.put("progress", progress);
            payload.put("message", message);
            final String script = "window.onAppUpdate && window.onAppUpdate(" + payload.toString() + ");";
            runOnUiThread(() -> webView.evaluateJavascript(script, null));
        } catch (Exception ignored) {
        }
    }

    private void download(String url, File target) throws Exception {
        String current = url;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "StudyCockpit-Android");
            conn.setRequestProperty("Accept", "application/octet-stream");
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null) throw new IllegalStateException("服务器未返回下载地址");
                current = location.startsWith("http") ? location : new URL(new URL(current), location).toString();
                continue;
            }
            if (code != HttpURLConnection.HTTP_OK) throw new IllegalStateException("HTTP " + code);
            long total = conn.getContentLengthLong();
            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 OutputStream out = new FileOutputStream(target)) {
                byte[] buffer = new byte[64 * 1024];
                long done = 0;
                int lastPercent = -1;
                int read;
                while ((read = in.read(buffer)) > 0) {
                    out.write(buffer, 0, read);
                    done += read;
                    if (total > 0) {
                        int percent = (int) (done * 100 / total);
                        if (percent >= lastPercent + 5) {
                            lastPercent = percent;
                            notifyUpdate("downloading", percent, "正在下载 " + percent + "%");
                        }
                    }
                }
            }
            conn.disconnect();
            return;
        }
        throw new IllegalStateException("重定向次数过多");
    }

    private void installApk(File apk) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            notifyUpdate("permission", 0, "请在系统设置里允许「学习驾驶舱」安装未知应用，然后重新点击更新");
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            } catch (Exception ignored) {
            }
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            notifyUpdate("error", 0, "无法打开安装界面：" + e.getMessage());
        }
    }
}
