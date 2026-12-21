package com.joint.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceResponse
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import com.android.billingclient.api.*
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

class MainActivity : AppCompatActivity(), PurchasesUpdatedListener {

    private lateinit var webView: WebView
    private lateinit var webViewAssetLoader: WebViewAssetLoader
    private lateinit var appRoot: FrameLayout
    private var activeCustomView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var savedSystemUiVisibility: Int = 0
    private lateinit var billingClient: BillingClient

    private val products = mutableMapOf<String, ProductDetails>()

    private val productIds = listOf(
        "joint_diamonds_5",
        "joint_diamonds_10",
        "joint_diamonds_25",
        "joint_diamonds_50",
        "joint_diamonds_100",
        "joint_diamonds_250",
        "joint_diamonds_500",
        "joint_diamonds_750",
        "joint_diamonds_1000"
    )

    private var pageReady = false

    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingNotificationReply: JavaScriptReplyProxy? = null
    private lateinit var mediaPermissionLauncher: ActivityResultLauncher<Array<String>>
    private lateinit var notificationPermissionLauncher: ActivityResultLauncher<String>
    private lateinit var fileChooserLauncher: ActivityResultLauncher<Intent>
    private var pendingFileChooserCallback: ValueCallback<Array<Uri>>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Keep Android system indicators in a dedicated black status bar above JOINT content.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.BLACK
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = 0

        mediaPermissionLauncher =
            registerForActivityResult(
                ActivityResultContracts.RequestMultiplePermissions()
            ) { results ->
                val request = pendingWebPermissionRequest
                pendingWebPermissionRequest = null

                if (request != null) {
                    val stillTrusted =
                        request.origin.scheme == "https" &&
                        request.origin.host in listOf("myjointapp.com", "www.myjointapp.com")

                    val resourcesToGrant = request.resources.filter { resource ->
                        when (resource) {
                            PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                                ContextCompat.checkSelfPermission(
                                    this@MainActivity,
                                    Manifest.permission.CAMERA
                                ) == PackageManager.PERMISSION_GRANTED
                            PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                                ContextCompat.checkSelfPermission(
                                    this@MainActivity,
                                    Manifest.permission.RECORD_AUDIO
                                ) == PackageManager.PERMISSION_GRANTED
                            else -> false
                        }
                    }

                    if (stillTrusted && resourcesToGrant.isNotEmpty()) {
                        try {
                            request.grant(resourcesToGrant.toTypedArray())
                        } catch (_: IllegalStateException) {
                            request.deny()
                        }
                    } else {
                        request.deny()
                    }
                }
            }

        notificationPermissionLauncher =
    registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val reply = pendingNotificationReply
        pendingNotificationReply = null

