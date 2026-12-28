import Flutter
import PDFKit

/// An open file. Its queue does one thing at a time. The temporary file is
/// deleted here and not in Dart, that can end before it does it.
final class PdfFile {
  private let temporary: String?
  private let queue = DispatchQueue(label: "foliflip_pdf", qos: .userInitiated)
  private var pdf: PDFDocument?
  private let lock = NSLock()
  private var isClosed = false

  init(temporary: String?) {
    self.temporary = temporary
  }

  private var closed: Bool {
    lock.lock()
    defer { lock.unlock() }
    return isClosed
  }

  func open(_ path: String, password: String?, _ result: @escaping FlutterResult) {
    queue.async { [self] in
      func fail(_ reason: String, _ message: String) {
        result(FlutterError(code: reason, message: message, details: nil))
      }
      guard FileManager.default.isReadableFile(atPath: path) else {
        return fail("unknown", "there is no file that can be read in \(path)")
      }
      guard let opened = PDFDocument(url: URL(fileURLWithPath: path)) else {
        return fail("invalid-file", "it is not a PDF")
      }
      if opened.isLocked {
        guard let password else { return fail("password-needed", "it is locked") }
        guard opened.unlock(withPassword: password) else { return fail("password-wrong", "it is still locked") }
      }
      // It raises an exception for a page that is not there.
      guard opened.pageCount > 0, let first = opened.page(at: 0) else {
        return fail("invalid-file", "it has no pages, or the first one is damaged")
      }
      pdf = opened
      let size = seen(first)
      result(["pageCount": opened.pageCount, "width": Int(size.width.rounded(.up)), "height": Int(size.height.rounded(.up))])
    }
  }

  /// The size of a page as it is seen: cut and turned. A damaged file can say
  /// any number, and one that does not fit in an Int would end the app.
  private func seen(_ page: PDFPage) -> CGSize {
    let box = page.bounds(for: .cropBox).size
    let size = page.rotation % 180 == 0 ? box : CGSize(width: box.height, height: box.width)
    func side(_ value: CGFloat) -> CGFloat { value.isFinite ? min(max(1, value), 1_000_000) : 1 }
    return CGSize(width: side(size.width), height: side(size.height))
  }

  /// Answers with the width, the height and the pixels, or with a 0 and what went wrong.
  func draw(_ index: Int, width: Int, height: Int, maxArea: Int, maxSide: Int, _ reply: @escaping FlutterBinaryReply) {
    queue.async { [self] in
      guard !closed, let pdf else { return reply(nil) }
      // What PDFKit makes for a page leaves with it.
      let answer = autoreleasepool { () -> Data in
        guard index < pdf.pageCount, let page = pdf.page(at: index) else { return Self.problem("there is no page \(index)") }
        let size = seen(page)
        let scale = min(
          CGFloat(width) / size.width, CGFloat(height) / size.height,
          (CGFloat(maxArea) / (size.width * size.height)).squareRoot(), CGFloat(maxSide) / max(size.width, size.height))
        let w = max(1, Int((size.width * scale).rounded()))
        let h = max(1, Int((size.height * scale).rounded()))
        var data = Self.header(w, h)
        data.count = 8 + w * h * 4
        let drawn = data.withUnsafeMutableBytes { bytes -> Bool in
          guard
            let context = CGContext(
              data: bytes.baseAddress! + 8, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
              space: CGColorSpaceCreateDeviceRGB(),
              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
          else { return false }
          context.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
          context.fill(CGRect(x: 0, y: 0, width: w, height: h))
          context.interpolationQuality = .high
          context.scaleBy(x: CGFloat(w) / size.width, y: CGFloat(h) / size.height)
          // It turns and cuts the page by itself.
          page.draw(with: .cropBox, to: context)
          return true
        }
        return drawn ? data : Self.problem("there is no memory for \(w) x \(h)")
      }
      reply(answer)
    }
  }

  private static func header(_ width: Int, _ height: Int) -> Data {
    var data = Data()
    for value in [Int32(width), Int32(height)] {
      withUnsafeBytes(of: value) { data.append(contentsOf: $0) }
    }
    return data
  }

  private static func problem(_ message: String) -> Data {
    header(0, 0) + Data(message.utf8)
  }

  func read(_ index: Int, links: Bool, _ result: @escaping FlutterResult) {
    queue.async { [self] in
      guard !closed, let pdf, index < pdf.pageCount, let page = pdf.page(at: index) else { return result(nil) }
      let found = links ? page.annotations.compactMap { link($0, of: page, in: pdf) } : []
      result(["words": page.string ?? "", "links": found])
    }
  }

  private func link(_ annotation: PDFAnnotation, of page: PDFPage, in pdf: PDFDocument) -> [String: Any]? {
    // Its type comes with a slash or without it.
    guard annotation.type?.hasSuffix("Link") == true, annotation.shouldDisplay else { return nil }
    let to: Any
    if let url = annotation.url ?? (annotation.action as? PDFActionURL)?.url {
      to = url.absoluteString
    } else if let target = (annotation.destination ?? (annotation.action as? PDFActionGoTo)?.destination)?.page {
      to = pdf.index(for: target)
    } else {
      return nil
    }
    let size = seen(page)
    let turn = page.transform(for: .cropBox)
    // The page is measured from its bottom, and the viewer from the top.
    let place = annotation.bounds.applying(turn)
    let bounds: [CGFloat] = [
      place.minX / size.width, 1 - place.maxY / size.height,
      place.maxX / size.width, 1 - place.minY / size.height,
    ]
    let words = annotation.contents ?? page.selection(for: annotation.bounds)?.string
    return ["to": to, "bounds": bounds.map(Double.init), "words": words ?? ""]
  }

  /// What is being drawn ends first.
  func close(_ done: @escaping () -> Void) {
    lock.lock()
    isClosed = true
    lock.unlock()
    queue.async { [self] in
      pdf = nil
      if let temporary { try? FileManager.default.removeItem(atPath: temporary) }
      done()
    }
  }
}
