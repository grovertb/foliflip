import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

/// Puts the objects one after another, the catalog first, with their table.
Uint8List _file(List<String> parts, [String trailer = '']) {
  final out = StringBuffer('%PDF-1.7\n');
  final starts = <int>[];
  for (final (i, body) in parts.indexed) {
    starts.add(out.length);
    out.write('${i + 1} 0 obj\n$body\nendobj\n');
  }
  final table = out.length;
  out.write('xref\n0 ${parts.length + 1}\n0000000000 65535 f \n');
  for (final start in starts) {
    out.write('${'$start'.padLeft(10, '0')} 00000 n \n');
  }
  out.write(
    'trailer\n<< /Size ${parts.length + 1} /Root 1 0 R $trailer >>\n'
    'startxref\n$table\n%%EOF\n',
  );
  // Every character is a byte.
  return latin1.encode(out.toString());
}

String _stream(String body) =>
    '<< /Length ${body.length} >>\nstream\n$body\nendstream';

const _font = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

String words(num x, num y, String text, [int size = 24]) =>
    'BT /F $size Tf $x $y Td ($text) Tj ET\n';

typedef Page = ({String box, String content, List<String> links});

Page page({
  num width = 600,
  num height = 840,
  String more = '',
  String content = '',
  List<String> links = const [],
}) => (
  box: '/MediaBox [0 0 $width $height] $more',
  content: content,
  links: links,
);

/// A place of a page, from its bottom left corner.
String link(String rect, String more) =>
    '<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [$rect] $more >>';
String toAddress(String address) => '/A << /S /URI /URI ($address) >>';

/// Android only gives the links that say a place of the page.
String toPage(int index) =>
    '/A << /S /GoTo /D [${4 + index * 2} 0 R /XYZ 0 840 0] >>';

Uint8List pagesPdf(List<Page> pages) => _file([
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count ${pages.length} /Kids '
      '[${[for (var i = 0; i < pages.length; i++) '${4 + i * 2} 0 R'].join(' ')}] >>',
  _font,
  for (final (i, page) in pages.indexed) ...[
    '<< /Type /Page /Parent 2 0 R ${page.box} '
        '/Resources << /Font << /F 3 0 R >> >> /Contents ${5 + i * 2} 0 R '
        '/Annots [${page.links.join('\n')}] >>',
    _stream(page.content),
  ],
]);

/// An index with links, and a page for each chapter.
Uint8List samplePdf() {
  const chapters = ['Rice', 'Beans', 'Coffee', 'Fruit', 'Bread'];
  return pagesPdf([
    page(
      content: [
        words(60, 740, 'The shop', 44),
        for (final (i, name) in chapters.indexed) words(60, 640 - i * 60, name),
        words(60, 220, 'shop.example', 18),
        words(60, 180, 'Write to us', 18),
      ].join(),
      links: [
        for (var i = 0; i < chapters.length; i++)
          link('58 ${632 - i * 60} 160 ${664 - i * 60}', toPage(i + 1)),
        link('58 214 170 236', toAddress('https://shop.example/rice?a=1')),
        link('58 174 152 196', toAddress('mailto:hello@shop.example')),
        // It is left out.
        link('300 100 400 200', toAddress('ftp://shop.example/file')),
      ],
    ),
    for (final name in chapters)
      page(
        content: [
          words(60, 740, name, 44),
          for (var line = 0; line < 48; line++)
            words(
              60,
              690 - line * 13,
              '${line + 1}. $name of this week, from the field to your table, '
              'in bags of 1, 5 and 10 kilos',
              9,
            ),
        ].join(),
        links: [link('0 0 600 60', toPage(0))],
      ),
  ]);
}

const _locked = [
  0x78, 0xaa, 0x24, 0xe4, 0xf1, 0x7d, 0xdd, 0x27, 0x67, 0x93, 0xa9, 0xc3, //
  0xc5, 0xee, 0x53, 0xb1, 0xcd, 0x8a, 0x3f, 0xff, 0xb1, 0x74, 0x5b, 0x23,
  0xa5, 0xa6, 0xf4, 0xd4, 0xcd, 0x4c, 0x30, 0x3c, 0x22, 0x69, 0x03, 0x3f,
  0x78,
];

/// One page that asks for the password "rice". It is written already locked,
/// with the oldest protection of the format.
Uint8List lockedPdf() => _file(
  [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [4 0 R] >>',
    _font,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 840] '
        '/Resources << /Font << /F 3 0 R >> >> /Contents 5 0 R >>',
    _stream(latin1.decode(_locked)),
    '<< /Filter /Standard /V 1 /R 2 /P -4 '
        '/O <93f20f5319662a774442fb072e3d9f19e9d130ec09a4d0061e78fe920f7ab62f> '
        '/U <62adeb50e885d0af20cc5fd0874f2803d4c738e5f30cf6d71b1a73bf8e295baa> >>',
  ],
  '/Encrypt 6 0 R /ID [<07070707070707070707070707070707> '
  '<07070707070707070707070707070707>]',
);

/// Writes again the files of the app: dart run integration_test/make.dart
void main() {
  File('assets/sample.pdf').writeAsBytesSync(samplePdf());
  File('assets/locked.pdf').writeAsBytesSync(lockedPdf());
}
