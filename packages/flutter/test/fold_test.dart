import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/src/fold.dart';

// NaN and infinity travel as text in the file.
double n(Object? v) => v is String
    ? const {
        'NaN': double.nan,
        'Infinity': double.infinity,
        '-Infinity': double.negativeInfinity,
      }[v]!
    : (v! as num).toDouble();

void main() {
  final file =
      jsonDecode(File('../../vectors/fold.json').readAsStringSync())
          as Map<String, dynamic>;

  test('every fold case is identical', () {
    expect(file['format'], 1);
    final cases = (file['cases'] as List).cast<Map<String, dynamic>>();
    expect(cases, isNotEmpty);
    for (final c in cases) {
      final i = c['in'] as List, o = c['out'] as Map;
      final f = fold(n(i[0]), n(i[1]), n(i[2]), n(i[3]), n(i[4]), i[5] as int);
      final got = <String, Object>{
        'flat': f.flat,
        'px': f.px,
        'py': f.py,
        't': f.t,
        'mx': f.mx,
        'my': f.my,
        'nx': f.nx,
        'ny': f.ny,
        'depth': f.depth,
        'frontClip': f.frontClip,
        'backClip': f.backClip,
        'back': f.back,
      };
      expect(got.keys.toSet(), o.keys.toSet());
      // Numbers compare by value: 400 equals 400.0 and 0 equals -0.
      for (final k in got.keys) {
        expect(got[k], equals(o[k]), reason: '$k in $i');
      }
    }
  });

  test('every spring is within 1e-9', () {
    final springs = (file['springs'] as List).cast<Map<String, dynamic>>();
    expect(springs, isNotEmpty);
    for (final c in springs) {
      final i = [for (final v in c['in'] as List) n(v)];
      final out = [for (final v in c['out'] as List) n(v)];
      final (x, v) = spring(i[0], i[1], i[2], i[3], i[4], i[5]);
      for (final (got, want) in [(x, out[0]), (v, out[1])]) {
        expect(
          (got - want).abs(),
          lessThanOrEqualTo(1e-9 * math.max(1, want.abs())),
        );
      }
    }
  });
}
