import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/semantics.dart';
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

import 'file.dart';
import 'links.dart';

const _zoomWidth = 2160;

/// The pixels of a sheet. Above 2.4 for each point the eye gains nothing and
/// the memory doubles.
Size _pixels(BuildContext context, BoxConstraints box) =>
    box.biggest * math.min(MediaQuery.devicePixelRatioOf(context), 2.4);

/// A page of a file, with its words and its links.
class PdfPage extends StatefulWidget {
  const PdfPage({super.key, required this.file, required this.index});

  final PdfFile file;
  final int index;

  @override
  State<PdfPage> createState() => _PdfPageState();
}

class _PdfPageState extends State<PdfPage> {
  ui.Image? _picture;
  Object? _error;
  Job? _drawing, _reading;

  /// What the sheet needs, and the width of what was asked for.
  Size _need = Size.zero;
  double _asked = 0;
  String _words = '';
  List<PdfLink> _links = const [];

  PdfFile get _file => widget.file;

  @override
  void dispose() {
    _file
      ..leave(_drawing)
      ..leave(_reading);
    _picture?.dispose();
    super.dispose();
  }

  /// A phone on its side needs a larger picture. The old one stays meanwhile.
  void _fit(Size need) {
    _need = need;
    if (_drawing == null && _error == null && need.width > _asked * 1.1) _ask();
  }

  void _ask({bool first = false}) =>
      _file.ask(_drawing = Job(_draw), first: first);

  void _wanted() {
    if (_error != null) {
      setState(() => _error = null);
      _ask(first: true);
    } else if (_drawing case final job?) {
      _file.hurry(job);
    }
  }

  Future<void> _draw() async {
    _asked = _need.width;
    ui.Image? picture;
    Object? error;
    try {
      picture = await _file.draw(widget.index, _need);
      if (picture == null) return;
    } catch (e) {
      error = e;
    }
    if (!mounted) return picture?.dispose();
    setState(() {
      _drawing = null;
      if (picture != null) {
        _picture?.dispose();
        _picture = picture;
      } else if (_picture == null) {
        _error = error;
      } else {
        // The one that it has is good enough.
        _asked = double.infinity;
      }
    });
    // After the pictures, that do not wait for them.
    if (_picture != null && _reading == null)
      _file.ask(_reading = Job(_read, later: true));
  }

  Future<void> _read() async {
    final (words, links) = await _file.read(widget.index);
    if (!mounted) return;
    setState(() {
      _words = words;
      _links = links;
    });
  }

  FlipBookController? get _controller =>
      context.findAncestorWidgetOfExactType<FlipBook>()?.controller;

  void _tap(PdfLink link) {
    if (link.href case final href?) {
      _file.onLinkTap!(PdfLinkTap(href: href, pageIndex: widget.index));
    } else {
      _controller?.goTo(link.page!);
    }
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      _fit(_pixels(context, box));
      return ValueListenableBuilder(
        valueListenable: _file.sharp,
        builder: (context, sharp, _) {
          final picture = sharp?.$1 == widget.index ? sharp!.$2 : _picture;
          if (picture == null) {
            return PageWaiting(
              pageIndex: widget.index,
              error: _error,
              onWanted: _wanted,
            );
          }
          return Center(
            child: AspectRatio(
              aspectRatio: picture.width / picture.height,
              child: LayoutBuilder(
                builder: (context, page) => _page(picture, page.biggest),
              ),
            ),
          );
        },
      );
    },
  );

  Widget _page(ui.Image picture, Size size) {
    final turns = _controller != null;
    double area(PdfLink link) => link.whole.width * link.whole.height;
    // The small ones above. Android only gives the whole of some links in two
    // lines, that can cover the one before it.
    final links =
        _links
            .where((l) => l.href == null ? turns : _file.onLinkTap != null)
            .toList()
          ..sort((a, b) => area(b).compareTo(area(a)));
    return Stack(
      fit: StackFit.expand,
      children: [
        RawImage(image: picture, fit: BoxFit.fill),
        if (_words.isNotEmpty)
          IgnorePointer(
            child: Semantics(
              container: true,
              sortKey: const OrdinalSortKey(1),
              label: _words,
              child: const SizedBox.expand(),
            ),
          ),
        for (final link in links)
          Positioned.fromRect(
            rect: _scaled(link.whole, size),
            child: _Link(link: link, size: size, onTap: () => _tap(link)),
          ),
      ],
    );
  }
}

