import 'dart:math' as math;

import 'package:flutter/widgets.dart';

import 'viewer.dart';

/// What a mounted page is doing.
enum Role { hidden, still, front, back }

Path _polygon(List<double> p) => Path()
  ..addPolygon([
    for (var i = 0; i < p.length; i += 2) Offset(p[i], p[i + 1]),
  ], true);

Matrix4 _matrix(double a, double b, double c, double d, double e, double f) =>
    Matrix4(a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, e, f, 0, 1);

/// Places the back of the sheet over the book.
Matrix4 backMatrix(Viewer viewer) {
  final m = viewer.sheet?.back;
  if (m == null) return Matrix4.identity();
  return _matrix(m[0], m[1], m[2], m[3], m[4] + viewer.spine, m[5]);
}

/// Cuts a page by the fold.
class FoldClip extends CustomClipper<Path> {
  FoldClip(this.viewer, this.role)
    : super(reclip: role == Role.front || role == Role.back ? viewer : null);

  final Viewer viewer;
  final Role role;

  @override
  Path getClip(Size size) {
    final sheet = viewer.sheet;
    return switch (role) {
      Role.front when sheet != null => _polygon(sheet.frontClip),
      Role.back => _polygon(sheet?.backClip ?? const []),
      Role.hidden => Path(),
      _ => Path()..addRect(Offset.zero & size),
    };
  }

  @override
  bool shouldReclip(FoldClip oldClipper) => true;
}

/// The shade of the fold: a strip with a fixed gradient. Every frame changes
/// only its matrix and its opacity.
class FoldShade extends CustomPainter {
  FoldShade(this.viewer, {required this.over}) : super(repaint: viewer);

  final Viewer viewer;

  /// On the back of the sheet, or on the page that appears below it.
  final bool over;

  static const _under = LinearGradient(
    colors: [Color(0x99000000), Color(0x33000000), Color(0x00000000)],
    stops: [0, 0.3, 1],
  );
  static const _over = LinearGradient(
    colors: [
      Color(0x00000000),
      Color(0x33000000),
      Color(0x88FFFFFF),
      Color(0x11000000),
      Color(0x00000000),
    ],
    stops: [0, 0.03, 0.14, 0.45, 1],
  );

  @override
  void paint(Canvas canvas, Size size) {
    final g = viewer.turn;
    final f = viewer.sheet;
    if (g == null || f == null || f.flat) return;
    if (!over && g.under == null) return;
    final w = viewer.w, h = viewer.h, spine = viewer.spine;
    if (over) {
      canvas.clipPath(
        _polygon(f.backClip).transform(backMatrix(viewer).storage),
      );
    } else {
      canvas.clipRect(Rect.fromLTWH(g.dir > 0 ? spine : spine - w, 0, w, h));
    }
    final strip = Rect.fromLTRB(0, -w - h, w * 0.4, w + h);
    final wide = 0.25 + 0.75 * math.min(1, f.depth / w);
    final side = over ? -1.0 : 1.0;
    canvas.transform(
      _matrix(
        side * f.nx * wide,
        side * f.ny * wide,
        -side * f.ny,
        side * f.nx,
        f.mx + spine,
        f.my,
      ).storage,
    );
    final opacity = over
        ? viewer.fade
        : math.min(1.0, 4 * f.t * (1 - f.t) + 0.15);
    canvas.drawRect(
      strip,
      Paint()
        ..color = Color.fromRGBO(0, 0, 0, opacity)
        ..shader = (over ? _over : _under).createShader(strip),
    );
  }

  // Never takes a touch from the page underneath.
  @override
  bool hitTest(Offset position) => false;

  @override
  bool shouldRepaint(FoldShade oldDelegate) => true;
}
