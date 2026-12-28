import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip_pdf/foliflip_pdf.dart';
import 'package:foliflip_pdf/src/download.dart';
import 'package:foliflip_pdf/src/file.dart';
import 'package:foliflip_pdf/src/links.dart';

import 'support.dart';

final _folder = Directory('${Directory.systemTemp.path}/foliflip_pdf');

/// The files of this process that are in the disk.
List<File> left() => _folder.existsSync()
    ? _folder
          .listSync()
          .whereType<File>()
          .where((f) => f.uri.pathSegments.last.startsWith('$pid-'))
          .toList()
    : const [];

/// Something that ends soon, whatever the machine takes.
Future<void> eventually(bool Function() done) async {
  final watch = Stopwatch()..start();
  while (!done()) {
    if (watch.elapsed.inMinutes > 0) fail('it did not happen in a minute');
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
}

Matcher fails(PdfErrorReason reason, {int? status}) => throwsA(
  isA<PdfError>()
      .having((e) => e.reason, 'reason', reason)
      .having((e) => e.status, 'status', status),
);

class _BadDirectory extends Fake implements Directory {
  @override
  String get path => '';

  @override
  Future<bool> exists() => throw const FileSystemException('gone');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // The binding answers 400 to everything.
  HttpOverrides.global = null;
  late FakeSystem system;
  setUp(() => system = FakeSystem());

  test('opens a path and the addresses of the device', () async {
    final pdf = await openPdf('/books/a b.pdf', password: 'rice');
    expect(pdf.pageCount, 10);
    expect(pdf.pageAspectRatio, 600 / 840);
    expect(system.opened.single['file'], '/books/a b.pdf');
    expect(system.opened.single['copy'], isFalse);
    expect(system.temporary.values, [null]);
    expect(system.opened.single['password'], 'rice');
    await openPdf(Uri.file('/books/a b.pdf').toString());
    expect(
      Uri.file(system.opened.last['file']! as String).path,
      contains('/books/'),
    );
    await openPdf('content://files/1');
    expect(system.opened.last['file'], 'content://files/1');
    expect(system.opened.last['copy'], isTrue);
    expect(system.temporary.values.last, contains('foliflip_pdf'));
  });

  test('says why a file does not open, and frees it', () async {
    for (final reason in PdfErrorReason.values) {
      if (reason == PdfErrorReason.server) continue;
      system.problem = reason.code;
      await expectLater(openPdf('/a.pdf'), fails(reason));
    }
    system.problem = 'something new';
    await expectLater(openPdf('/a.pdf'), fails(PdfErrorReason.unknown));
    expect(system.closed, hasLength(system.opened.length));
  });

  group('from a server', () {
    late HttpServer server;
    late String address;
    final bytes = List.generate(100000, (i) => i % 251);

    setUp(() async {
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      address = 'http://localhost:${server.port}';
      server.listen((request) async {
        final response = request.response..bufferOutput = false;
        switch (request.uri.path) {
          case '/good':
            response.contentLength = bytes.length;
            response.add(bytes);
          case '/unknown-size':
            response.add(bytes);
          case '/packed':
            response.headers.set('content-encoding', 'gzip');
            response.add(gzip.encode(bytes));
          case '/badly-packed':
            response.headers.set('content-encoding', 'gzip');
            response.add(bytes);
          case '/elsewhere':
            response.statusCode = HttpStatus.found;
            response.headers.set('location', 'file:///etc/passwd');
          case '/half' || '/cut':
            response.contentLength = bytes.length;
            response.add(bytes.sublist(0, 1000));
            if (request.uri.path == '/half') return;
            // With less than what it said, it cuts the connection.
            await response.close().catchError((_) => null);
            return;
          default:
            response.statusCode = int.parse(request.uri.pathSegments.last);
        }
        await response.close();
      });
    });
    tearDown(() => server.close(force: true));

    test('downloads it whole, and deletes it when it is closed', () async {
      final progress = <(int, int)>[];
      final pdf = await openPdf(
        '$address/good',
        onProgress: (loaded, total) => progress.add((loaded, total)),
      );
      expect(progress.last, (bytes.length, bytes.length));
      final copy = File(system.opened.single['file']! as String);
      expect(await copy.readAsBytes(), bytes);
      await pdf.close();
      expect(copy.existsSync(), isFalse);
    });

    test('the total is 0 when it is not known', () async {
      for (final path in ['unknown-size', 'packed']) {
        final progress = <(int, int)>[];
        final pdf = await openPdf(
          '$address/$path',
          onProgress: (loaded, total) => progress.add((loaded, total)),
        );
        expect(progress.last, (bytes.length, 0));
        await pdf.close();
      }
    });

    test('says what went wrong, and leaves nothing', () async {
      await expectLater(
        openPdf('$address/404'),
        fails(PdfErrorReason.server, status: 404),
      );
      for (final path in ['cut', 'badly-packed', 'elsewhere']) {
        await expectLater(
          openPdf('$address/$path'),
          fails(PdfErrorReason.connection),
        );
      }
      await expectLater(
        openPdf('$address/half', timeout: const Duration(milliseconds: 1)),
        fails(PdfErrorReason.connection),
      );
      system.problem = 'invalid-file';
      await expectLater(
        openPdf('$address/good'),
        fails(PdfErrorReason.invalidFile),
      );
      final closed = server.port;
      await server.close(force: true);
      await expectLater(
        openPdf('http://localhost:$closed/good'),
        fails(PdfErrorReason.connection),
      );
      expect(left(), isEmpty);
    });

    test('stops when nobody waits for it', () async {
      final stop = Completer<void>();
      await expectLater(
        openPdf(
          '$address/half',
          timeout: Duration.zero,
          abortTrigger: stop.future,
          onProgress: (_, _) => stop.complete(),
        ),
        throwsA(isA<PdfAborted>()),
      );
      await eventually(() => left().isEmpty);
      await expectLater(
        openPdf('$address/good', abortTrigger: Future.value()),
        throwsA(isA<PdfAborted>()),
      );
      await eventually(() => left().isEmpty);
      expect(system.opened, isEmpty);
    });
  });

  test('fails with a PdfError where the system has no part', () async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
    await expectLater(openPdf('/a.pdf'), fails(PdfErrorReason.unknown));
    await expectLater(
      openPdf('http://localhost/a.pdf'),
      fails(PdfErrorReason.unknown),
    );
    expect(left(), isEmpty);
  });

  test('a folder that cannot be cleaned does not matter', () async {
    await IOOverrides.runZoned(
      sweepNow,
      createDirectory: (_) => _BadDirectory(),
    );
  });

  test('deletes what another process left, and not its own', () async {
    final mine = await temporaryFile();
    await mine.create();
    // No system gives such a high number.
    final old = File('${_folder.path}/999999999-1-0.pdf');
    await old.create();
    await sweepNow();
    expect(old.existsSync(), isFalse);
    expect(mine.existsSync(), isTrue);
    await mine.delete();
  });

  test('only keeps the links that can be used', () {
    Map<Object?, Object?> link(Object to, [List<double>? bounds]) => {
      'to': to,
      'bounds': bounds ?? [0.1, 0.1, 0.2, 0.2],
    };
    final links = usefulLinks([
      link('HTTPS://a.test/'),
      link('mailto:a@a.test'),
      link('tel:+51'),
      link(0),
      link(9),
      link('javascript:alert(1)'),
      link('file:///etc/passwd'),
      link('a.html'),
      link(10),
      link(-1),
      link('https://out.test/', [1.1, 0, 1.2, 1]),
      link('https://flat.test/', [0.1, 0.1, 0.2, 0.1]),
      link('https://edge.test/', [-0.5, 0.5, 0.5, 1.5, 0, 0, 0.1, 0.1]),
    ], 10);
    expect(links.map((l) => l.href ?? l.page), [
      'HTTPS://a.test/',
      'mailto:a@a.test',
      'tel:+51',
      0,
      9,
      'https://edge.test/',
    ]);
    expect(links[4].label, '#10');
    expect(links.last.lines, hasLength(2));
    expect(links.last.lines.first.right, 0.5);
    expect(links.last.lines.first.bottom, 1);
  });
}
