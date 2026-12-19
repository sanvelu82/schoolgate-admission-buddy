package com.sandeepv.svv_ecampus

import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    // Fee receipts (lib/services/receipt_service.dart): show a PDF page, save a PDF to Downloads.
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "school/receipt").setMethodCallHandler { call, result ->
            val pdf = call.argument<ByteArray>("pdf")
            when {
                pdf == null && (call.method == "render" || call.method == "save") -> result.error("bad-args", "No PDF", null)
                call.method == "render" -> inBackground(result) { renderFirstPage(pdf!!, call.argument<Int>("width") ?: 2000) }
                call.method == "save" -> inBackground(result) { saveToDownloads(pdf!!, call.argument<String>("name") ?: "Fee-Receipt.pdf") }
                else -> result.notImplemented()
            }
        }
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }

    private fun inBackground(result: MethodChannel.Result, work: () -> Any?) {
        worker.execute {
            try {
                val value = work()
                main.post { result.success(value) }
            } catch (e: Throwable) {
                main.post { result.error("receipt-failed", e.message, null) }
            }
        }
    }

    /** First page as a PNG, `width` pixels wide. */
    private fun renderFirstPage(pdf: ByteArray, width: Int): ByteArray {
        val file = File.createTempFile("receipt", ".pdf", cacheDir)
        try {
            file.writeBytes(pdf)
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { fd ->
                PdfRenderer(fd).use { renderer ->
                    renderer.openPage(0).use { page ->
                        val bitmap = Bitmap.createBitmap(width, width * page.height / page.width, Bitmap.Config.ARGB_8888)
                        bitmap.eraseColor(Color.WHITE)
                        page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        val out = ByteArrayOutputStream()
                        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
                        bitmap.recycle()
                        return out.toByteArray()
                    }
                }
            }
        } finally {
            file.delete()
        }
    }

    /** True when saved in the phone's Downloads folder. Android 9 and older need a storage permission for that: false. */
    private fun saveToDownloads(pdf: ByteArray, name: String): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IllegalStateException("Downloads not available")
        try {
            (contentResolver.openOutputStream(uri) ?: throw IllegalStateException("Could not write the file")).use { it.write(pdf) }
            contentResolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            return true
        } catch (e: Throwable) {
            contentResolver.delete(uri, null, null)
            throw e
        }
    }
}
