package app.filmie

import android.graphics.Color
import android.net.Uri
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout

/** Show the player's fullscreen view above the WebView. Tauri's client dismisses it immediately. */
class Fullscreen(private val app: WebChromeClient, private val content: FrameLayout, private val changed: (Boolean) -> Unit) : WebChromeClient() {
    private var customView: View? = null
    private var callback: CustomViewCallback? = null

    override fun onShowCustomView(view: View, callback: CustomViewCallback) {
        if (customView != null) {
            callback.onCustomViewHidden()
            return
        }
        customView = view
        this.callback = callback
        view.setBackgroundColor(Color.BLACK)
        content.addView(view, MATCH_PARENT, MATCH_PARENT)
        changed(true)
    }

    override fun onHideCustomView() {
        val view = customView ?: return
        customView = null
        callback = null
        content.removeView(view)
        changed(false)
    }

    fun exit(): Boolean {
        val shown = callback ?: return false
        onHideCustomView()
        shown.onCustomViewHidden()
        return true
    }

    override fun onPermissionRequest(request: PermissionRequest) = app.onPermissionRequest(request)
    override fun getDefaultVideoPoster() = app.defaultVideoPoster
    override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult) = app.onJsAlert(view, url, message, result)
    override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult) = app.onJsConfirm(view, url, message, result)
    override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String, result: JsPromptResult) =
        app.onJsPrompt(view, url, message, defaultValue, result)
    override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) =
        app.onGeolocationPermissionsShowPrompt(origin, callback)
    override fun onShowFileChooser(webView: WebView, filePathCallback: ValueCallback<Array<Uri?>?>, fileChooserParams: FileChooserParams) =
        app.onShowFileChooser(webView, filePathCallback, fileChooserParams)
    override fun onConsoleMessage(consoleMessage: ConsoleMessage) = app.onConsoleMessage(consoleMessage)
    override fun onReceivedTitle(view: WebView, title: String) = app.onReceivedTitle(view, title)
}
