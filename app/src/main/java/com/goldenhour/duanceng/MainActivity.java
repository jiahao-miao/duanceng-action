package com.goldenhour.duanceng;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 「断层行动 × 金色时刻」的 WebView 容器。
 *
 * <p>游戏本体是 assets 里的一个自包含 HTML（Three.js / WebGL）。把它挂在虚拟 HTTPS
 * 源上而不是 file://，这样 localStorage 存档、同源策略等浏览器能力都正常，同时不会
 * 产生任何真实网络请求。</p>
 *
 * <p>本类同时承担 Android 10（API 29）适配：手势导航边缘排除、旧版沉浸模式分支、
 * 返回键三态处理、音频解锁、加载失败兜底等，见各方法注释。</p>
 */
public class MainActivity extends Activity {

    private static final String TAG = "DuanCeng";

    /** 虚拟源。发往该主机的请求全部由 APK 的 assets 应答。 */
    private static final String APP_HOST = "appassets.androidplatform.net";
    // 版本适配标记：?q=默认画质档位 &f=flavor &v=版本号
    // 页面的画质优先级是「用户设置 > 这里的 q > 设备自适应」
    // v2.2 通用包：不传 q，画质由游戏按设备自动选择（用户设置仍优先）
    private static final String START_URL = "https://" + APP_HOST + "/index.html?v=2.2";

    private static final int BG = 0xFF11150F;
    private static final int LIME = 0xFFD6FF64;

    /** 左右边缘手势排除竖条的宽度（dp）。系统对每边有约 200dp 的上限，56dp 很安全。 */
    private static final int GESTURE_EDGE_DP = 56;

    /** 返回键三态的有效期：超过这个间隔就重新从「暂停」开始，避免久置后误退出。 */
    private static final long BACK_RESET_MS = 3000L;

    /** 去重间隔：极端情况下系统同时走预测性返回和 onBackPressed，避免一次按键跳两级。 */
    private static final long BACK_DEBOUNCE_MS = 150L;

    /**
     * 派发 Escape 给页面。游戏在 document 的 keydown 里监听 Escape 并调用 pauseMatch()
     * （见 assets/index.html 第 10830 行），不依赖任何页面私有变量。
     */
    private static final String JS_DISPATCH_ESCAPE = "(function(){try{"
            + "var o={key:'Escape',code:'Escape',keyCode:27,which:27,bubbles:true,cancelable:true};"
            + "document.dispatchEvent(new KeyboardEvent('keydown',o));"
            + "document.dispatchEvent(new KeyboardEvent('keyup',o));"
            + "return 1;}catch(e){return 0;}})()";

    /**
     * 音频解锁。优先调用页面可能暴露的钩子，再尝试常见的 AudioContext 句柄；
     * 如果页面什么都没暴露，就补发一次「空」键盘事件让页面自己的首次交互解禁逻辑跑一次。
     * 全程 try/catch，页面没暴露钩子时静默跳过，不抛错。
     */
    private static final String JS_UNLOCK_AUDIO = "(function(){try{"
            + "var hit=0;"
            + "function kick(c){try{if(c&&typeof c.resume==='function'){"
            + "if(c.state==='suspended'||c.state==='interrupted'){c.resume();}hit=1;}}catch(e){}}"
            + "if(typeof window.__resumeAudio==='function'){try{window.__resumeAudio();hit=1;}catch(e){}}"
            + "kick(window.__AC);kick(window.audioCtx);kick(window.__audioCtx);"
            + "try{var o={key:'Unidentified',code:'Unidentified',bubbles:true,cancelable:true};"
            + "document.dispatchEvent(new KeyboardEvent('keydown',o));"
            + "document.dispatchEvent(new KeyboardEvent('keyup',o));}catch(e){}"
            + "return hit;}catch(e){return 0;}})()";

    private FrameLayout root;
    private WebView webView;
    private View splash;
    private View errorView;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    /** 页面主框架是否已经加载完成（onPageFinished）。 */
    private boolean pageLoaded = false;

    /** 本页面生命周期内是否已经尝试过音频解锁，保证首次触摸只执行一次。 */
    private boolean audioUnlockDone = false;

