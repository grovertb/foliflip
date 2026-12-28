/// Why a file could not be opened.
enum PdfErrorReason {
  /// It has a password, and none was given.
  passwordNeeded('password-needed'),

  /// It is not that password.
  passwordWrong('password-wrong'),

  /// It is not a PDF, it is cut or damaged, it has no pages, or it is
  /// locked with something that is not a password.
  invalidFile('invalid-file'),

  /// The server did not give the file. The status says why.
  server('server'),

  /// It could not be made, it was lost, or nothing arrived for a while.
  connection('connection'),

  /// This version of the system cannot open it: before Android 15, a file with
  /// a password.
  oldSystem('old-system'),

  /// Anything else, such as a file that does not exist. See the cause.
  unknown('unknown');

  const PdfErrorReason(this.code);

  /// The same name as on the web.
  final String code;
}

/// Why `openPdf` could not open a file, or a page of it could not be drawn.
class PdfError implements Exception {
  /// Creates the error.
  const PdfError(this.reason, {this.status, this.cause});

  /// For your own message.
  final PdfErrorReason reason;

  /// The HTTP status, when the reason is [PdfErrorReason.server].
  final int? status;

  /// What the system said, to investigate. It changes with its versions.
  final Object? cause;

  @override
  String toString() =>
      'PdfError: foliflip: could not read the PDF, ${reason.code}: '
      '${status ?? cause}';
}

/// `openPdf` was stopped with its `abortTrigger`.
class PdfAborted implements Exception {
  /// Creates the exception.
  const PdfAborted();

  @override
  String toString() => 'PdfAborted: foliflip: nobody waits for the PDF';
}