Rect _scaled(Rect part, Size size) => Rect.fromLTRB(
  part.left * size.width,
  part.top * size.height,
  part.right * size.width,
  part.bottom * size.height,
);

/// The keyboard and a screen reader find the whole of a link, and the finger
/// and the mouse only its lines.
class _Link extends StatefulWidget {
  const _Link({required this.link, required this.size, required this.onTap});

  final PdfLink link;

  /// The one of the page.
  final Size size;
  final VoidCallback onTap;

  @override
  State<_Link> createState() => _LinkState();
}

class _LinkState extends State<_Link> {
  bool _focused = false;

  late final _actions = <Type, Action<Intent>>{
    ActivateIntent: CallbackAction<ActivateIntent>(
      onInvoke: (_) => widget.onTap(),
    ),
    ButtonActivateIntent: CallbackAction<ButtonActivateIntent>(
      onInvoke: (_) => widget.onTap(),
    ),
  };

  @override
  Widget build(BuildContext context) {
    final _Link(:link, :size, :onTap) = widget;
    return Semantics(
      container: true,
      sortKey: const OrdinalSortKey(2),
      link: link.href != null,
      button: link.href == null,
      label: link.label,
      onTap: onTap,
      child: FocusableActionDetector(
        actions: _actions,
        onShowFocusHighlight: (on) => setState(() => _focused = on),
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (_focused) const _Ring(),
            for (final line in link.lines)
              Positioned.fromRect(
                rect: _scaled(line.shift(-link.whole.topLeft), size),
                child: MouseRegion(
                  cursor: SystemMouseCursors.click,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    excludeFromSemantics: true,
                    onTap: onTap,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Two colours, so it is seen on any page.
class _Ring extends StatelessWidget {
  const _Ring();

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: Border.all(color: const Color(0xFF007755), width: 3),
    ),
    child: Padding(
      padding: const EdgeInsets.all(3),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(color: const Color(0xFFFFFFFF), width: 2),
        ),
      ),
    ),
  );
}

/// While it is there, its page has a sharper picture. It shows nothing itself.
class PdfZoom extends StatefulWidget {
  const PdfZoom({super.key, required this.file, required this.index});

  final PdfFile file;
  final int index;

  @override
  State<PdfZoom> createState() => _PdfZoomState();
}

class _PdfZoomState extends State<PdfZoom> {
  Job? _drawing;
  ui.Image? _picture;
  Size _need = Size.zero;

  @override
  void dispose() {
    final file = widget.file..leave(_drawing);
    if (_picture case final picture?) {
      // The page is not built again in the middle of a frame.
      scheduleMicrotask(() {
        if (file.sharp.value?.$2 == picture) file.sharp.value = null;
        picture.dispose();
      });
    }
    super.dispose();
  }

  Future<void> _draw() async {
    final ui.Image? picture;
    try {
      picture = await widget.file.draw(widget.index, _need);
    } catch (_) {
      return; // the page still has the normal one
    }
    if (picture == null) return;
    if (!mounted) return picture.dispose();
    _picture = picture;
    widget.file.sharp.value = (widget.index, picture);
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final sheet = _pixels(context, box);
      _need = sheet * math.max(1.5, _zoomWidth / sheet.width);
      if (_drawing == null) {
        widget.file.ask(_drawing = Job(_draw), first: true);
      }
      return const SizedBox.expand();
    },
  );
}
