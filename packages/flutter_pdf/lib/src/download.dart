import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'errors.dart';

Directory get _folder => Directory('${Directory.systemTemp.path}/foliflip_pdf');

int _names = 0;

/// A new place for a file that is only needed while it is open. The number of
/// the process goes first, to know later if someone still uses it.
Future<File> temporaryFile() async {
  final folder = await _folder.create(recursive: true);
  final now = DateTime.now().microsecondsSinceEpoch;
  return File('${folder.path}/$pid-$now-${_names++}.pdf');
}

Future<void>? _sweeping;

/// Deletes what was left by an app that was killed. Once is enough: this
/// process deletes its own.
Future<void> sweep() => _sweeping ??= sweepNow();

@visibleForTesting
Future<void> sweepNow() async {
  try {
    if (!await _folder.exists()) return;
    await for (final file in _folder.list()) {
      final owner = int.tryParse(file.uri.pathSegments.last.split('-').first);
      // An app can have several processes, and they see each other here.
      if (owner == pid || await Directory('/proc/$owner').exists()) continue;
      // One that cannot be deleted does not keep the others.
      await file.delete().then<void>((_) {}, onError: (_) {});
    }
  } on FileSystemException {
    // The next app that starts does it, and this one opens its file.
  }
}

/// Brings a whole file. It fails with a [PdfError]. When [stop] ends, so does
/// the connection.
Future<void> download(
  Uri from,
  File to, {
  required Duration timeout,
  required Future<void> stop,
  void Function(int loaded, int total)? onProgress,
}) async {
  final client = HttpClient();
  unawaited(stop.then((_) => client.close(force: true)));
  final forever = timeout <= Duration.zero;
  RandomAccessFile? out;
  try {
    final asked = client.getUrl(from).then((request) => request.close());
    final response = await (forever ? asked : asked.timeout(timeout));
    if (response.statusCode ~/ 100 != 2) {
      throw PdfError(PdfErrorReason.server, status: response.statusCode);
    }
    // The server says the size of what it sends, which is less than the size
    // of the file if it compresses it.
    final whole =
        response.compressionState ==
        HttpClientResponseCompressionState.notCompressed;
    final total = whole && response.contentLength > 0
        ? response.contentLength
        : 0;
    out = await to.open(mode: FileMode.write);
    var loaded = 0;
    await for (final part in forever ? response : response.timeout(timeout)) {
      await out.writeFrom(part);
      loaded += part.length;
      try {
        onProgress?.call(loaded, total);
      } catch (error, stack) {
        // It is of the app, and the file still opens.
        FlutterError.reportError(
          FlutterErrorDetails(
            exception: error,
            stack: stack,
            library: 'foliflip_pdf',
            context: ErrorDescription('in onProgress'),
          ),
        );
      }
    }
  } catch (error) {
    if (error is PdfError || error is FileSystemException) rethrow;
    // Also what was badly compressed, or sends to another kind of address.
    throw PdfError(PdfErrorReason.connection, cause: error);
  } finally {
    client.close(force: true);
    await out?.close();
  }
}
