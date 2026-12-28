# Flutter

[In English](../flutter.md)

Un widget escrito en Dart, no una página web dentro de la app. No tiene dependencias, y no necesita Material ni Cupertino.

> Versión inicial, todavía no está en pub.dev. Probada en dos teléfonos Android, a 60 y 120 Hz, pero todavía no en un iPhone ni con un lector de pantalla.

## Instalar

Necesitas Flutter 3.38.1 o posterior. Hasta la primera versión, úsalo desde una copia del repositorio, en `pubspec.yaml`:

```yaml
dependencies:
  foliflip:
    path: ../foliflip/packages/flutter
```

## Primer ejemplo

Este es un `lib/main.dart` completo:

```dart
import 'package:flutter/material.dart';
import 'package:foliflip/foliflip.dart';

void main() => runApp(const MaterialApp(home: Album()));

class Album extends StatefulWidget {
  const Album({super.key});

  @override
  State<Album> createState() => _AlbumState();
}

class _AlbumState extends State<Album> {
  final visor = FlipBookController();

  @override
  void dispose() {
    visor.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Column(
        children: [
          Expanded(
            child: FlipBook(
              controller: visor,
              pageCount: 8,
              renderPage: (context, i) => Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text('Página ${i + 1}'),
                  ElevatedButton(
                    onPressed: () => debugPrint('Comprar $i'),
                    child: const Text('Comprar'),
                  ),
                ],
              ),
            ),
          ),
          TextButton(
            onPressed: () => visor.goTo(0),
            child: const Text('Portada'),
          ),
        ],
      ),
    ),
  );
}
```

`FlipBook` llena el espacio que recibe, que necesita un límite en las dos direcciones. Dentro de un `Column` o de una lista, ponlo en un `Expanded` o un `SizedBox`.

## Un libro desde un JSON

Es [el mismo archivo](../books.md) de la web, con sus imágenes y sus zonas para tocar. Este va dentro de la app, con `assets/book.json` y sus imágenes declaradas en `pubspec.yaml`:

```dart
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

const _json = 'assets/book.json';

class Catalogo extends StatefulWidget {
  const Catalogo({super.key});

  @override
  State<Catalogo> createState() => _CatalogoState();
}

class _CatalogoState extends State<Catalogo> {
  Map<String, dynamic>? libro;

  @override
  void initState() {
    super.initState();
    _cargar();
  }

  Future<void> _cargar() async {
    final json = jsonDecode(await rootBundle.loadString(_json));
    if (mounted) setState(() => libro = json as Map<String, dynamic>);
  }

  @override
  Widget build(BuildContext context) => libro == null
      ? const SizedBox.expand()
      : FlipBook(
          book: libro,
          baseUrl: _json,
          imageProvider: AssetImage.new,
          onHotspotTap: (toque) {
            if (toque.hotspot.data case final data?) {
              debugPrint('Agregar ${data['sku']}');
            }
          },
        );
}
```

Para un libro en un servidor, `baseUrl` es la dirección completa del JSON, y `imageProvider` no hace falta. Dos cosas que saber entonces:

- Una versión final para Android necesita el permiso `INTERNET` en `android/app/src/main/AndroidManifest.xml`. Sin él, las imágenes solo se ven mientras desarrollas.
- Flutter no guarda en disco las imágenes de la red. Para hacerlo, da en `imageProvider` el de un paquete que lo haga.

Conserva el mismo `book` entre construcciones: uno nuevo se vuelve a leer.

### Errores en el archivo

Un libro con un error lanza un `BookError` al construir el visor. Para atenderlo, llama antes a `parseBook`. `book` también acepta su resultado, y no lo vuelve a revisar:

```dart
import 'package:flutter/foundation.dart';
import 'package:foliflip/foliflip.dart';

Book? leerLibro(Object? json) {
  try {
    return parseBook(json);
  } on BookError catch (error) {
    debugPrint('${error.path} ${error.problem}'); // pages[3].height …
    return null;
  }
}
```

`onError` dice qué imagen falló. Sin él, Flutter informa el error.

Hasta que llega una imagen, la página muestra su número. Si falla la buena, la página tiene un botón para reintentar, y también lo hace sola cuando el lector llega a ella.

## Páginas vivas

`renderPage` construye una página, como en el primer ejemplo. Sus botones funcionan, un control deslizante conserva su arrastre y una lista dentro de una página se desplaza.

