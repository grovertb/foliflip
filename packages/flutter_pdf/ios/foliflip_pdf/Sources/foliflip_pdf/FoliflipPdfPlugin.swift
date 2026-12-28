import Flutter

/// Passes what Dart asks to the file it is about.
public class FoliflipPdfPlugin: NSObject, FlutterPlugin {
  private var files: [Int: PdfFile] = [:]

  public static func register(with registrar: FlutterPluginRegistrar) {
    let messenger = registrar.messenger()
    let instance = FoliflipPdfPlugin()
    let channel = FlutterMethodChannel(name: "foliflip_pdf", binaryMessenger: messenger)
    registrar.addMethodCallDelegate(instance, channel: channel)
    messenger.setMessageHandlerOnChannel("foliflip_pdf/draw") { [weak instance] message, reply in
      guard let instance, let message else { return reply(nil) }
      instance.draw(message, reply)
    }
    // Without this, nobody tells it when the engine ends.
    registrar.publish(instance)
  }

  public func detachFromEngine(for registrar: FlutterPluginRegistrar) {
    files.values.forEach { $0.close {} }
    files.removeAll()
  }

  public func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    guard let ask = call.arguments as? [String: Any], let id = ask["id"] as? Int else {
      return result(FlutterMethodNotImplemented)
    }
    switch call.method {
    // Before a download, that the engine may not see end.
    case "start":
      let file = PdfFile(temporary: ask["temporary"] as? String)
      // After a hot restart the numbers begin again.
      files.updateValue(file, forKey: id)?.close {}
      result(nil)
    case "open":
      guard let file = files[id] else { return result(nil) }
      file.open(ask["file"] as? String ?? "", password: ask["password"] as? String, result)
    case "read":
      guard let file = files[id] else { return result(nil) }
      file.read(ask["page"] as? Int ?? 0, links: ask["links"] as? Bool ?? true, result)
    case "close":
      guard let file = files.removeValue(forKey: id) else { return result(nil) }
      file.close { result(nil) }
    default:
      result(FlutterMethodNotImplemented)
    }
  }

  /// Draws a page. The message is six numbers, in the order of the constants of Dart.
  private func draw(_ message: Data, _ reply: @escaping FlutterBinaryReply) {
    let ask = message.withUnsafeBytes { bytes in
      (0..<bytes.count / 4).map { Int(bytes.loadUnaligned(fromByteOffset: $0 * 4, as: Int32.self)) }
    }
    guard ask.count == 6, let file = files[ask[0]] else { return reply(nil) }
    file.draw(ask[1], width: ask[2], height: ask[3], maxArea: ask[4], maxSide: ask[5], reply)
  }
}
