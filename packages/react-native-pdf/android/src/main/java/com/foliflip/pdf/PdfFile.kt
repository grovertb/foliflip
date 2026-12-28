package com.foliflip.pdf

import android.graphics.pdf.PdfRenderer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** An open file. PdfRenderer only takes one page at a time, so each file has one thread and a line of jobs. */
internal class PdfFile(private val renderer: PdfRenderer) {
  val pageCount = renderer.pageCount

  /** The open pages go first. */
  class Job(@Volatile var open: Boolean, val run: Job.(PdfRenderer) -> Unit)

  private val jobs = ArrayList<Job>()
  private var closed = false
  private val worker = Executors.newSingleThreadExecutor { Thread(it, "foliflip-pdf") }

  fun add(job: Job) {
    synchronized(jobs) {
      if (closed) return
      jobs += job
      worker.execute {
        val next = synchronized(jobs) { (jobs.find { it.open } ?: jobs.firstOrNull())?.also { jobs -= it } }
        next?.let { it.run(it, renderer) }
      }
    }
  }

  /** Nothing happens if it has already begun: what it draws is thrown away. */
  fun remove(job: Job) {
    synchronized(jobs) { jobs -= job }
  }

  /** What is being drawn ends first. */
  fun close(done: () -> Unit) {
    synchronized(jobs) {
      closed = true
      jobs.clear()
      worker.execute {
        renderer.close()
        done()
      }
      worker.shutdown()
    }
  }

  companion object {
    /** The open files, by their id, for the pages to find them. */
    val all = ConcurrentHashMap<String, PdfFile>()
  }
}