    /** 返回键状态：0 = 未按过，1 = 已暂停，2 = 已提示「再按一次退出」。 */
    private int backStage = 0;
    private long lastBackTime = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setBackgroundDrawable(new ColorDrawable(BG));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            // API 28+ 才允许内容延伸到刘海区；低版本没有这个字段。
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        // 注意：沉浸模式必须在 setContentView() 之后应用，否则 getInsetsController()
        // 可能因为 DecorView 还没创建而拿到空值。
        buildUi();
        applyImmersiveMode();

        // 调试开关：Release 包也保留，方便真机用 chrome://inspect 查 JS 报错。
        WebView.setWebContentsDebuggingEnabled(true);

        // Android 13+ 预测性返回：注册后由系统回调；低版本仍走 onBackPressed()。
        registerPredictiveBack();

        createWebView();
        webView.loadUrl(START_URL);
    }

    // ---------------------------------------------------------------- 界面搭建

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(BG);
        setContentView(root, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        splash = buildSplash();
        root.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // 旋转、系统栏显隐都会改变窗口尺寸，尺寸一变就重算手势排除区域。
        root.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int left, int top, int right, int bottom,
                                       int oldLeft, int oldTop, int oldRight, int oldBottom) {
                if (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop) {
                    applyGestureExclusionRects();
                }
            }
        });
    }

    /** 原生深色启动画面，避免 1.3MB 页面启动时闪白。 */
    private View buildSplash() {
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(BG);

        TextView title = new TextView(this);
        title.setText("断层行动");
        title.setTextColor(LIME);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(null, Typeface.BOLD);
        title.setLetterSpacing(0.18f);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 34);

        TextView sub = new TextView(this);
        sub.setText("× 金色时刻");
        sub.setTextColor(0x99EEF3E8);
        sub.setGravity(Gravity.CENTER);
        sub.setLetterSpacing(0.24f);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);

        GradientDrawable bar = new GradientDrawable();
        bar.setColor(LIME);
        bar.setCornerRadius(dp(1.5f));
        View accent = new View(this);
        accent.setBackground(bar);

        FrameLayout.LayoutParams tp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tp.gravity = Gravity.CENTER;
        tp.bottomMargin = dp(34);
        box.addView(title, tp);

        FrameLayout.LayoutParams sp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sp.gravity = Gravity.CENTER;
        sp.topMargin = dp(26);
        box.addView(sub, sp);

        FrameLayout.LayoutParams ap = new FrameLayout.LayoutParams(dp(46), dp(3));
        ap.gravity = Gravity.CENTER_HORIZONTAL | Gravity.CENTER_VERTICAL;
        ap.topMargin = dp(74);
        box.addView(accent, ap);

        return box;
    }

    private int dp(float v) {
        return Math.round(getResources().getDisplayMetrics().density * v);
    }

    private void hideSplash() {
        final View s = splash;
        if (s == null || s.getVisibility() != View.VISIBLE) {
            return;
        }
        s.animate().alpha(0f).setDuration(260).withEndAction(new Runnable() {
            @Override
            public void run() {
                s.setVisibility(View.GONE);
            }
        }).start();
        splash = null;
    }

    /** 错误界面出现时直接撤掉启动图，不做淡出动画。 */
    private void hideSplashImmediately() {
        if (splash != null) {
            splash.setVisibility(View.GONE);
            splash = null;
        }
    }

    // ------------------------------------------------------------ WebView 核心

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void createWebView() {
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
            webView = null;
        }

        WebView wv = new WebView(this);
        wv.setBackgroundColor(BG);
        wv.setKeepScreenOn(true);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setHorizontalScrollBarEnabled(false);
        wv.setVerticalScrollBarEnabled(false);
        wv.setFocusable(true);
        wv.setFocusableInTouchMode(true);

        // 禁用长按：先挂监听再关掉 longClickable（setOnLongClickListener 会把它改回 true），
        // 否则长按会选中文本并弹出「选择 / 复制」菜单，打断游戏操作。
        wv.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                return true;
            }
        });
        wv.setLongClickable(false);
        wv.setHapticFeedbackEnabled(false);

        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        // 音频：游戏会创建 AudioContext，不要因为缺少用户手势而静音媒体播放。
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        // 页面自带 viewport meta，保持 1:1 布局。
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setDefaultTextEncodingName("utf-8");
        // 所有资源都来自 APK assets：禁止文件与网络访问。
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setSaveFormData(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        // Android 10 的强制深色（App 主题是深色时自动把网页再压暗）会篡改游戏配色，关掉。
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                && Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            s.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // API 33+ 的对应开关：禁止算法深色。
            s.setAlgorithmicDarkeningAllowed(false);
        }

        // API 26 起才有 onRenderProcessGone，单独用一个子类承载，避免 Android 7.0/7.1
        // 在加载类时解析不到 RenderProcessGoneDetail。
        WebViewClient client = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                ? new GameWebClient26()
                : new GameWebClient();
        wv.setWebViewClient(client);

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                Log.d(TAG, "console: " + cm.message() + " @" + cm.lineNumber());
                return true;
            }

            @Override
            public void onShowCustomView(View view, WebChromeClient.CustomViewCallback callback) {
                showCustomView(view, callback);
            }

            @Override
            public void onHideCustomView() {
                hideCustomView();
            }
        });

        root.addView(wv, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView = wv;
        pageLoaded = false;
        audioUnlockDone = false;
        wv.requestFocus();
    }

    /**
     * 应答虚拟 HTTPS 源，内容取自 assets。
     * assets 在 APK 里是平铺的，所以路径里的目录前缀会被剥掉。
     */
    private WebResourceResponse serveAsset(String path) {
        String name = (path == null) ? "index.html" : path;
        while (name.startsWith("/")) {
            name = name.substring(1);
        }
        if (name.isEmpty()) {
            name = "index.html";
        }
        int slash = name.lastIndexOf('/');
        if (slash >= 0 && slash < name.length() - 1) {
            name = name.substring(slash + 1);
        }

        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");

        try {
            InputStream in = getAssets().open(name);
            WebResourceResponse r =
                    new WebResourceResponse(guessMime(name), "utf-8", 200, "OK", headers, in);
            r.setResponseHeaders(headers);
            return r;
        } catch (IOException e) {
            Log.w(TAG, "asset missing: " + name);
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                    headers, new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String guessMime(String rawName) {
        String n = rawName.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html";
        if (n.endsWith(".js") || n.endsWith(".mjs")) return "application/javascript";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".ico")) return "image/x-icon";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".woff")) return "font/woff";
        if (n.endsWith(".ttf")) return "font/ttf";
        if (n.endsWith(".otf")) return "font/otf";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".ogg")) return "audio/ogg";
        if (n.endsWith(".wav")) return "audio/wav";
        if (n.endsWith(".mp4")) return "video/mp4";
        return "application/octet-stream";
    }

    // -------------------------------------------------------- 全屏视频 / 画布

    /** 页面请求自定义全屏视图（HTML5 视频、全屏 canvas 等）。 */
    private void showCustomView(View view, WebChromeClient.CustomViewCallback callback) {
        if (view == null || customView != null || root == null) {
            if (callback != null) {
                callback.onCustomViewHidden();
            }
            return;
        }
        customView = view;
        customViewCallback = callback;
        hideSplash();
        root.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (webView != null) {
            webView.setVisibility(View.GONE);
        }
        applyImmersiveMode();
    }

    /** 退出自定义全屏视图，恢复 WebView 与沉浸模式。 */
    private void hideCustomView() {
        if (customView == null) {
            return;
        }
        if (root != null) {
            root.removeView(customView);
        }
        customView = null;
        if (webView != null) {
            webView.setVisibility(View.VISIBLE);
        }
        WebChromeClient.CustomViewCallback cb = customViewCallback;
        customViewCallback = null;
        if (cb != null) {
            cb.onCustomViewHidden();
        }
        applyImmersiveMode();
        if (webView != null) {
            webView.requestFocus();
        }
    }

    // ------------------------------------------------------------ 加载失败兜底

    /** 主框架加载失败时盖一层原生深色提示，而不是留一块黑屏。 */
    private void showLoadError(String detail) {
        if (root == null) {
            return;
        }
        hideSplashImmediately();
        if (errorView != null) {
            return;
        }
        errorView = buildErrorView(detail);
        root.addView(errorView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private View buildErrorView(String detail) {
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(BG);
        // 吃掉触摸，避免点击穿透到下面还活着的 WebView。
        box.setClickable(true);
        box.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                // 空实现：仅用于拦截点击。
            }
        });

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout.LayoutParams cp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        cp.gravity = Gravity.CENTER;
        cp.leftMargin = dp(36);
        cp.rightMargin = dp(36);
        box.addView(column, cp);

        TextView title = new TextView(this);
        title.setText("加载失败");
        title.setTextColor(LIME);
        title.setTypeface(null, Typeface.BOLD);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        title.setLetterSpacing(0.12f);
        column.addView(title, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView msg = new TextView(this);
        msg.setText((detail == null || detail.isEmpty())
                ? "游戏资源未能载入，请检查后重试。" : detail);
        msg.setTextColor(0xB3EEF3E8);
        msg.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        msg.setGravity(Gravity.CENTER);
        msg.setLineSpacing(dp(2), 1f);
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        mp.topMargin = dp(14);
        column.addView(msg, mp);

        Button retry = new Button(this);
        retry.setText("重新加载");
        retry.setAllCaps(false);
        retry.setTextColor(BG);
        retry.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        retry.setTypeface(null, Typeface.BOLD);
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(LIME);
        shape.setCornerRadius(dp(3));
        retry.setBackground(shape);
        retry.setPadding(dp(30), dp(9), dp(30), dp(9));
        retry.setMinWidth(0);
        retry.setMinHeight(0);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                reloadGame();
            }
        });
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bp.topMargin = dp(30);
        column.addView(retry, bp);

        return box;
    }

    private void hideLoadError() {
        if (errorView != null) {
            if (root != null) {
                root.removeView(errorView);
            }
            errorView = null;
        }
    }

    /** 点击「重新加载」：撤掉错误层，重新加载同一条虚拟 HTTPS 地址。 */
    private void reloadGame() {
        hideLoadError();
        pageLoaded = false;
        audioUnlockDone = false;
        if (webView == null) {
            createWebView();
        }
        if (webView != null) {
            webView.setVisibility(View.VISIBLE);
            webView.loadUrl(START_URL);
            webView.requestFocus();
        }
    }

    // ---------------------------------------------------------- 沉浸式与手势区

    private void applyImmersiveMode() {
        Window w = getWindow();
        // 强制 DecorView 先创建，下面几个窗口 API 都依赖它。
        View decor = w.getDecorView();
        if (decor == null) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // API 30+：只能走 WindowInsetsController。
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            // API 29 及以下（含 Android 10）：只认老的 systemUiVisibility 标志。
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
            decor.setSystemUiVisibility(flags);
            w.setStatusBarColor(Color.TRANSPARENT);
            w.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                // Android 10 手势导航：关掉系统栏的半透明对比度遮罩，避免边缘发灰。
                w.setStatusBarContrastEnforced(false);
                w.setNavigationBarContrastEnforced(false);
            }
        }
        applyGestureExclusionRects();
    }

    /**
     * Android 10 手势导航下，左右边缘滑动会被系统当成「返回」，而游戏的摇杆 / 开火键
     * 恰好贴着屏幕两边，非常容易误触。这里用 API 29 的 setSystemGestureExclusionRects()
     * 把左右各 GESTURE_EDGE_DP 宽的竖条排除掉。系统对每边的排除宽度有约 200dp 上限，
     * 56dp 远低于该上限，不会触发限制。
     */
    private void applyGestureExclusionRects() {
        final View host = root;
        if (host == null) {
            return;
        }
        host.post(new Runnable() {
            @Override
            public void run() {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    return;
                }
                int width = host.getWidth();
                int height = host.getHeight();
                if (width <= 0 || height <= 0) {
                    return;
                }
                int edge = dp(GESTURE_EDGE_DP);
                // 极端窄屏（分屏）时按比例收一收，别把整块可触区域都排掉。
                if (edge * 2 >= width) {
                    edge = Math.max(1, width / 6);
                }
                List<Rect> rects = new ArrayList<>(2);
                rects.add(new Rect(0, 0, edge, height));
                rects.add(new Rect(width - edge, 0, width, height));
                try {
                    host.setSystemGestureExclusionRects(rects);
                } catch (RuntimeException e) {
                    // 某些厂商 ROM 会拒绝过大的排除区域；失败就退回系统默认行为，
                    // 不能因此让游戏崩溃。
                    Log.w(TAG, "设置系统手势排除区域失败", e);
                }
            }
        });
    }

    // -------------------------------------------------------------- 触摸与音频

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        // Activity 能比 WebView 更早看到每一次触摸；WebView 会消费事件，
        // 所以在 dispatch 阶段判断 ACTION_DOWN 最可靠。
        if (ev != null && ev.getActionMasked() == MotionEvent.ACTION_DOWN) {
            tryUnlockAudio();
        }
        return super.dispatchTouchEvent(ev);
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        // 兜底：若某次事件没被 WebView 消费而落到 Activity 自己身上，
        // 首次 DOWN 同样能触发音频解锁。
        if (event != null && event.getActionMasked() == MotionEvent.ACTION_DOWN) {
            tryUnlockAudio();
        }
        return super.onTouchEvent(event);
    }

    /**
     * 首次真实触摸时尝试解锁 Web Audio。
     *
     * <p>WebView 里 AudioContext 可能处于 suspended，而页面未必把 AudioContext 暴露
     * 到 window 上。这里执行一段通用脚本：命中页面暴露的钩子就 resume；没命中就补发
     * 一次「空」键盘事件，让页面自己的首次交互解禁逻辑有机会执行。整段脚本用
     * try/catch 包住，页面没有钩子时静默跳过，绝不会因为音频报错影响游戏。</p>
     */
    private void tryUnlockAudio() {
        if (audioUnlockDone || !pageLoaded || webView == null) {
            return;
        }
        audioUnlockDone = true;
        try {
            webView.evaluateJavascript(JS_UNLOCK_AUDIO, null);
        } catch (RuntimeException e) {
            // WebView 已销毁等极端情况：忽略，不影响触摸事件继续传递。
            Log.w(TAG, "音频解锁脚本执行失败", e);
        }
    }

    // ---------------------------------------------------------------- 返回键

    /**
     * 三态返回键：
     * 第 1 次 —— 给页面派发 Escape，让游戏自己弹出暂停菜单；
     * 第 2 次 —— 提示「再按一次退出」；
     * 第 3 次 —— 退出 App。
     *
     * <p>BACK_RESET_MS 之后重新从第 1 态开始，避免一段时间前的按键被累计成退出。</p>
     */
    private void handleBackPressed() {
        long now = SystemClock.uptimeMillis();
        if (now - lastBackTime < BACK_DEBOUNCE_MS) {
            return;
        }
        if (now - lastBackTime > BACK_RESET_MS) {
            backStage = 0;
        }
        lastBackTime = now;

        // 全屏视频 / 画布浮层优先关闭，不打断游戏状态机。
        if (customView != null) {
            hideCustomView();
            backStage = 0;
            return;
        }
        // 错误界面没有游戏可暂停，直接退出更符合预期。
        if (errorView != null && errorView.getVisibility() == View.VISIBLE) {
            finish();
            return;
        }

        switch (backStage) {
            case 0:
                backStage = 1;
                dispatchEscapeToPage();
                break;
            case 1:
                backStage = 2;
                Toast.makeText(this, "再按一次退出", Toast.LENGTH_SHORT).show();
                break;
            default:
                backStage = 0;
                finish();
                break;
        }
    }

    private void dispatchEscapeToPage() {
        if (webView == null) {
            return;
        }
        try {
            webView.evaluateJavascript(JS_DISPATCH_ESCAPE, null);
        } catch (RuntimeException e) {
            Log.w(TAG, "派发 Escape 失败", e);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // Android 13 以下走这里；Android 13+ 在预测性返回开启时走
        // PredictiveBackHelper 注册的回调，两边都汇入 handleBackPressed()。
        handleBackPressed();
    }

    private void registerPredictiveBack() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PredictiveBackHelper.register(this);
        }
    }

    // ---------------------------------------------------------------- 生命周期

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            // 系统栏被划出后再自动隐藏、或从后台回来时，重新进入沉浸模式。
            applyImmersiveMode();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        applyImmersiveMode();
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Activity 在 Manifest 里声明了 configChanges，旋转不会重建；
        // 这里手动恢复沉浸模式，并触发布局变化后重新计算手势排除区域。
        applyImmersiveMode();
        if (webView != null) {
            webView.requestFocus();
        }
    }

    @Override
    protected void onDestroy() {
        if (customView != null) {
            if (root != null) {
                root.removeView(customView);
            }
            customView = null;
            customViewCallback = null;
        }
        if (webView != null) {
            if (root != null) {
                root.removeView(webView);
            }
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    // ------------------------------------------------------------ WebViewClient

    /** 资源拦截与页面生命周期，所有系统版本通用。 */
    private class GameWebClient extends WebViewClient {

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri != null && APP_HOST.equalsIgnoreCase(uri.getHost())) {
                return serveAsset(uri.getPath());
            }
            return null;
        }

        @SuppressWarnings("deprecation")
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
            // 旧版 WebView 回调，保留双重重载，保证所有系统都能拿到 assets。
            Uri uri = Uri.parse(url);
            if (APP_HOST.equalsIgnoreCase(uri.getHost())) {
                return serveAsset(uri.getPath());
            }
            return null;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            pageLoaded = false;
            audioUnlockDone = false;
            hideLoadError();
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            hideSplash();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageLoaded = true;
            hideSplash();
            view.requestFocus();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request,
                                    WebResourceError error) {
            // Android 7.0 起 onReceivedError 也会收到子资源错误，只处理主框架。
            if (request == null || !request.isForMainFrame()) {
                return;
            }
            StringBuilder detail = new StringBuilder();
            detail.append("错误 ");
            detail.append(error == null ? "未知" : String.valueOf(error.getErrorCode()));
            if (error != null && error.getDescription() != null) {
                detail.append("：").append(error.getDescription());
            }
            Uri url = request.getUrl();
            if (url != null) {
                detail.append("\n").append(url);
            }
            showLoadError(detail.toString());
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                        WebResourceResponse errorResponse) {
            if (request == null || !request.isForMainFrame()) {
                return;
            }
            int code = errorResponse == null ? 0 : errorResponse.getStatusCode();
            Uri url = request.getUrl();
            showLoadError("HTTP " + code + "：游戏资源读取失败"
                    + (url == null ? "" : "\n" + url));
        }
    }

    /**
     * onRenderProcessGone() 是 API 26 才加入的方法。单独放在这个只在 API 26+
     * 实例化的子类里，避免 Android 7.0/7.1 的类加载器去解析不存在的
     * RenderProcessGoneDetail 类型。
     */
    @TargetApi(Build.VERSION_CODES.O)
    private class GameWebClient26 extends GameWebClient {

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // WebGL 场景较重，渲染进程可能被系统回收；这里重建 WebView 而不是
            // 让整个 App 跟着崩溃。
            Log.e(TAG, "渲染进程被回收（crashed=" + detail.didCrash() + "），正在重建");
            if (root != null) {
                if (view.getParent() == root) {
                    root.removeView(view);
                }
                view.destroy();
                if (webView == view) {
                    webView = null;
                }
                createWebView();
                if (webView != null) {
                    webView.loadUrl(START_URL);
                }
                return true;
            }
            return false;
        }
    }

    /**
     * API 33+ 的预测性返回适配。整个类只在 TIRAMISU 及以上被实例化/加载，
     * 低版本运行时不会解析 android.window.OnBackInvokedCallback。
     */
    @TargetApi(Build.VERSION_CODES.TIRAMISU)
    private static final class PredictiveBackHelper {

        private PredictiveBackHelper() {
        }

        static void register(final MainActivity activity) {
            OnBackInvokedDispatcher dispatcher = activity.getOnBackInvokedDispatcher();
            if (dispatcher == null) {
                return;
            }
            dispatcher.registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    new OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            activity.handleBackPressed();
                        }
                    });
        }
    }
}
