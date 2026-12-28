import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_pdf/foliflip_pdf.dart';
import 'package:foliflip_pdf_example/main.dart';
import 'package:integration_test/integration_test.dart';

import 'make.dart';

final _folder = Directory('${Directory.systemTemp.path}/foliflip_pdf_test');
int _files = 0;

Future<String> save(Uint8List bytes) async {
  await _folder.create();
  final file = File('${_folder.path}/${_files++}.pdf');
  await file.writeAsBytes(bytes);
  return file.path;
}

/// What the package left in the folder for its own files.
List<FileSystemEntity> left() {
  final folder = Directory('${Directory.systemTemp.path}/foliflip_pdf');
  return folder.existsSync() ? folder.listSync() : const [];
}

Matcher fails(PdfErrorReason reason) =>
    throwsA(isA<PdfError>().having((e) => e.reason, 'reason', reason));

/// The drawing takes what the device needs: there is no time to wait for.
Future<void> until(WidgetTester t, bool Function() done) async {
  final end = DateTime.now().add(const Duration(minutes: 1));
  while (!done()) {
    if (DateTime.now().isAfter(end)) fail('it did not come in a minute');
    await t.pump(const Duration(milliseconds: 50));
  }
}

/// Pages with a picture.
int drawn(WidgetTester t) =>
    t.widgetList(find.byType(RawImage, skipOffstage: false)).length;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final viewer = FlipBookController();
  final errors = <FlipBookError>[];
  // What an app that was killed left. No process has such a high number.
  setUpAll(
    () => File(
      '${Directory.systemTemp.path}/foliflip_pdf/999999999-1-0.pdf',
    ).create(recursive: true),
  );
  setUp(errors.clear);
  tearDownAll(() => _folder.delete(recursive: true));

  Future<void> show(WidgetTester t, PdfFile pdf, {Key? key}) => t.pumpWidget(
    MaterialApp(
      home: FlipBook(
        key: key ?? ObjectKey(pdf),
        controller: viewer,
        pageCount: pdf.pageCount,
        pageAspectRatio: pdf.pageAspectRatio,
        renderPage: pdf.renderPage,
        renderZoom: pdf.renderZoom,
        onError: errors.add,
      ),
    ),
  );

  /// Android gives passwords, links and words from version 15.
  Future<bool> modern() async {
    try {
      await openPdf(await save(lockedPdf()));
      return true;
    } on PdfError catch (error) {
      return error.reason != PdfErrorReason.oldSystem;
    }
  }

  testWidgets('the app opens its file', (t) async {
    await t.pumpWidget(const ExampleApp());
    await t.tap(find.text('sample'));
    await until(t, () => drawn(t) == 2);
    expect(find.text('Page 1 of 6'), findsOneWidget);
    expect(left(), isEmpty);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('the links and the words of a file', (t) async {
    if (!await modern()) return;
    final semantics = t.ensureSemantics();
    final taps = <(String, int)>[];
    final pdf = await openPdf(
      await save(samplePdf()),
      onLinkTap: (tap) => taps.add((tap.href, tap.pageIndex)),
    );
    await show(t, pdf);
    final address = find.bySemanticsLabel('shop.example');
    await until(t, () => address.evaluate().isNotEmpty);
    expect(find.bySemanticsLabel(RegExp('^The shop\nRice\n')), findsOneWidget);
    expect(find.bySemanticsLabel('ftp://shop.example/file'), findsNothing);
    await t.tap(address);
    await t.tap(find.bySemanticsLabel('Write to us'));
    expect(taps, [
      ('https://shop.example/rice?a=1', 0),
      ('mailto:hello@shop.example', 0),
    ]);
    await t.tap(find.bySemanticsLabel('Coffee'));
    await until(t, () => viewer.visiblePages.contains(3));
    await t.pumpWidget(const SizedBox());
    await pdf.close();
    semantics.dispose();
  });

  testWidgets('files that do not open', (t) async {
    final sample = samplePdf();
    Future<void> check(Uint8List bytes, PdfErrorReason reason) async =>
        expectLater(openPdf(await save(bytes)), fails(reason));
    await check(Uint8List(0), PdfErrorReason.invalidFile);
    await check(Uint8List(5000), PdfErrorReason.invalidFile);
    await check(pagesPdf([]), PdfErrorReason.invalidFile);
    await check(sample.sublist(0, 200), PdfErrorReason.invalidFile);
    await expectLater(
      openPdf('${_folder.path}/none.pdf'),
      fails(PdfErrorReason.unknown),
    );
    await expectLater(
      openPdf('content://nobody.example/1'),
      fails(PdfErrorReason.unknown),
    );
    expect(left(), isEmpty);
  });

  testWidgets('a file of another app', (t) async {
    if (!Platform.isAndroid) return;
    final path = await save(samplePdf());
    final pdf = await openPdf(
      'content://com.example.foliflip_pdf_example.pipe$path',
    );
    expect(pdf.pageCount, 6);
    expect(left(), hasLength(1));
    await pdf.close();
    expect(left(), isEmpty);
  });

  testWidgets('a file with a password', (t) async {
    final locked = await save(lockedPdf());
    if (!await modern()) return;
    await expectLater(openPdf(locked), fails(PdfErrorReason.passwordNeeded));
    await expectLater(
      openPdf(locked, password: 'beans'),
      fails(PdfErrorReason.passwordWrong),
    );
    final pdf = await openPdf(locked, password: 'rice');
    await show(t, pdf);
    await until(t, () => drawn(t) == 1);
    await t.pumpWidget(const SizedBox());
    await pdf.close();
  });

  testWidgets('pages of any size, turned and damaged', (t) async {
    final pdf = await openPdf(
      Uri.file(
        await save(
          pagesPdf([
            page(),
            page(width: 14400, height: 14400),
            page(width: 840, height: 600),
            page(width: 840, height: 600, more: '/Rotate 90'),
            page(width: 200, height: 9000),
            page(width: 9000, height: 100),
            page(width: 1, height: 1),
            page(content: 'BT /None 24 Tf (( '),
            page(width: 0, height: 0),
          ]),
        ),
      ).toString(),
    );
    expect(pdf.pageCount, 9);
    expect(pdf.pageAspectRatio, closeTo(600 / 840, 0.001));
    await show(t, pdf);
    for (var i = 0; i < 9; i++) {
      viewer.goTo(i, animate: false);
      final near = i == 0 || i == 8 ? 2 : 3;
      await until(t, () => drawn(t) == near);
      await t.tap(find.bySemanticsLabel('Zoom in'));
      await t.pumpAndSettle();
      await t.tap(find.bySemanticsLabel('Zoom out'));
      await t.pumpAndSettle();
    }
    expect(errors, isEmpty);
    await t.pumpWidget(const SizedBox());
    await pdf.close();
  });

  testWidgets('many pages, fast, and closed in the middle', (t) async {
    final many = await save(
      pagesPdf([
        for (var i = 0; i < 300; i++)
          page(
            content: [
              for (var line = 0; line < 100; line++)
                words(20, 820 - line * 8, 'Page $i, line $line', 7),
            ].join(),
          ),
      ]),
    );
    for (var round = 0; round < 3; round++) {
      final pdf = await openPdf(many);
      await show(t, pdf);
      for (var i = 0; i < 40; i++) {
        viewer.goTo(i * 97 % 300, animate: i.isEven);
        await t.pump(const Duration(milliseconds: 30));
      }
      viewer.goTo(150, animate: false);
      if (round == 0) await until(t, () => drawn(t) == 3);
      // The pages are still there, and one is being drawn.
      final closing = pdf.close();
      viewer.goTo(20);
      await t.pump();
      await closing;
    }
    expect(errors, isEmpty);
    await t.pumpWidget(const SizedBox());
  });

  group('from a server', () {
    late HttpServer server;
    late String address;
    final stalled = <HttpResponse>[];

    setUp(() async {
      final bytes = samplePdf();
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      address = 'http://localhost:${server.port}';
      server.listen((request) async {
        final response = request.response;
        switch (request.uri.path) {
          case '/good.pdf':
            response.contentLength = bytes.length;
            response.add(bytes);
          case '/half.pdf':
            response
              ..contentLength = bytes.length
              ..bufferOutput = false
              ..add(bytes.sublist(0, 1000));
            await response.flush();
            stalled.add(response);
            return;
          default:
            response.statusCode = HttpStatus.notFound;
        }
        await response.close();
      });
    });
    tearDown(() => server.close(force: true));

    testWidgets('it opens, and leaves nothing', (t) async {
      final progress = <(int, int)>[];
      final pdf = await openPdf(
        '$address/good.pdf',
        onProgress: (loaded, total) => progress.add((loaded, total)),
      );
      expect(progress.last.$1, progress.last.$2);
      expect(left(), hasLength(1));
      await show(t, pdf);
      await until(t, () => drawn(t) == 2);
      await t.pumpWidget(const SizedBox());
      await pdf.close();
      expect(left(), isEmpty);
    });

    testWidgets('it does not open', (t) async {
      await expectLater(
        openPdf('$address/none.pdf'),
        throwsA(isA<PdfError>().having((e) => e.status, 'status', 404)),
      );
      await expectLater(
        openPdf(
          '$address/half.pdf',
          timeout: const Duration(milliseconds: 300),
        ),
        fails(PdfErrorReason.connection),
      );
      expect(left(), isEmpty);
      final stop = Completer<void>();
      await expectLater(
        openPdf(
          '$address/half.pdf',
          abortTrigger: stop.future,
          onProgress: (_, _) => stop.isCompleted ? null : stop.complete(),
        ),
        throwsA(isA<PdfAborted>()),
      );
      await until(t, () => left().isEmpty);
    });
  });
}
