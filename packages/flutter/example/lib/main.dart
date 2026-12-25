import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:foliflip/foliflip.dart';

const _json = 'assets/book.json';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final book = jsonDecode(await rootBundle.loadString(_json));
  runApp(ExampleApp(book: book as Map<String, dynamic>));
}

class ExampleApp extends StatelessWidget {
  const ExampleApp({super.key, required this.book});
  final Map<String, dynamic> book;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'foliflip',
    theme: ThemeData(
      colorSchemeSeed: const Color(0xFF007755),
      scaffoldBackgroundColor: const Color(0xFFE9E4DA),
    ),
    home: Catalogue(book: book),
  );
}

enum Mode {
  single('Single'),
  double('Double'),
  rtl('Right to left');

  const Mode(this.label);
  final String label;
}

class Catalogue extends StatefulWidget {
  const Catalogue({super.key, required this.book});
  final Map<String, dynamic> book;

  @override
  State<Catalogue> createState() => _CatalogueState();
}

class _CatalogueState extends State<Catalogue> {
  final viewer = FlipBookController();
  var mode = Mode.single;

  @override
  void dispose() {
    viewer.dispose();
    super.dispose();
  }

  void _tapped(HotspotTap tap) {
    // A link to another page has no data: the viewer already goes there.
    if (tap.hotspot.data == null) return;
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(tap.hotspot.label)));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(8),
            child: SegmentedButton<Mode>(
              segments: [
                for (final m in Mode.values)
                  ButtonSegment(value: m, label: Text(m.label)),
              ],
              selected: {mode},
              showSelectedIcon: false,
              onSelectionChanged: (s) => setState(() => mode = s.first),
            ),
          ),
          Expanded(
            child: FlipBook(
              controller: viewer,
              book: widget.book,
              baseUrl: _json,
              imageProvider: AssetImage.new,
              spread: mode == Mode.double
                  ? FlipBookSpread.double
                  : FlipBookSpread.single,
              direction: mode == Mode.rtl
                  ? TextDirection.rtl
                  : TextDirection.ltr,
              onHotspotTap: _tapped,
            ),
          ),
          TextButton(
            onPressed: () => viewer.goTo(0),
            child: const Text('Back to the cover'),
          ),
        ],
      ),
    ),
  );
}