        reply?.postMessage(
            JSONObject()
                .put("action", "notificationPermissionResult")
                .put("granted", granted)
                .toString()
        )
    }

        fileChooserLauncher = registerForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { result: ActivityResult ->
            val callback = pendingFileChooserCallback
            pendingFileChooserCallback = null

            if (callback != null) {
                val selectedFiles = if (result.resultCode == RESULT_OK) {
                    WebChromeClient.FileChooserParams.parseResult(
                        result.resultCode,
                        result.data
                    )
                } else {
                    null
                }
                callback.onReceiveValue(selectedFiles)
            }
        }

        // Serve the approved website frontend from the APK while retaining the
        // real JOINT origin. This preserves Supabase redirect URLs, native bridge
        // origin checks, media permissions and same-origin browser storage.
        webViewAssetLoader = WebViewAssetLoader.Builder()
            .setDomain("myjointapp.com")
            // Serve only files that actually exist in the APK. Unknown paths return
            // null so uploaded media, Supabase URLs and other server resources still
            // reach the network instead of being turned into local 404 responses.
            .addPathHandler("/", object : WebViewAssetLoader.PathHandler {
                override fun handle(path: String): WebResourceResponse? {
                    val assetPath = path.trimStart('/')
                    if (assetPath.isBlank() || assetPath.split('/').any { it == ".." }) {
                        return null
                    }

                    return try {
                        val stream = assets.open(assetPath)
                        val extension = assetPath.substringAfterLast('.', "").lowercase()
                        val mimeType = when (extension) {
                            "js", "mjs" -> "text/javascript"
                            "css" -> "text/css"
                            "html", "htm" -> "text/html"
                            "json" -> "application/json"
                            "webmanifest" -> "application/manifest+json"
                            "svg" -> "image/svg+xml"
                            else -> MimeTypeMap.getSingleton()
                                .getMimeTypeFromExtension(extension)
                                ?: "application/octet-stream"
                        }
                        val textAsset = mimeType.startsWith("text/") ||
                            mimeType.contains("json") || mimeType.contains("javascript") ||
                            mimeType.contains("xml")
                        WebResourceResponse(
                            mimeType,
                            if (textAsset) "UTF-8" else null,
                            stream
                        )
                    } catch (_: java.io.IOException) {
                        // Not bundled: let WebView request it from the real server.
                        null
                    }
                }
            })
            .build()

        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(
                object : ServiceWorkerClientCompat() {
                    override fun shouldInterceptRequest(
                        request: WebResourceRequest
                    ): WebResourceResponse? {
                        return webViewAssetLoader.shouldInterceptRequest(request.url)
                    }
                }
            )
        }

        webView = WebView(this)
        // Draw the native window edge-to-edge, but keep website content below the
        // device status bar so the clock, signal and battery indicators never overlap JOINT.
        appRoot = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        val webParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        appRoot.addView(webView, webParams)
        setContentView(appRoot)
        ViewCompat.setOnApplyWindowInsetsListener(appRoot) { _, insets ->
            val systemBars = insets.getInsets(
                WindowInsetsCompat.Type.statusBars() or
                    WindowInsetsCompat.Type.navigationBars() or
                    WindowInsetsCompat.Type.displayCutout()
            )
            val topInset = systemBars.top
            val bottomInset = systemBars.bottom
            val updated = webView.layoutParams as FrameLayout.LayoutParams
            if (updated.topMargin != topInset || updated.bottomMargin != bottomInset) {
                updated.topMargin = topInset
                // Reserve the Android gesture/3-button navigation area outside the WebView.
                // This keeps JOINT's fixed bottom navigation above the device controls.
                updated.bottomMargin = bottomInset
                webView.layoutParams = updated
            }
            insets
        }
        ViewCompat.requestApplyInsets(appRoot)

        webView.settings.javaScriptEnabled = true
        // Stable marker lets the website select native FCM onboarding before bridge checks.
        webView.settings.userAgentString = "${webView.settings.userAgentString} JOINTNativeAndroid"
        webView.settings.domStorageEnabled = true
        webView.settings.databaseEnabled = true
        webView.settings.cacheMode = android.webkit.WebSettings.LOAD_DEFAULT
        webView.settings.loadsImagesAutomatically = true
        webView.isSaveEnabled = true
        // Allow playback after a real user tap and avoid WebView's extra media gate.
        webView.settings.mediaPlaybackRequiresUserGesture = false
        webView.settings.allowFileAccess = false
        // Required for user-selected content:// URIs returned by Android's picker.
        // File-system access remains disabled; access is limited to picked content.
        webView.settings.allowContentAccess = true
        webView.settings.mixedContentMode =
            android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(
                view: View?,
                callback: WebChromeClient.CustomViewCallback?
            ) {
                if (view == null) {
                    callback?.onCustomViewHidden()
                    return
                }
                if (activeCustomView != null) {
                    callback?.onCustomViewHidden()
                    return
                }

                activeCustomView = view
                customViewCallback = callback
                savedSystemUiVisibility = window.decorView.systemUiVisibility
                webView.visibility = View.GONE

                val container = FrameLayout(this@MainActivity).apply {
                    setBackgroundColor(Color.BLACK)
                    addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                }
                appRoot.addView(
                    container,
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                )
                window.decorView.systemUiVisibility = (
                    View.SYSTEM_UI_FLAG_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                )
            }

            override fun onHideCustomView() {
                hideCustomView()
            }

            override fun onShowFileChooser(
                view: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                if (filePathCallback == null || fileChooserParams == null) {
                    return false
                }

                // Complete any previous chooser request before opening a new one.
                pendingFileChooserCallback?.onReceiveValue(null)
                pendingFileChooserCallback = filePathCallback

                return try {
                    val pickerIntent = fileChooserParams.createIntent()
                    fileChooserLauncher.launch(
                        Intent.createChooser(pickerIntent, "Select image or video")
                    )
                    true
                } catch (_: Exception) {
                    pendingFileChooserCallback = null
                    filePathCallback.onReceiveValue(null)
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val origin = request.origin
                    val trustedOrigin =
                        origin.scheme == "https" &&
                        origin.host in listOf("myjointapp.com", "www.myjointapp.com")

                    if (!trustedOrigin) {
                        request.deny()
                        return@runOnUiThread
                    }

                    val requestedResources = request.resources.filter {
                        it == PermissionRequest.RESOURCE_VIDEO_CAPTURE ||
                        it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
                    }

                    if (requestedResources.isEmpty()) {
                        request.deny()
                        return@runOnUiThread
                    }

                    val missingPermissions = mutableListOf<String>()
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE in requestedResources &&
                        ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.CAMERA
                        ) != PackageManager.PERMISSION_GRANTED
                    ) {
                        missingPermissions.add(Manifest.permission.CAMERA)
                    }
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE in requestedResources &&
                        ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.RECORD_AUDIO
                        ) != PackageManager.PERMISSION_GRANTED
                    ) {
                        missingPermissions.add(Manifest.permission.RECORD_AUDIO)
                    }

                    if (missingPermissions.isEmpty()) {
                        try {
                            request.grant(requestedResources.toTypedArray())
                        } catch (_: IllegalStateException) {
                            request.deny()
                        }
                    } else {
                        pendingWebPermissionRequest?.let { previous ->
                            try { previous.deny() } catch (_: Exception) {}
                        }
                        pendingWebPermissionRequest = request
                        mediaPermissionLauncher.launch(missingPermissions.distinct().toTypedArray())
                    }
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (pendingWebPermissionRequest == request) {
                    pendingWebPermissionRequest = null
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {

            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url ?: return null
                return webViewAssetLoader.shouldInterceptRequest(url)
                    ?: super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return true
                val host = uri.host?.lowercase()

                if (uri.scheme == "https" &&
                    host in listOf("myjointapp.com", "www.myjointapp.com")
                ) return false

                if (host != null &&
                    (host == "paystack.com" ||
                     host.endsWith(".paystack.com") ||
                     host == "paystack.co" ||
                     host.endsWith(".paystack.co"))
                ) {
                    emit(
                        "billingError",
                        JSONObject().put(
                            "message",
                            "Use the JOINT website for Paystack payments."
                        )
                    )
                    return true
                }

                if (uri.scheme == "https") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {}
                }

                return true
            }

            override fun onPageStarted(
                view: WebView?,
                url: String?,
                favicon: Bitmap?
            ) {
                pageReady = false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                pageReady = true
                injectWalletIntegration()
                queryProducts()
                publishFcmTokenIfAllowed()
                handleNotificationIntent(intent)
            }
        }

        if (WebViewFeature.isFeatureSupported(
                WebViewFeature.WEB_MESSAGE_LISTENER
            )
        ) {
            WebViewCompat.addWebMessageListener(
                webView,
                "jointPlayBilling",
                setOf(
                    "https://myjointapp.com",
                    "https://www.myjointapp.com"
                ),
                WebViewCompat.WebMessageListener {
                    _, message: WebMessageCompat,
                    sourceOrigin, isMainFrame, replyProxy ->

                    if (!isMainFrame ||
                        sourceOrigin.scheme != "https" ||
                        sourceOrigin.host !in listOf(
                            "myjointapp.com",
                            "www.myjointapp.com"
                        )
                    ) return@WebMessageListener

                    handleBridgeMessage(
                        message.data ?: "{}",
                        replyProxy
                    )
                }
            )
        }
        if (WebViewFeature.isFeatureSupported(
        WebViewFeature.WEB_MESSAGE_LISTENER
    )
) {
    WebViewCompat.addWebMessageListener(
        webView,
        "jointNativePush",
        setOf(
            "https://myjointapp.com",
            "https://www.myjointapp.com"
        ),
        WebViewCompat.WebMessageListener {
            _, message: WebMessageCompat,
            sourceOrigin, isMainFrame, replyProxy ->

            if (!isMainFrame ||
                sourceOrigin.scheme != "https" ||
                sourceOrigin.host !in listOf(
                    "myjointapp.com",
                    "www.myjointapp.com"
                )
            ) return@WebMessageListener

            val request = try {
                JSONObject(message.data ?: "{}")
            } catch (_: Exception) {
                JSONObject()
            }

            when (request.optString("action")) {
                "getToken" -> {
                    val granted = ContextCompat.checkSelfPermission(
                        this@MainActivity, Manifest.permission.POST_NOTIFICATIONS
                    ) == PackageManager.PERMISSION_GRANTED
                    if (!granted) {
                        replyProxy.postMessage(JSONObject().put("action", "fcmTokenResult")
                            .put("granted", false).toString())
                    } else {
                        FirebaseMessaging.getInstance().token
                            .addOnCompleteListener { task ->
                                val response = JSONObject().put("action", "fcmTokenResult")
                                    .put("granted", true)
                                if (task.isSuccessful) response.put("token", task.result)
                                else response.put("error", task.exception?.message ?: "Unable to get FCM token")
                                replyProxy.postMessage(response.toString())
                            }
                    }
                }
                "requestPermission" -> runOnUiThread {
                    val alreadyGranted =
                        ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.POST_NOTIFICATIONS
                        ) == PackageManager.PERMISSION_GRANTED

                    if (alreadyGranted) {
                        replyProxy.postMessage(
                            JSONObject()
                                .put("action", "notificationPermissionResult")
                                .put("granted", true)
                                .toString()
                        )
                    } else if (pendingNotificationReply != null) {
                        replyProxy.postMessage(
                            JSONObject()
                                .put("action", "notificationPermissionResult")
                                .put("granted", false)
                                .put("error", "Permission request already in progress.")
                                .toString()
                        )
                    } else {
                        pendingNotificationReply = replyProxy
                        notificationPermissionLauncher.launch(
                            Manifest.permission.POST_NOTIFICATIONS
                        )
                    }
                }
                else -> replyProxy.postMessage(
                    JSONObject().put("ok", false)
                        .put("error", "Unsupported notification action.").toString()
                )
            }
        }
    )
}

        billingClient = BillingClient.newBuilder(this)
            .setListener(this)
            .enablePendingPurchases(
                PendingPurchasesParams.newBuilder()
                    .enableOneTimeProducts()
                    .build()
            )
            .enableAutoServiceReconnection()
            .build()

        billingClient.startConnection(
            object : BillingClientStateListener {

                override fun onBillingSetupFinished(
                    result: BillingResult
                ) {
                    if (result.responseCode ==
                        BillingClient.BillingResponseCode.OK
                    ) {
                        queryProducts()
                        queryExistingPurchases()
                    } else {
                        emit(
                            "billingError",
                            JSONObject().put(
                                "message",
                                result.debugMessage
                            )
                        )
                    }
                }

                override fun onBillingServiceDisconnected() {}
            }
        )

        // Restore the existing WebView history/current page after Android recreates
        // the Activity (for example, after memory pressure while JOINT is backgrounded).
        // This keeps the signed-in screen and navigation stack instead of forcing Home.
        val restoredState = savedInstanceState?.let { webView.restoreState(it) }
        if (restoredState == null || restoredState.size == 0) {
            webView.loadUrl("https://myjointapp.com/index.html")
        }
    }

    private fun publishFcmTokenIfAllowed() {
        if (!pageReady || ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
            if (token.isNotBlank() && ::webView.isInitialized) {
                webView.post {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new Event('jointNativePushToken'));", null
                    )
                }
            }
        }
    }

    private fun handleNotificationIntent(intent: Intent?) {
        val target = intent?.getStringExtra("joint_notification_url") ?: return
        intent.removeExtra("joint_notification_url")
        val safe = try {
            val uri = Uri.parse(target)
            if (uri.scheme == "https" && uri.host in listOf("myjointapp.com", "www.myjointapp.com")) uri.toString()
            else null
        } catch (_: Exception) { null }
        if (safe != null && ::webView.isInitialized) {
            webView.post { webView.loadUrl(safe) }
        }
    }

    private fun handleBridgeMessage(
        raw: String,
        reply: JavaScriptReplyProxy
    ) {
        val request = try {
            JSONObject(raw)
        } catch (_: Exception) {
            JSONObject()
        }

        when (request.optString("action")) {

            "getProducts" -> {
                queryProducts {
                    reply.postMessage(productsJson().toString())
                }
            }

            "buy" -> {
                val productId = request.optString("productId")
                val accountId = request.optString("accountId")

                runOnUiThread {
                    val details = products[productId]

                    if (details == null) {
                        reply.postMessage(
                            JSONObject()
                                .put("ok", false)
                                .put("error", "Product unavailable.")
                                .toString()
                        )
                    } else {
                        reply.postMessage(
                            JSONObject()
                                .put("ok", true)
                                .put("launching", true)
                                .toString()
                        )

                        launchPurchase(details, accountId)
                    }
                }
            }

            else -> {
                reply.postMessage(
                    JSONObject()
                        .put("ok", false)
                        .put("error", "Unsupported action.")
                        .toString()
                )
            }
        }
    }

    private fun queryProducts(done: (() -> Unit)? = null) {
        if (!::billingClient.isInitialized ||
            !billingClient.isReady
        ) {
            done?.invoke()
            return
        }

        val requested = productIds.map {
            QueryProductDetailsParams.Product.newBuilder()
                .setProductId(it)
                .setProductType(BillingClient.ProductType.INAPP)
                .build()
        }

        val params = QueryProductDetailsParams.newBuilder()
            .setProductList(requested)
            .build()

        billingClient.queryProductDetailsAsync(params) { result, response ->

            if (result.responseCode ==
                BillingClient.BillingResponseCode.OK
            ) {
                products.clear()

                response.productDetailsList.forEach {
                    products[it.productId] = it
                }

                if (pageReady) {
                    emit("products", productsJson())
                }

            } else {
                emit(
                    "billingError",
                    JSONObject().put("message", result.debugMessage)
                )
            }

            done?.invoke()
        }
    }

    private fun productsJson(): JSONObject {
        val array = JSONArray()

        products.values.forEach { item ->
            val offer =
                item.oneTimePurchaseOfferDetailsList?.firstOrNull()

            array.put(
                JSONObject()
                    .put("productId", item.productId)
                    .put("title", item.title)
                    .put("description", item.description)
                    .put(
                        "formattedPrice",
                        offer?.formattedPrice ?: ""
                    )
                    .put(
                        "priceCurrencyCode",
                        offer?.priceCurrencyCode ?: ""
                    )
                    .put(
                        "priceAmountMicros",
                        offer?.priceAmountMicros ?: 0
                    )
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("products", array)
    }

    private fun launchPurchase(
        details: ProductDetails,
        accountId: String
    ) {
        val offer =
            details.oneTimePurchaseOfferDetailsList?.firstOrNull()

        val productParams =
            BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details)
                .apply {
                    offer?.offerToken
                        ?.takeIf { it.isNotBlank() }
                        ?.let { setOfferToken(it) }
                }
                .build()

        val builder = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(productParams))

        if (accountId.isNotBlank()) {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest(accountId.toByteArray())

            val obfuscated = digest.joinToString("") {
                "%02x".format(it)
            }

            builder.setObfuscatedAccountId(obfuscated)
        }

        val result = billingClient.launchBillingFlow(
            this,
            builder.build()
        )

        if (result.responseCode !=
            BillingClient.BillingResponseCode.OK
        ) {
            emit(
                "billingError",
                JSONObject().put("message", result.debugMessage)
            )
        }
    }

    override fun onPurchasesUpdated(
        result: BillingResult,
        purchases: List<Purchase>?
    ) {
        when (result.responseCode) {

            BillingClient.BillingResponseCode.OK -> {
                purchases?.forEach {
                    sendPurchaseToPage(it)
                }
            }

            BillingClient.BillingResponseCode.USER_CANCELED -> {
                emit("purchaseCancelled", JSONObject())
            }

            else -> {
                emit(
                    "billingError",
                    JSONObject().put("message", result.debugMessage)
                )
            }
        }
    }

    private fun sendPurchaseToPage(purchase: Purchase) {
        val data = JSONObject()
            .put("purchaseToken", purchase.purchaseToken)
            .put("products", JSONArray(purchase.products))
            .put("orderId", purchase.orderId ?: "")
            .put("purchaseState", purchase.purchaseState)
            .put("isAcknowledged", purchase.isAcknowledged)
            .put("purchaseTime", purchase.purchaseTime)

        if (purchase.purchaseState ==
            Purchase.PurchaseState.PURCHASED
        ) {
            emit("purchase", data)
        } else {
            emit("purchasePending", data)
        }
    }

    private fun queryExistingPurchases() {
        val params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build()

        billingClient.queryPurchasesAsync(params) { result, list ->
            if (result.responseCode ==
                BillingClient.BillingResponseCode.OK
            ) {
                list.forEach {
                    sendPurchaseToPage(it)
                }
            }
        }
    }

    private fun injectWalletIntegration() {
        try {
            val script = assets.open("joint-play-billing.js")
                .bufferedReader()
                .use { it.readText() }

            webView.evaluateJavascript(script, null)
        } catch (_: Exception) {}
    }

    private fun emit(type: String, data: JSONObject) {
        if (!pageReady) return

        val event = JSONObject()
            .put("type", type)
            .put("data", data)

        val encoded = JSONObject.quote(event.toString())

        runOnUiThread {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent(" +
                    "'jointPlayBillingEvent'," +
                    "{detail:JSON.parse($encoded)}));",
                null
            )
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (::webView.isInitialized) {
            webView.saveState(outState)
        }
        super.onSaveInstanceState(outState)
    }

    override fun onPause() {
        if (::webView.isInitialized) {
            webView.onPause()
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            webView.onResume()
        }
        if (::billingClient.isInitialized &&
            billingClient.isReady
        ) {
            queryExistingPurchases()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleNotificationIntent(intent)
    }

    override fun onDestroy() {
        pendingFileChooserCallback?.onReceiveValue(null)
        pendingFileChooserCallback = null
        pendingWebPermissionRequest?.let {
            try { it.deny() } catch (_: Exception) {}
        }
        pendingWebPermissionRequest = null

        if (::billingClient.isInitialized) {
            billingClient.endConnection()
        }

        if (activeCustomView != null) {
            hideCustomView()
        }
        if (::webView.isInitialized) {
            webView.destroy()
        }

        super.onDestroy()
    }

    private fun hideCustomView() {
        val view = activeCustomView ?: return
        activeCustomView = null
        val callback = customViewCallback
        customViewCallback = null

        (view.parent as? ViewGroup)?.removeView(view)
        // The fullscreen container is the topmost FrameLayout child.
        if (::appRoot.isInitialized && appRoot.childCount > 1) {
            appRoot.removeViewAt(appRoot.childCount - 1)
        }
        webView.visibility = View.VISIBLE
        window.decorView.systemUiVisibility = savedSystemUiVisibility
        try { callback?.onCustomViewHidden() } catch (_: Exception) {}
    }

    private var backActionPending = false

    @Deprecated("Deprecated in Android API")
    override fun onBackPressed() {
        if (activeCustomView != null) {
            hideCustomView()
            return
        }

        if (!::webView.isInitialized) {
            super.onBackPressed()
            return
        }

        // Close Android-hosted HTML media viewers before navigating away.
        if (backActionPending) return
        backActionPending = true

        val closeOverlayScript = """
            (function () {
              const overlays = [
                [document.getElementById('jconv-media-viewer'), '.jconv-media-viewer-close'],
                [document.getElementById('room-sticker-viewer'), '.room-sticker-viewer-close'],
                [document.querySelector('.joint-comment-media-viewer'), '.joint-comment-media-close']
              ];
              for (const item of overlays) {
                const overlay = item[0];
                if (!overlay || overlay.hidden) continue;
                const close = overlay.querySelector(item[1]);
                if (close) close.click();
                else document.dispatchEvent(new KeyboardEvent('keydown', {
                  key: 'Escape', bubbles: true, cancelable: true
                }));
                return 'closed';
              }
              const fullscreen = document.fullscreenElement || document.webkitFullscreenElement;
              if (fullscreen) {
                const exit = document.exitFullscreen || document.webkitExitFullscreen;
                if (exit) exit.call(document);
                return 'closed';
              }
              return 'none';
            })();
        """.trimIndent()

        webView.evaluateJavascript(closeOverlayScript) { result ->
            backActionPending = false
            if (result == "\"closed\"") return@evaluateJavascript

            if (webView.canGoBack()) {
                webView.goBack()
                return@evaluateJavascript
            }

            val current = try { Uri.parse(webView.url ?: "") } catch (_: Exception) { null }
            val isJointHome = current?.host in listOf("myjointapp.com", "www.myjointapp.com") &&
                (current?.path.isNullOrBlank() || current?.path == "/" ||
                    current?.path == "/index.html")
            if (!isJointHome) {
                webView.loadUrl("https://myjointapp.com/index.html")
                return@evaluateJavascript
            }

            finish()
        }
    }
}
