package com.example.foliflip_pdf_example

import android.content.ContentProvider
import android.content.ContentValues
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File

/** Gives a file of the app as a file picker can do it: from its beginning to its end, only once. For the tests. */
class PipeProvider : ContentProvider() {
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor =
        openPipeHelper(uri, "application/pdf", null, null) { output, address, _, _, _ ->
            ParcelFileDescriptor.AutoCloseOutputStream(output).use { File(address.path!!).inputStream().copyTo(it) }
        }

    override fun onCreate() = true

    override fun getType(uri: Uri) = "application/pdf"

    override fun query(uri: Uri, projection: Array<String>?, selection: String?, args: Array<String>?, order: String?) = null

    override fun insert(uri: Uri, values: ContentValues?) = null

    override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<String>?) = 0

    override fun delete(uri: Uri, selection: String?, args: Array<String>?) = 0
}
