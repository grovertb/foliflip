package com.foliflip.pdf

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.viewmanagers.FoliflipPdfPageManagerDelegate
import com.facebook.react.viewmanagers.FoliflipPdfPageManagerInterface

@ReactModule(name = PdfPageManager.NAME)
internal class PdfPageManager : SimpleViewManager<PdfPageView>(), FoliflipPdfPageManagerInterface<PdfPageView> {
  private val delegate = FoliflipPdfPageManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<PdfPageView> = delegate

  override fun getName() = NAME

  override fun createViewInstance(context: ThemedReactContext) = PdfPageView(context)

  override fun setFile(view: PdfPageView, value: String?) {
    view.file = value
  }

  override fun setPageIndex(view: PdfPageView, value: Int) {
    view.pageIndex = value
  }

  override fun setOpen(view: PdfPageView, value: Boolean) {
    view.open = value
  }

  override fun setEnlarged(view: PdfPageView, value: Boolean) {
    view.enlarged = value
  }

  override fun onAfterUpdateTransaction(view: PdfPageView) {
    super.onAfterUpdateTransaction(view)
    view.update()
  }

  override fun onDropViewInstance(view: PdfPageView) {
    view.clear()
    super.onDropViewInstance(view)
  }

  companion object {
    const val NAME = "FoliflipPdfPage"
  }
}