Solo quedan montadas las páginas abiertas y sus vecinas: tres con una página, seis con dos. Las demás pierden su estado, así que guarda un pedido o un formulario por encima de `FlipBook`. Nada se reconstruye mientras la hoja se mueve.

Un movimiento vertical desplaza lo que hay alrededor del libro, salvo que empiece en una esquina. Un mapa dentro de una página puede perder el dedo ante la hoja: pásale un `EagerGestureRecognizer` en sus `gestureRecognizers`.

### Imágenes que tardan

Si `renderPage` dibuja una imagen que todavía no está lista, devuelve un `PageWaiting` hasta que lo esté. Muestra el número de la página y, con un `error`, el botón para reintentar, igual que las imágenes de un libro:

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

Widget pagina(int pageIndex, Widget? imagen, Object? error, VoidCallback cargar) =>
    imagen ??
    PageWaiting(pageIndex: pageIndex, error: error, onWanted: cargar);
```

`onWanted` se llama cuando el lector llega a la página y cuando toca el botón. Cada `error` nuevo va a `onError`.

`renderZoom` construye una imagen más nítida sobre la página del centro, mientras está ampliada más de 1,5 veces. Los toques van a la página de abajo.

## Archivos PDF

[`foliflip_pdf`](../../packages/flutter_pdf/README.md) los abre con el lector del sistema, desde una ruta o una dirección. Es otro paquete, así que una app con imágenes no lo carga. Necesita Flutter 3.41 o posterior:

```yaml
dependencies:
  foliflip:
    path: ../foliflip/packages/flutter
  foliflip_pdf:
    path: ../foliflip/packages/flutter_pdf
```

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_pdf/foliflip_pdf.dart';

/// `pdf` es lo que da `await openPdf(rutaODireccion)`. Llama a su `close()`
/// cuando el visor ya no esté.
Widget libroPdf(PdfFile pdf, FlipBookController visor) => FlipBook(
  key: ObjectKey(pdf),
  controller: visor,
  pageCount: pdf.pageCount,
  pageAspectRatio: pdf.pageAspectRatio,
  renderPage: pdf.renderPage,
  renderZoom: pdf.renderZoom,
);
```

