package com.foliflip.foliflip_pdf

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Point
import android.graphics.RectF
import android.graphics.pdf.LoadParams
import android.graphics.pdf.PdfRenderer
import android.graphics.pdf.models.selection.SelectionBoundary
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.annotation.RequiresApi
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** The buffer of a page of a phone is used again for the next one. A larger one is let go. */
private const val KEPT = 8_000_000

/** Passwords, links and words arrived with Android 15. */
private val modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM

/**
 * An open file. Its thread does one thing at a time, because the reader of the system cannot do more. The [temporary]
 * file is deleted here and not in Dart: when the reader leaves with the back button, Dart ends before it can do it.
 */
internal class PdfFile(
    private val content: ContentResolver,
    private val temporary: File?,
) {
    private val thread = Executors.newSingleThreadExecutor()
    private var pdf: PdfRenderer? = null
    private var buffer: ByteBuffer? = null

    @Volatile private var closed = false

    /** With [copy], the file is an address of another app, and it is copied to the temporary one first. */
    fun open(file: String, copy: Boolean, password: String?, result: MethodChannel.Result) = thread.execute {
        fun fail(reason: String, error: Throwable) = result.error(reason, error.toString(), null)
        val input =
            try {
                if (copy) copy(Uri.parse(file), temporary!!)
                ParcelFileDescriptor.open(temporary ?: File(file), ParcelFileDescriptor.MODE_READ_ONLY)
            } catch (error: Exception) {
                return@execute fail("unknown", error)
            }
        try {
            val opened = if (modern) openModern(input, password) else PdfRenderer(input)
            pdf = opened
            if (opened.pageCount == 0) throw IOException("it has no pages")
            val (width, height) = opened.openPage(0).use { maxOf(1, it.width) to maxOf(1, it.height) }
            result.success(mapOf("pageCount" to opened.pageCount, "width" to width, "height" to height))
        } catch (error: SecurityException) {
            input.closeQuietly()
            // Another protection, such as a certificate. Newer versions say that the file is not valid.
            val locked = error.message != "unsupported security scheme"
            fail(if (!locked) "invalid-file" else if (!modern) "old-system" else if (password == null) "password-needed" else "password-wrong", error)
        } catch (error: Throwable) {
            input.closeQuietly()
            // The last one is the first page, when it cannot be read.
            fail(if (error is IOException || error is IllegalStateException) "invalid-file" else "unknown", error)
        }
    }

    private fun copy(from: Uri, to: File) {
        val input = content.openInputStream(from) ?: throw IOException("nothing to read in $from")
        input.use {
            to.outputStream().use { output ->
                val part = ByteArray(1 shl 16)
                while (true) {
                    val size = input.read(part)
                    if (size < 0) return
                    if (closed) throw IOException("closed")
                    output.write(part, 0, size)
                }
            }
        }
    }

    @RequiresApi(35)
    private fun openModern(input: ParcelFileDescriptor, password: String?): PdfRenderer {
        val params = LoadParams.Builder()
        if (password != null) params.setPassword(password)
        return PdfRenderer(input, params.build())
    }

    /** Answers with the width, the height and the pixels, or with a 0 and what went wrong. */
    fun draw(page: Int, width: Int, height: Int, maxArea: Int, maxSide: Int, reply: BinaryMessenger.BinaryReply) =
        thread.execute {
            // Also when there is no memory.
            val answer =
                try {
                    if (closed) null else picture(page, width, height, maxArea, maxSide)
                } catch (error: Throwable) {
                    val message = error.toString().toByteArray()
                    header(8 + message.size, 0, 0).put(message)
                }
            // It is copied before this returns.
            reply.reply(answer)
        }

    private fun picture(index: Int, width: Int, height: Int, maxArea: Int, maxSide: Int): ByteBuffer {
        var bitmap: Bitmap? = null
        try {
            pdf!!.openPage(index).use { page ->
                val w = maxOf(1, page.width).toDouble()
                val h = maxOf(1, page.height).toDouble()
                val scale = min(min(width / w, height / h), min(sqrt(maxArea / (w * h)), maxSide / maxOf(w, h)))
                bitmap = Bitmap.createBitmap(maxOf(1, (w * scale).roundToInt()), maxOf(1, (h * scale).roundToInt()), Bitmap.Config.ARGB_8888)
                bitmap.eraseColor(Color.WHITE)
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            }
            return bitmap!!.let {
                val answer = header(8 + it.byteCount, it.width, it.height)
                it.copyPixelsToBuffer(answer)
                answer
            }
        } finally {
            // Without waiting for the garbage collector.
            bitmap?.recycle()
        }
    }

    private fun header(size: Int, width: Int, height: Int): ByteBuffer {
        val room = buffer?.takeIf { it.capacity() >= size } ?: ByteBuffer.allocateDirect(size).order(ByteOrder.nativeOrder())
        buffer = room.takeIf { it.capacity() <= KEPT }
        room.clear()
        return room.putInt(width).putInt(height)
    }

    fun read(page: Int, links: Boolean, result: MethodChannel.Result) = thread.execute {
        try {
            result.success(if (closed || !modern) null else readModern(page, links))
        } catch (error: Throwable) {
            result.error("unknown", error.toString(), null)
        }
    }

    @RequiresApi(35)
    private fun readModern(index: Int, links: Boolean): Map<String, Any?> =
        pdf!!.openPage(index).use { page ->
            fun link(to: Any, bounds: List<RectF>) =
                mapOf(
                    "to" to to,
                    "bounds" to bounds.flatMap { listOf(it.left / page.width, it.top / page.height, it.right / page.width, it.bottom / page.height) }.map { it.toDouble() },
                    "words" to bounds.joinToString(" ") { wordsIn(page, it) },
                )
            mapOf(
                "words" to page.textContents.joinToString("\n") { it.text },
                "links" to
                    if (!links) {
                        emptyList()
                    } else {
                        page.linkContents.map { link(it.uri.toString(), it.bounds) } +
                            page.gotoLinks.map { link(it.destination.pageNumber, it.bounds) }
                    },
            )
        }

    /** The words under a link. The reader looks for the nearest ones, that can be of another place. */
    @RequiresApi(35)
    private fun wordsIn(page: PdfRenderer.Page, place: RectF): String {
        val inside = (place.height() / 4).roundToInt()
        val selected =
            page.selectContent(
                SelectionBoundary(Point(place.left.roundToInt(), place.top.roundToInt() + inside)),
                SelectionBoundary(Point(place.right.roundToInt(), place.bottom.roundToInt() - inside)),
            )
        return selected
            ?.selectedTextContents
            .orEmpty()
            .filter { found -> found.bounds.all { place.contains(it.centerX(), it.centerY()) } }
            .joinToString(" ") { it.text.trim() }
    }

    /** What is being drawn ends first. */
    fun close(done: () -> Unit) {
        closed = true
        thread.execute {
            pdf?.let { runCatching { it.close() } }
            pdf = null
            buffer = null
            temporary?.delete()
            done()
        }
        thread.shutdown()
    }

    private fun ParcelFileDescriptor.closeQuietly() {
        runCatching { close() }
    }
}
