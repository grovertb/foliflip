package com.foliflip.pdf

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

@ReactModule(name = FoliflipPdfModule.NAME)
class FoliflipPdfModule(context: ReactApplicationContext) : NativeFoliflipPdfSpec(context) {
  /** What this module opened, by its id: also while it is still opening. */
  private val openings = ConcurrentHashMap<String, Opening>()

  override fun open(id: String, file: String, password: String?, timeout: Double, promise: Promise) {
    val opening = Opening(reactApplicationContext, file, password, timeout.toInt()) { loaded, total ->
      emitOnProgress(Arguments.createMap().apply {
        putString("id", id)
        putDouble("loaded", loaded.toDouble())
        putDouble("total", total.toDouble())
      })
    }
    openings[id] = opening
    // One for each file: one that waits for its server does not hold the others.
    thread(name = "foliflip-pdf-open") {
      try {
        val (pdf, first) = opening.open()
        PdfFile.all[id] = pdf
        // It was closed while it opened.
        if (opening.cancelled) PdfFile.all.remove(id)?.close {}
        promise.resolve(Arguments.createMap().apply {
          putInt("pageCount", pdf.pageCount)
          putInt("width", first.width)
          putInt("height", first.height)
        })
      } catch (error: Throwable) {
        openings.remove(id)
        promise.reject((error as? PdfFailure)?.reason ?: "unknown", error.message ?: error.toString(), error)
      }
    }
  }

  override fun close(id: String, promise: Promise) {
    openings.remove(id)?.cancel()
    PdfFile.all.remove(id)?.close { promise.resolve(null) } ?: promise.resolve(null)
  }

  /** React Native goes away, or the app is reloaded. */
  override fun invalidate() {
    for (id in openings.keys) {
      openings.remove(id)?.cancel()
      PdfFile.all.remove(id)?.close {}
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "FoliflipPdf"
  }
}
