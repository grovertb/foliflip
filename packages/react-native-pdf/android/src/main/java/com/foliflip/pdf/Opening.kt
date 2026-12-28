package com.foliflip.pdf

import android.content.Context
import android.graphics.pdf.LoadParams
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Size
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** The reason is one of PdfErrorReason. The one of a server has its status: "server 404". */
internal class PdfFailure(val reason: String, message: String?, cause: Throwable? = null) : Exception(message, cause)

/** Gets a file and opens it. */
internal class Opening(
    private val context: Context,
    private val address: String,
    private val password: String?,
    private val timeout: Int,
    private val progress: (Long, Long) -> Unit,
) {
  @Volatile var cancelled = false
    private set
  @Volatile private var connection: HttpURLConnection? = null

  fun cancel() {
    cancelled = true
    // In Android it can write to the network.
    connection?.let { Thread(it::disconnect).start() }
  }

  fun open(): Pair<PdfFile, Size> {
    val file = descriptor()
    try {
      val renderer = renderer(file)
      try {
        if (renderer.pageCount == 0) throw PdfFailure("invalid-file", "it has no pages")
        val first = try {
          renderer.openPage(0).use { Size(it.width, it.height) }
        } catch (error: Exception) {
          throw PdfFailure("invalid-file", "its first page is damaged", error)
        }
        if (first.width < 1 || first.height < 1) throw PdfFailure("invalid-file", "its first page has no size")
        return PdfFile(renderer) to first
      } catch (error: Throwable) {
        renderer.close()
        throw error
      }
    } catch (error: Throwable) {
      runCatching { file.close() } // some versions already did
      throw error
    }
  }

  private fun renderer(file: ParcelFileDescriptor): PdfRenderer {
    val locked = !password.isNullOrEmpty()
    try {
      return if (locked && Build.VERSION.SDK_INT >= 35) PdfRenderer(file, LoadParams.Builder().setPassword(password).build())
      else PdfRenderer(file)
    } catch (error: SecurityException) {
      // Another protection, such as a certificate. Newer versions say that the file is not valid.
      if (error.message == "unsupported security scheme") throw PdfFailure("invalid-file", error.message, error)
      val reason = if (Build.VERSION.SDK_INT < 35) "old-system" else if (locked) "password-wrong" else "password-needed"
      throw PdfFailure(reason, error.message, error)
    } catch (error: Exception) {
      throw PdfFailure("invalid-file", error.message, error)
    }
  }

  private fun descriptor(): ParcelFileDescriptor {
    val uri = Uri.parse(address)
    return when (uri.scheme?.lowercase()) {
      "http", "https" -> download()
      // It may come from the network, and PdfRenderer needs a file that it can go through.
      "content", "android.resource" ->
          temporary { out -> context.contentResolver.openInputStream(uri)!!.use { copy(it, out) } }
      "file" -> ParcelFileDescriptor.open(File(uri.path!!), ParcelFileDescriptor.MODE_READ_ONLY)
      else ->
          if ('/' in address) ParcelFileDescriptor.open(File(address), ParcelFileDescriptor.MODE_READ_ONLY)
          else resource()
    }
  }

  /** In a release build, resolveAssetSource gives only the name of a file of the app. */
  private fun resource(): ParcelFileDescriptor {
    val id = context.resources.getIdentifier(address, "raw", context.packageName)
    if (id == 0) throw PdfFailure("unknown", "there is no file \"$address\" in the app")
    return temporary { out -> context.resources.openRawResource(id).use { copy(it, out) } }
  }

  /** A file without a name: the system deletes it when it is closed, even if the app is killed. */
  private fun temporary(fill: (FileOutputStream) -> Unit): ParcelFileDescriptor {
    val path = File.createTempFile("foliflip", ".pdf", context.cacheDir)
    val file = try {
      ParcelFileDescriptor.open(path, ParcelFileDescriptor.MODE_READ_WRITE)
    } finally {
      path.delete()
    }
    try {
      fill(FileOutputStream(file.fileDescriptor))
      return file
    } catch (error: Throwable) {
      file.close()
      throw error
    }
  }

  private fun download(): ParcelFileDescriptor {
    try {
      val from = connect()
      val status = from.responseCode
      if (status !in 200..299) throw PdfFailure("server $status", "the server answered $status")
      // -1 when it is not known, also in a compressed file.
      val total = maxOf(0, from.contentLengthLong)
      return temporary { out -> from.inputStream.use { copy(it, out) { loaded -> progress(loaded, total) } } }
    } catch (error: IOException) {
      throw error as? Full ?: PdfFailure("connection", error.message ?: error.toString(), error)
    } finally {
      connection?.disconnect()
    }
  }

  /** Follows the way from http to https, that Android does not. */
  private fun connect(): HttpURLConnection {
    var url = URL(address)
    while (true) {
      val it = url.openConnection() as HttpURLConnection
      connection = it
      if (cancelled) throw IOException("it was cancelled")
      it.connectTimeout = timeout
      it.readTimeout = timeout
      val next = if (it.responseCode in 300..399) it.getHeaderField("Location")?.let { to -> URL(url, to) } else null
      if (next == null || url.protocol == "https" || next.protocol != "https") return it
      it.disconnect()
      url = next
    }
  }

  private fun copy(from: InputStream, to: FileOutputStream, tell: (Long) -> Unit = {}) {
    val piece = ByteArray(64 * 1024)
    var loaded = 0L
    var told = SystemClock.uptimeMillis()
    while (true) {
      if (cancelled) throw IOException("it was cancelled")
      val read = from.read(piece)
      if (read < 0) return tell(loaded)
      try {
        to.write(piece, 0, read)
      } catch (error: IOException) {
        throw Full(error)
      }
      loaded += read
      val now = SystemClock.uptimeMillis()
      if (now - told >= 100) {
        told = now
        tell(loaded)
      }
    }
  }

  /** The phone has no room: it is not the connection. */
  private class Full(cause: IOException) : IOException(cause.message, cause)
}
