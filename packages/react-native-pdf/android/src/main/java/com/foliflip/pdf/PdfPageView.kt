package com.foliflip.pdf

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.accessibility.AccessibilityManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.Event
import kotlin.math.min
import kotlin.math.sqrt

private const val ZOOM_WIDTH = 2160f
// 64 MB. A graphics card may not take a longer side.
private const val MAX_AREA = 16e6f
private const val MAX_SIDE = 4096f

/** Asks for the picture of a page when it knows its size, and holds it. To write a file for an Image takes longer than to draw most pages. */
internal class PdfPageView(context: Context) : View(context) {
  var file: String? = null
  var pageIndex = 0
  var enlarged = false
  var open = false
    set(value) {
      field = value
      job?.open = value
    }

  private val reader = context.getSystemService(AccessibilityManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val place = RectF()
  private var bitmap: Bitmap? = null
  /** The last one asked for: what an older one brings is thrown away. */
  @Volatile private var job: PdfFile.Job? = null
  private var source: Any? = null
  private var drawn = 0f

  /** After its props or its size change. */
  fun update() {
    val now = Triple(file, pageIndex, enlarged)
    if (now != source) {
      clear()
      source = now
    }
    if (width == 0 || height == 0) return
    // Above 2.4 pixels per point the eye gains nothing and the memory doubles.
    val screen = min(width.toFloat(), width / resources.displayMetrics.density * 2.4f)
    val wanted = if (enlarged) maxOf(ZOOM_WIDTH, screen * 1.5f) else screen
    // A phone on its side needs a larger picture. The old one stays meanwhile.
    if (wanted <= drawn * 1.1f) return
    val pdf = PdfFile.all[file] ?: return
    drawn = wanted
    cancel()
    job = PdfFile.Job(open) { draw(this, it, wanted, wanted * height / width) }.also(pdf::add)
  }

  /** Frees the picture and forgets what was asked for. */
  fun clear() {
    cancel()
    drawn = 0f
    show(null)
  }

  private fun cancel() {
    job?.let { PdfFile.all[file]?.remove(it) }
    job = null
  }

  private fun show(picture: Bitmap?) {
    bitmap?.recycle()
    bitmap = picture
    invalidate()
  }

  /** On the thread of the file. */
  private fun draw(mine: PdfFile.Job, renderer: PdfRenderer, w: Float, h: Float) {
    fun later(run: () -> Unit) = main.post { if (job === mine) run() }
    try {
      renderer.openPage(pageIndex).use { page ->
        val pw = maxOf(1, page.width)
        val ph = maxOf(1, page.height)
        // A page with other proportions fits inside with its own.
        val scale = minOf(minOf(w / pw, h / ph), sqrt(MAX_AREA / pw / ph), MAX_SIDE / maxOf(pw, ph))
        val picture = Bitmap.createBitmap(maxOf(1, (pw * scale).toInt()), maxOf(1, (ph * scale).toInt()), Bitmap.Config.ARGB_8888)
        picture.eraseColor(Color.WHITE)
        page.render(picture, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        picture.prepareToDraw()
        main.post {
          if (job === mine) {
            show(picture)
            tell("topDrawn") {
              putInt("width", pw)
              putInt("height", ph)
            }
          } else picture.recycle()
        }
        if (enlarged || job !== mine) return
        // Before Android 15 there are none.
        val words = if (Build.VERSION.SDK_INT >= 35) runCatching { wordsOf(page) }.getOrDefault("") else ""
        val links = if (Build.VERSION.SDK_INT >= 35) runCatching { linksOf(page, reader.isTouchExplorationEnabled) }.getOrDefault("[]") else "[]"
        later {
          tell("topRead") {
            putString("words", words)
            putString("links", links)
          }
        }
      }
    } catch (error: Throwable) {
      later {
        tell("topFailed") {
          putString("reason", if (error is OutOfMemoryError) "unknown" else "invalid-file")
          putString("message", "page ${pageIndex + 1}: ${error.message ?: error}")
        }
      }
    }
  }

  private fun tell(name: String, fill: WritableMap.() -> Unit) {
    @Suppress("DEPRECATION") // the other one is not in React Native 0.80
    UIManagerHelper.getEventDispatcherForReactTag(context as ReactContext, id)
        ?.dispatchEvent(PageEvent(UIManagerHelper.getSurfaceId(this), id, name, Arguments.createMap().apply(fill)))
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) = update()

  override fun onDraw(canvas: Canvas) {
    val picture = bitmap ?: return
    val scale = min(width.toFloat() / picture.width, height.toFloat() / picture.height)
    val x = (width - picture.width * scale) / 2
    val y = (height - picture.height * scale) / 2
    place.set(x, y, width - x, height - y)
    canvas.drawBitmap(picture, null, place, paint)
  }
}

private class PageEvent(surface: Int, view: Int, private val name: String, private val data: WritableMap) :
    Event<PageEvent>(surface, view) {
  override fun getEventName() = name
  override fun canCoalesce() = false
  override fun getEventData() = data
}
