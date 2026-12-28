package com.foliflip.pdf

import android.graphics.Point
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.graphics.pdf.models.selection.SelectionBoundary
import androidx.annotation.RequiresApi
import org.json.JSONArray
import org.json.JSONObject

/** The words of a page, for screen readers. A scanned one has none. */
@RequiresApi(35)
internal fun wordsOf(page: PdfRenderer.Page) = page.textContents.joinToString("\n") { it.text }

/** The links of a page, as the JSON of a list of NativeLink. Their names take long, so they are only for screen readers. */
@RequiresApi(35)
internal fun linksOf(page: PdfRenderer.Page, names: Boolean): String {
  val all = JSONArray()
  fun add(to: Any, bounds: List<RectF>) {
    if (bounds.isEmpty()) return
    val lines = JSONArray()
    for (it in bounds)
      lines.put(JSONArray(listOf(it.left / page.width, it.top / page.height, it.right / page.width, it.bottom / page.height)))
    val link = JSONObject().put("to", to).put("lines", lines)
    if (names) runCatching { link.put("label", wordsUnder(page, bounds)) }
    all.put(link)
  }
  for (it in page.gotoLinks) add(it.destination.pageNumber, it.bounds)
  for (it in page.linkContents) add(it.uri.toString(), it.bounds)
  return all.toString()
}

/** The words of a link, from its first line to its last one. */
@RequiresApi(35)
private fun wordsUnder(page: PdfRenderer.Page, lines: List<RectF>): String {
  val a = lines.first()
  val b = lines.last()
  fun between(y1: Float, y2: Float) =
      page.selectContent(SelectionBoundary(Point(a.left.toInt(), y1.toInt())), SelectionBoundary(Point(b.right.toInt(), y2.toInt())))
          ?.selectedTextContents.orEmpty()
          // Without words there, the system gives others that are near.
          .filter { part -> part.bounds.any { RectF.intersects(it, a) } }
          .joinToString(" ") { it.text }
  // Sometimes it does not find them by the middle of the line.
  return between(a.centerY(), b.centerY()).ifBlank { between(a.top, b.bottom) }
}
