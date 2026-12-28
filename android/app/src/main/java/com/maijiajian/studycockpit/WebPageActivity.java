package com.maijiajian.studycockpit;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * 应用内网页窗口：用于上课回放、教务系统、课程管理等需要登录的校园页面。
 * 直接复用系统 WebView 的 Cookie，登录一次即可一直保持。
 */
public class WebPageActivity extends Activity {

    public static final String EXTRA_URL = "url";
    public static final String EXTRA_TITLE = "title";

    private WebView webView;
    private TextView titleView;
    private ProgressBar progressBar;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        String rawUrl = getIntent() == null ? "" : getIntent().getStringExtra(EXTRA_URL);
        String rawTitle = getIntent() == null ? "" : getIntent().getStringExtra(EXTRA_TITLE);
        final String url = rawUrl == null ? "" : rawUrl;
        final String title = rawTitle == null || rawTitle.trim().isEmpty() ? getString(R.string.app_name) : rawTitle;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#070D1C"));
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setBackgroundColor(Color.parseColor("#0B1428"));
        bar.setPadding(dp(6), dp(6), dp(6), dp(6));

        ImageButton back = new ImageButton(this);
        back.setImageResource(android.R.drawable.ic_media_previous);
        back.setBackgroundColor(Color.TRANSPARENT);
        back.setContentDescription(getString(R.string.web_back));
        back.setOnClickListener(v -> onBackPressed());
        bar.addView(back);

        titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextColor(Color.parseColor("#E2E8F0"));
        titleView.setTextSize(15f);
        titleView.setSingleLine(true);
        titleView.setPadding(dp(6), 0, dp(6), 0);
        bar.addView(titleView, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        ImageButton refresh = new ImageButton(this);
        refresh.setImageResource(android.R.drawable.ic_menu_rotate);
        refresh.setBackgroundColor(Color.TRANSPARENT);
        refresh.setContentDescription(getString(R.string.web_refresh));
        refresh.setOnClickListener(v -> {
            if (webView != null) webView.reload();
        });
        bar.addView(refresh);

        ImageButton browser = new ImageButton(this);
        browser.setImageResource(android.R.drawable.ic_menu_share);
        browser.setBackgroundColor(Color.TRANSPARENT);
        browser.setContentDescription(getString(R.string.web_open_browser));
        browser.setOnClickListener(v -> {
            if (webView == null) return;
            String current = webView.getUrl();
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(current == null ? url : current)));
            } catch (Exception ignored) {
            }
        });
        bar.addView(browser);

        root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        root.addView(progressBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#070D1C"));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if (scheme != null && (scheme.startsWith("http") || scheme.startsWith("https"))) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String loadedUrl) {
                progressBar.setVisibility(View.GONE);
            }
        });

        webView.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
                progressBar.setProgress(newProgress);
            }

            @Override
            public void onReceivedTitle(WebView view, String pageTitle) {
                if (pageTitle != null && !pageTitle.trim().isEmpty()) titleView.setText(pageTitle);
            }
        });

        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
        if (!url.isEmpty()) webView.loadUrl(url);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