- `openPdf` falla con un `PdfError`, y su `reason` dice por qué: una contraseña, un archivo dañado, el servidor o la conexión.
- Los enlaces, las contraseñas y las palabras para lectores de pantalla necesitan Android 15. En versiones anteriores las páginas se ven, sin eso.
- Android no dibuja [lo que se agregó encima de una página](../../packages/flutter_pdf/README.md#pages), como un sello o un resaltado.
- Android solo da una parte de los enlaces a páginas. [Mira cuáles](../../packages/flutter_pdf/README.md#links).
- El visor nunca abre un enlace web: `onLinkTap` le avisa a tu app.
- **En iPhone está escrito, pero nunca se ha compilado ni probado.**

## Zonas para tocar

Vienen incluidas. `onHotspotTap` recibe todos los toques.

| La zona tiene | `tap.href` | Qué pasa |
|---|---|---|
| `"href": "#taladros"` | `null` | El visor va a esa página |
| Otro `href` | La dirección completa | Tu app la abre, por ejemplo con `url_launcher` |
| Solo `data` | `null` | Tu app lee `tap.hotspot.data` |

## Dos páginas y de derecha a izquierda

Con `FlipBookSpread.auto` muestra dos páginas desde unos 725 px de ancho, si caben: una tableta, o algunos teléfonos en horizontal. `single` y `double` lo fijan. La primera página va sola, como portada; `cover: false` la junta con la segunda.

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

class Manga extends StatelessWidget {
  const Manga({super.key});

  @override
  Widget build(BuildContext context) => FlipBook(
    pageCount: 20,
    spread: FlipBookSpread.double,
    direction: TextDirection.rtl,
    renderPage: (context, i) => Center(child: Text('${i + 1}')),
  );
}
```

Un libro en JSON puede decir su `direction` y su `cover`, y las opciones mandan. La dirección no sigue el `Directionality` de la app.

## Zoom

Pellizco, doble toque, dos botones, el panel táctil, las teclas `+`, `-` y `Escape`, y Ctrl con la rueda, hasta 4 veces. Mientras está ampliado, un dedo, la rueda o las flechas mueven el libro y nunca pasan la página. Pasarla de otra forma vuelve al tamaño normal. Se apaga con `zoom: false`.

- Desde 1.5 veces, la página del medio recibe su imagen más grande. Dale una de 2160 píxeles [con `"use": "zoom"`](../books.md#images), para que no se use antes.
- Las páginas vivas se ven nítidas tal como están. Para las que son imágenes hay [`renderZoom`](#imágenes-que-tardan).
- Un doble toque sobre una zona o un botón no amplía, así que responden al instante. Con `tapToTurn`, ningún doble toque lo hace.

## Accesibilidad

- Un lector de pantalla encuentra las páginas abiertas, una después de la otra, cada una con su nombre, "Page 3 of 40", su `alt`, su `text` y sus zonas. Las demás están ocultas.
- El número de página se ajusta para pasar la hoja, y el nuevo se anuncia.
- Con teclado, las flechas, Re Pág, Av Pág, Inicio y Fin pasan las páginas cuando el libro tiene el foco.
- Con movimiento reducido, las páginas se funden en vez de doblarse. La hoja sigue al dedo igual.
- Lo que hay en `renderPage` es tuyo: ponles nombre a sus botones.
- Con `controls: false`, agrega tus propios botones que llamen a `next()` y `prev()`. Arrastrar no puede ser la única forma de pasar la página.

Los textos vienen en inglés. Tradúcelos con `labels`:

```dart
import 'package:foliflip/foliflip.dart';

final textos = FlipBookLabels(
  previous: 'Página anterior',
  next: 'Página siguiente',
  zoomIn: 'Acercar',
  zoomOut: 'Alejar',
  retry: 'Reintentar',
  pages: (n, total) => n.length > 1
      ? 'Páginas ${n[0]} y ${n[1]} de $total'
      : 'Página ${n[0]} de $total',
);
```

Sin un libro en JSON, súmales `book`, el nombre del conjunto.

## Opciones

Da un `book`, o `pageCount` con `renderPage`.

| Opción | Por defecto | |
|---|---|---|
| `controller` | | Pasa las páginas desde fuera |
| `book` | | Lo que devuelve `jsonDecode` para un [libro](../books.md) |
| `baseUrl` | `''` | Dirección de ese JSON. Sus imágenes y enlaces son relativos a ella |
| `imageProvider(url)` | `NetworkImage` | Carga una imagen del libro |
| `pageCount` | | |
| `renderPage(context, pageIndex)` | | Construye una página |
| `renderZoom(context, pageIndex)` | | Construye una imagen más nítida sobre una página ampliada |
| `pageAspectRatio` | `0.7071` | Ancho entre alto. Un libro usa el de su primera página |
| `initialPageIndex` | `0` | Solo se lee al empezar |
| `spread` | `FlipBookSpread.auto` | `auto`, `single` o `double` |
| `direction` | Lo que diga el libro, o `TextDirection.ltr` | `TextDirection.rtl` para árabe, hebreo o manga |
| `cover` | Lo que diga el libro, o `true` | La primera página va sola |
| `drag` | `true` | |
| `zoom` | `true` | |
| `tapToTurn` | `false` | Un toque pasa la página |
| `motion` | `FlipBookMotion.auto` | `auto` sigue al dispositivo; `full` o `reduced` |
| `controls` | `true` | Botones y número de página |
| `labels` | En inglés | `book`, `previous`, `next`, `zoomIn`, `zoomOut`, `retry` y `pages` |

| Evento | Recibe |
|---|---|
| `onPageChange` | `pageIndex`, `visiblePages` |
| `onTurnStart` | `from`, `to` |
| `onTurnEnd` | `pageIndex`, y `completed`, que es `false` cuando la hoja regresó |
| `onHotspotTap` | `hotspot`, `pageIndex`, `href` |
| `onError` | `error`, `pageIndex` |

`FlipBookController` tiene `pageIndex`, `visiblePages`, `next()`, `prev()` y `goTo(pageIndex)`. Los tres métodos aceptan `animate: false`. Es un `ChangeNotifier`, así que un `ListenableBuilder` puede mostrar la página abierta. En el código las páginas empiezan en 0; en los textos, en 1.

## Lo que tiene la versión web y esta no

- La esquina que se levanta cuando el mouse está cerca.
- `preventDefault()` en `onHotspotTap`: ningún enlace se abre solo, y uno a `#pagina` siempre pasa la hoja.
- `goTo` en `renderPage`: usa el del controlador.
- `plugins` y `update()`. Aquí vuelves a construir el widget con otras opciones.

El [ejemplo](../../packages/flutter/example/README.md) es un catálogo con una página, con dos y de derecha a izquierda.
