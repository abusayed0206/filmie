package app.filmie

import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.File
import java.util.concurrent.Executors

/**
 * Answers requests to known ad and pop-up addresses with nothing, since Android's WebView runs no extensions.
 * Everything else goes on to [app], the client Tauri generated. The list is written by adblock.rs.
 */
class AdBlocker(private val app: WebViewClient, private val list: File) : WebViewClient() {
    private val loader = Executors.newSingleThreadExecutor()
    private var loaded = 0L
    @Volatile private var rules = Rules()
    @Volatile private var allowed = emptySet<String>()

    init {
        ServiceWorkerController.getInstance().setServiceWorkerClient(object : ServiceWorkerClient() {
            override fun shouldInterceptRequest(request: WebResourceRequest) = refuse(request)
        })
    }

    /** [allow] holds the hosts of the person's own servers, which are never blocked. Reads the list again if it changed. */
    fun configure(on: Boolean, allow: Set<String>) = loader.execute {
        allowed = allow
        val version = if (on) list.lastModified() else 0
        if (version != loaded) {
            rules = if (version > 0) Rules(list) else Rules()
            loaded = version
        }
    }

    private fun refuse(request: WebResourceRequest): WebResourceResponse? {
        val rules = rules
        if (rules.empty || request.isForMainFrame) return null
        val host = request.url.host?.lowercase() ?: return null
        // YouTube's terms forbid changing its player, so trailers load untouched.
        val from = request.requestHeaders.entries.firstOrNull { it.key.equals("Referer", true) }?.value.orEmpty()
        if (YOUTUBE.containsMatchIn(from)) return null
        // The host itself and each domain above it
        val names = generateSequence(host) { it.substringAfter('.', "").ifEmpty { null } }
        if (names.any { it in allowed } || !rules.block(names)) return null
        return WebResourceResponse("text/plain", "utf-8", 200, "OK", mapOf("Access-Control-Allow-Origin" to "*"), ByteArray(0).inputStream())
    }

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = refuse(request) ?: app.shouldInterceptRequest(view, request)
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = app.shouldOverrideUrlLoading(view, request)
    override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) = app.onPageStarted(view, url, favicon)
    override fun onPageFinished(view: WebView, url: String) = app.onPageFinished(view, url)
    override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = app.doUpdateVisitedHistory(view, url, isReload)
    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) = app.onReceivedError(view, request, error)

    /**
     * The list as sorted 64-bit hashes: 8 bytes an address, where a set of strings took over 100. With a few hundred thousand
     * addresses, two sharing a hash is out of the question in practice.
     */
    private class Rules(list: File? = null) {
        private val blocked: LongArray
        private val exceptions: LongArray
        val empty get() = blocked.isEmpty()

        init {
            // Every line is at least 4 characters and a newline, so this is always enough room.
            val hashes = LongArray(((list?.length() ?: 0) / 4 + 1).toInt())
            val except = ArrayList<Long>()
            var n = 0
            list?.forEachLine { if (it.startsWith("@")) except += hash(it.substring(1)) else hashes[n++] = hash(it) }
            blocked = hashes.copyOf(n).apply { sort() }
            exceptions = except.toLongArray().apply { sort() }
        }

        /** [names] runs from the host up to its top domain, and the most exact rule decides. */
        fun block(names: Sequence<String>): Boolean {
            for (name in names) {
                val h = hash(name)
                if (exceptions.binarySearch(h) >= 0) return false
                if (blocked.binarySearch(h) >= 0) return true
            }
            return false
        }

        // FNV-1a
        private fun hash(s: String) = s.fold(-0x340d631b7bdddcdbL) { h, c -> (h xor c.code.toLong()) * 0x100000001b3L }
    }

    private companion object {
        val YOUTUBE = Regex("""^https://([\w-]+\.)*youtube(-nocookie)?\.com/""")
    }
}
