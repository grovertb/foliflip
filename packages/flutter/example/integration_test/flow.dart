import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_example/main.dart' as app;

/// Reads the catalogue as a person does. It runs on a device from app_test.dart
/// and without one from ../test/flow_test.dart.
Future<void> readCatalogue(WidgetTester t) async {
  await app.main();
  await t.pumpAndSettle();
  expect(find.text('Page 1 of 12'), findsOneWidget);

  final width = t.getSize(find.byType(FlipBook)).width;
  await t.fling(find.byType(FlipBook), Offset(-width / 2, 0), 1000);
  await t.pumpAndSettle();
  expect(find.text('Page 2 of 12'), findsOneWidget);

  await _press(t, 'Next page');
  expect(find.text('Page 3 of 12'), findsOneWidget);
  await _press(t, 'Previous page');
  expect(find.text('Page 2 of 12'), findsOneWidget);

  // In the middle of the page, so it is in sight with zoom.
  final spot = find.bySemanticsLabel('Ir a Panadería');
  final normal = t.getRect(spot).width;
  await _press(t, 'Zoom in');
  expect(t.getRect(spot).width, closeTo(normal * 2.5, 1));
  await _press(t, 'Zoom out');
  expect(t.getRect(spot).width, closeTo(normal, 1));

  await _press(t, 'Ir a Panadería');
  expect(find.text('Page 8 of 12'), findsOneWidget);
}

Future<void> _press(WidgetTester t, String label) async {
  await t.tap(find.bySemanticsLabel(label));
  await t.pumpAndSettle();
}
