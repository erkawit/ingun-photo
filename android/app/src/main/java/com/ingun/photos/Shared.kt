package com.ingun.photos

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/** Lends files from one folder of the app to others, each with its own permission: pictures to share, and updates to install. */
class Shared : ContentProvider() {
    companion object {
        fun dir(c: Context) = File(c.cacheDir, "shared").apply { mkdirs() }

        /** A new file to lend. Those older than a day are gone by then. */
        fun file(c: Context, name: String): File {
            dir(c).listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 86_400_000 }?.forEach { it.delete() }
            return File(dir(c), name)
        }
        fun uri(c: Context, f: File): Uri = Uri.Builder().scheme("content").authority("${c.packageName}.shared").path(f.name).build()
    }

    private fun file(uri: Uri): File {
        val name = uri.lastPathSegment ?: throw FileNotFoundException()
        val f = File(dir(context!!), name)
        if (f.canonicalFile.parentFile != dir(context!!).canonicalFile || !f.exists()) throw FileNotFoundException(name)
        return f
    }

    override fun onCreate() = true
    override fun getType(uri: Uri) = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(uri.path!!.substringAfterLast('.')) ?: "application/octet-stream"
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor = ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY)
    override fun query(uri: Uri, cols: Array<out String>?, s: String?, a: Array<out String>?, o: String?): Cursor {
        val f = file(uri)
        val names = cols ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        return MatrixCursor(names, 1).apply { addRow(names.map { if (it == OpenableColumns.DISPLAY_NAME) f.name else if (it == OpenableColumns.SIZE) f.length() else null }) }
    }
    override fun insert(uri: Uri, v: ContentValues?): Uri? = null
    override fun delete(uri: Uri, s: String?, a: Array<out String>?) = 0
    override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<out String>?) = 0
}
