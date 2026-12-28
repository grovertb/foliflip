import 'dart:async';

import 'package:flutter/services.dart';

import 'download.dart';
import 'errors.dart';
import 'file.dart';
import 'links.dart';

int _ids = 0;

/// Opens a PDF of the device or of a server. Nothing is uploaded.
///
/// [file] is a path, or an address that begins with `file://`, `content://`
/// (what the file picker of Android gives), `http://` or `https://`. One of a
/// server is downloaded whole to a temporary file.
///
/// It fails with a [PdfError].
Future<PdfFile> openPdf(
  String file, {

  /// For the files that need one.
  String? password,

  /// The links of the file work, where the system gives them: Android 15 and
  /// iPhone.
  bool links = true,

  /// Someone taps a link that leaves the book. The viewer never opens it: do
  /// it here. Without this, those links are left out.
  void Function(PdfLinkTap tap)? onLinkTap,

  /// How long to wait without receiving anything from the server.
  /// [Duration.zero] waits forever.
  Duration timeout = const Duration(seconds: 30),

  /// Bytes of the server read so far. The total is 0 when it is not known.
  void Function(int loaded, int total)? onProgress,

  /// Stops opening when it ends, and `openPdf` fails with a [PdfAborted]. Use
  /// it when another file is chosen before this one is ready.
  Future<void>? abortTrigger,
}) async {
  final stop = Completer<Never>();
  stop.future.ignore();
  final stopped = abortTrigger?.catchError((_) {}).then((_) {
    stop.completeError(const PdfAborted());
  });

  final id = _ids++;
  Future<void>? arriving;

  Future<PdfFile> open() async {
    await sweep();
    final address = Uri.tryParse(file);
    final scheme = address?.scheme;
    final remote = scheme == 'http' || scheme == 'https';
    final temporary = remote || scheme == 'content'
        ? await temporaryFile()
        : null;
    if (stop.isCompleted) throw const PdfAborted();
    await channel.invokeMethod<void>('start', {
      'id': id,
      'temporary': temporary?.path,
    });
    if (remote) {
      await (arriving = download(
        address!,
        temporary!,
        timeout: timeout,
        stop: stopped ?? Completer<void>().future,
        onProgress: (loaded, total) {
          if (!stop.isCompleted) onProgress?.call(loaded, total);
        },
      ));
    }
    if (stop.isCompleted) throw const PdfAborted();
    final path = remote
        ? temporary!.path
        : scheme == 'file'
        ? address!.toFilePath()
        : file;
    final opened = await channel.invokeMapMethod<String, Object?>('open', {
      'id': id,
      'file': path,
      // It may not be possible to read it by parts where it is.
      'copy': scheme == 'content',
      'password': password,
    });
    return PdfFile(
      id: id,
      pageCount: opened!['pageCount']! as int,
      pageAspectRatio: (opened['width']! as int) / (opened['height']! as int),
      links: links,
      onLinkTap: onLinkTap,
    );
  }

  Future<void> clean() async {
    // Then nothing writes in the file that is going to be deleted.
    await arriving?.catchError((_) {});
    await closeFile(id);
  }

  try {
    return await Future.any([stop.future, open()]);
  } catch (error) {
    // The connection that was cut can speak first.
    if (stop.isCompleted) {
      unawaited(clean()); // nobody has to wait for it
      throw const PdfAborted();
    }
    await clean();
    if (error is PdfError) rethrow;
    final code = error is PlatformException ? error.code : null;
    throw PdfError(
      PdfErrorReason.values.firstWhere(
        (reason) => reason.code == code,
        orElse: () => PdfErrorReason.unknown,
      ),
      cause: error,
    );
  }
}
