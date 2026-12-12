package app.filmie

import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

class MainActivity : TauriActivity() {
    private var playerMode = false
    private var camera = "null"

    override fun onCreate(savedInstanceState: Bundle?) {
        val bars = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
    }

    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        // Resize the WebView for the keyboard only. CSS handles the system bars and cutout.
        val content = requireNotNull(findViewById<View>(android.R.id.content))
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val bottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            view.setPadding(0, 0, 0, bottom)
            // CSS knows how deep the cutout is but not where along the edge, so the page gets the left one's bounds in CSS pixels.
            // Turning the phone over changes no size, so this is also what tells the page about it.
            val hole = insets.displayCutout?.boundingRects?.firstOrNull { it.left == 0 && it.top > 0 && it.width() < view.width / 2 }
            val density = resources.displayMetrics.density
            camera = hole?.let { "{top:${it.top / density},bottom:${it.bottom / density},right:${it.right / density}}" } ?: "null"
            sendCamera(webView)
            WindowInsetsCompat.Builder(insets).setInsets(WindowInsetsCompat.Type.ime(), androidx.core.graphics.Insets.NONE).build()
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(webView, "FilmiePlayer", setOf("http://tauri.localhost")) { _, message, _, mainFrame, _ ->
            if (mainFrame && message.type == WebMessageCompat.TYPE_STRING) {
                when (message.data) {
                    "fullscreen", "player" -> showImmersive(true)
                    "idle" -> showImmersive(false)
                    "camera" -> sendCamera(webView)
                }
            }
        }
    }

    private fun sendCamera(webView: WebView) = webView.evaluateJavascript("window.setCamera?.($camera)", null)

    private fun showImmersive(on: Boolean) {
        if (playerMode == on) return
        playerMode = on
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (on) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }
}
