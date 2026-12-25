import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip/src/book.dart' show resolveUrl, safeHref;

void main() {
  final file =
      jsonDecode(File('../../vectors/book.json').readAsStringSync())
          as Map<String, dynamic>;
  Map<String, dynamic> example() =>
      jsonDecode(jsonEncode(file['example'])) as Map<String, dynamic>;

  test('accepts the example of the schema, and fields it does not know', () {
    final book = parseBook({
      ...example(),
      'tomorrow': {'a': 1},
    });
    expect(book.pages, hasLength(3));
    expect(book.pages[1].images, isEmpty);
    expect(book.pages[0].images.last.zoom, isTrue);
    expect(book.pages[2].hotspots.first.data, {'productId': '1016'});
  });

  for (final c in (file['invalid'] as List).cast<Map<String, dynamic>>()) {
    test('says where it fails: ${c['path']} = ${c['to']}', () {
      final book = example();
      final set = c['set'] as List;
      dynamic place = book;
      for (final k in set.take(set.length - 1)) {
        place = place[k];
      }
      place[set.last] = c['to'];
      expect(
        () => parseBook(book),
        throwsA(isA<BookError>().having((e) => e.path, 'path', c['path'])),
      );
    });
  }

  test('rejects what is not an object, and a newer format', () {
    for (final v in [null, 'x', 3, <Object>[]]) {
      expect(() => parseBook(v), throwsA(isA<BookError>()));
    }
    expect(
      () => parseBook({...example(), 'format': 2}),
      throwsA(
        isA<BookError>().having((e) => '$e', 'text', contains('newer version')),
      ),
    );
  });

  test('completes addresses and only lets through allowed links', () {
    for (final list in [file['urls'], file['looseUrls']]) {
      for (final c in (list as List).cast<List<dynamic>>()) {
        expect(resolveUrl(c[0] as String, c[1] as String), c[2], reason: '$c');
      }
    }
    final links = file['links'] as Map<String, dynamic>;
    for (final link in (links['allowed'] as List).cast<String>()) {
      expect(safeHref(link), link);
    }
    for (final link in (links['rejected'] as List).cast<String>()) {
      expect(safeHref(link), isNull, reason: jsonEncode(link));
    }
  });
}
