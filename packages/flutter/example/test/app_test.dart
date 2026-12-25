import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip_example/main.dart';

void main() {
  testWidgets('opens the catalogue and changes the mode', (t) async {
    final book = jsonDecode(File('assets/book.json').readAsStringSync());
    await t.pumpWidget(ExampleApp(book: book as Map<String, dynamic>));
    expect(find.text('Page 1 of 12'), findsOneWidget);
    await t.tap(find.bySemanticsLabel('Next page'));
    await t.pumpAndSettle();
    await t.tap(find.text('Double'));
    await t.pumpAndSettle();
    expect(find.text('Pages 2 and 3 of 12'), findsOneWidget);
    await t.tap(find.bySemanticsLabel('Ir a Despensa'));
    await t.pumpAndSettle();
    expect(find.text('Pages 4 and 5 of 12'), findsOneWidget);
    await t.tap(find.bySemanticsLabel(RegExp('^Agregar Arroz')));
    await t.pump();
    expect(find.textContaining('Agregar Arroz'), findsOneWidget);
  });
}
