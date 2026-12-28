import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_pdf/foliflip_pdf.dart';

void main() => runApp(const ExampleApp());

class ExampleApp extends StatelessWidget {
  const ExampleApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'foliflip_pdf',
    theme: ThemeData(
      colorSchemeSeed: const Color(0xFF007755),
      scaffoldBackgroundColor: const Color(0xFFE9E4DA),
    ),
    home: const Reader(),
  );
}

/// Copies a file of the app to where it can be opened.
Future<String> copyAsset(String name) async {
  final bytes = await rootBundle.load('assets/$name');
  final file = File('${Directory.systemTemp.path}/$name');
  await file.writeAsBytes(Uint8List.sublistView(bytes));
  return file.path;
}

class Reader extends StatefulWidget {
  const Reader({super.key});

  @override
  State<Reader> createState() => _ReaderState();
}

class _ReaderState extends State<Reader> {
  final viewer = FlipBookController();
  final address = TextEditingController(text: 'http://localhost:8123/file.pdf');
  PdfFile? pdf;
  String message = 'Choose a file';

  /// Ends when another file is chosen before this one is ready.
  Completer<void>? opening;

  @override
  void dispose() {
    opening?.complete();
    pdf?.close();
    viewer.dispose();
    address.dispose();
    super.dispose();
  }

  Future<void> open(FutureOr<String> file, {String? password}) async {
    opening?.complete();
    final mine = opening = Completer<void>();
    final old = pdf;
    setState(() {
      pdf = null;
      message = 'Opening…';
    });
    unawaited(old?.close());
    try {
      final opened = await openPdf(
        await file,
        password: password,
        abortTrigger: mine.future,
        onProgress: (loaded, total) => setState(
          () => message = '${loaded ~/ 1024} of ${total ~/ 1024} kB',
        ),
        onLinkTap: (tap) => ScaffoldMessenger.of(context)
          ..clearSnackBars()
          ..showSnackBar(SnackBar(content: Text(tap.href))),
      );
      if (mine != opening || !mounted) return await opened.close();
      opening = null;
      setState(() => pdf = opened);
    } on PdfAborted {
      return;
    } on PdfError catch (error) {
      if (mine != opening || !mounted) return;
      opening = null;
      setState(() => message = '$error');
      if (error.reason == PdfErrorReason.passwordNeeded ||
          error.reason == PdfErrorReason.passwordWrong) {
        final typed = await askPassword(error.reason);
        if (typed != null) await open(file, password: typed);
      }
    }
  }

  Future<String?> askPassword(PdfErrorReason reason) {
    final field = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(
          reason == PdfErrorReason.passwordWrong
              ? 'Try another password'
              : 'Password',
        ),
        content: TextField(
          controller: field,
          autofocus: true,
          onSubmitted: (typed) => Navigator.pop(context, typed),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    resizeToAvoidBottomInset: false,
    body: SafeArea(
      child: Column(
        children: [
          Wrap(
            spacing: 4,
            children: [
              for (final name in ['sample', 'locked'])
                TextButton(
                  onPressed: () => open(copyAsset('$name.pdf')),
                  child: Text(name),
                ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: TextField(
              controller: address,
              onSubmitted: open,
              decoration: const InputDecoration(
                isDense: true,
                labelText: 'Path or address',
              ),
            ),
          ),
          Expanded(
            child: switch (pdf) {
              null => Center(child: Text(message, textAlign: TextAlign.center)),
              final pdf => FlipBook(
                // Another file begins at its first page.
                key: ObjectKey(pdf),
                controller: viewer,
                pageCount: pdf.pageCount,
                pageAspectRatio: pdf.pageAspectRatio,
                renderPage: pdf.renderPage,
                renderZoom: pdf.renderZoom,
                onError: (e) => debugPrint('Page ${e.pageIndex}: ${e.error}'),
              ),
            },
          ),
        ],
      ),
    ),
  );
}
