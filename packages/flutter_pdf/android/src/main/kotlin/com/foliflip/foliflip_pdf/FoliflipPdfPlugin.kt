package com.foliflip.foliflip_pdf

import android.content.Context
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

private const val PICTURES = "foliflip_pdf/draw"

/** Passes what Dart asks to the file it is about. */
class FoliflipPdfPlugin :
    FlutterPlugin,
    MethodChannel.MethodCallHandler,
    BinaryMessenger.BinaryMessageHandler {
    private lateinit var context: Context
    private lateinit var channel: MethodChannel
    private val files = HashMap<Int, PdfFile>()

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        context = binding.applicationContext
        channel = MethodChannel(binding.binaryMessenger, "foliflip_pdf")
        channel.setMethodCallHandler(this)
        binding.binaryMessenger.setMessageHandler(PICTURES, this)
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        channel.setMethodCallHandler(null)
        binding.binaryMessenger.setMessageHandler(PICTURES, null)
        files.values.forEach { it.close {} }
        files.clear()
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        val id = call.argument<Int>("id")!!
        when (call.method) {
            // Before a download, that the engine may not see end.
            "start" -> {
                val file = PdfFile(context.contentResolver, call.argument<String>("temporary")?.let(::File))
                // After a hot restart the numbers begin again.
                files.put(id, file)?.close {}
                result.success(null)
            }
            "open" ->
                files[id]?.open(call.argument("file")!!, call.argument("copy")!!, call.argument("password"), result)
                    ?: result.success(null)
            "read" -> files[id]?.read(call.argument("page")!!, call.argument("links")!!, result) ?: result.success(null)
            "close" -> files.remove(id)?.close { result.success(null) } ?: result.success(null)
            else -> result.notImplemented()
        }
    }

    /** Draws a page. The message is six numbers, in the order of the constants of Dart. */
    override fun onMessage(message: ByteBuffer?, reply: BinaryMessenger.BinaryReply) {
        val ask = message!!.order(ByteOrder.nativeOrder()).asIntBuffer()
        val file = files[ask[0]] ?: return reply.reply(null)
        file.draw(ask[1], ask[2], ask[3], maxArea = ask[4], maxSide = ask[5], reply)
    }
}
