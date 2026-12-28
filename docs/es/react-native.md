# React Native

[In English](../react-native.md)

Un componente nativo, no una página web dentro de la app. El giro corre en el hilo de la interfaz, con Reanimated 4. Si tu app no puede usarlo, hay [una receta con un WebView](recetas.md#un-webview-en-react-native).

> Versión inicial, todavía no está en npm. Probada en dos teléfonos Android, a 60 y 120 Hz, y en uno también con TalkBack. Todavía no en un iPhone.

## Instalar

Necesitas React Native 0.80 o posterior, con la nueva arquitectura y React 19.

```sh
npm install @foliflip/react-native react-native-reanimated react-native-worklets react-native-gesture-handler
```

Elige las versiones de Reanimated y Worklets que [van con tu React Native](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/). Sin Expo, pon `react-native-worklets/plugin` al final de los plugins de `babel.config.js`.

Hasta la primera versión, empaquétala desde una copia del repositorio:

```sh
pnpm install
pnpm build
pnpm --filter @foliflip/react-native pack --pack-destination "$PWD/packed"
```

En tu app, instala ese archivo, y los otros tres paquetes como arriba:

```sh
npm install ../foliflip/packed/foliflip-react-native-0.1.0.tgz
```

## Primer ejemplo

Este es un `App.tsx` completo:

```tsx
import { FlipBook, type FlipBookController } from '@foliflip/react-native';
import { useRef } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function App() {
  const visor = useRef<FlipBookController>(null);
  return (
    <GestureHandlerRootView style={styles.pantalla}>
      <FlipBook
        ref={visor}
        style={styles.libro}
        pageCount={8}
        renderPage={(i) => (
          <View style={styles.pagina}>
            <Text style={styles.titulo}>Página {i + 1}</Text>
            <Button title="Comprar" onPress={() => console.log('Comprar', i)} />
          </View>
        )}
      />
      <Button title="Portada" onPress={() => visor.current?.goTo(0)} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, paddingVertical: 48, backgroundColor: '#e9e4da' },
  libro: { flex: 1 },
  pagina: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  titulo: { fontSize: 28 },
});
```

Si no se ve nada, a `FlipBook` le falta un alto: dale uno, o `flex: 1` dentro de algo que lo tenga. Si falla con "GestureDetector must be used as a descendant of GestureHandlerRootView", pon uno por encima. En una versión de producción no hay error: las páginas simplemente no siguen al dedo.

## Un libro desde un JSON

Es [el mismo archivo](../books.md) de la web, con sus imágenes y sus zonas para tocar.

```tsx
import { FlipBook, parseBook, type Book } from '@foliflip/react-native';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

const url = 'https://example.com/catalogo/libro.json';

export function Catalogo() {
  const [libro, setLibro] = useState<Book>();

  useEffect(() => {
    fetch(url)
      .then((respuesta) => respuesta.json())
      .then((json) => setLibro(parseBook(json)))
      .catch((error) => console.error(error));
  }, []);

  return (
    <FlipBook
      style={{ flex: 1 }}
      book={libro}
      baseUrl={url}
      onHotspotTap={({ hotspot, href }) => {
        if (href) Linking.openURL(href);
        else if (hotspot.data) console.log('Agregar', hotspot.data.sku);
      }}
    />
  );
}
```

- `book` puede ser `undefined` mientras carga. Después conserva el mismo objeto entre renders: uno nuevo se vuelve a leer.
- `baseUrl` tiene que ser una dirección completa si las imágenes del libro son relativas.
- `parseBook` lanza un `BookError` si el archivo tiene un error, y su `path` dice dónde. `FlipBook` también revisa el libro, y falla al dibujarse.
- `onError` dice qué imagen falló. Sin él, los errores van a la consola.
- Hasta que llega una imagen, la página muestra su número. Si falla la buena, la página tiene un botón para reintentar, y también lo hace sola cuando el lector llega a ella.

### Imágenes dentro de la app

`renderImage` dibuja las imágenes con otro componente. Sin `baseUrl`, `source.uri` es el `src` del JSON, sin el `./` del inicio, y sirve para buscar un archivo de la app:

```tsx
import { FlipBook, type Book } from '@foliflip/react-native';
import { Image } from 'react-native';

export const SinConexion = ({ libro, archivos }: { libro: Book; archivos: Record<string, number> }) => (
  // archivos es { 'portada-1080.webp': require('./portada-1080.webp'), … }
  <FlipBook style={{ flex: 1 }} book={libro} renderImage={(imagen) => <Image {...imagen} source={archivos[imagen.source.uri]} />} />
);
```

Con el componente de `expo-image`: `renderImage={(imagen) => <ExpoImage {...imagen} />}`.

## Páginas vivas

`renderPage` devuelve lo que muestra una página, como en el primer ejemplo. Sus botones funcionan, y un arrastre que empieza sobre un `Pressable` pasa la página y no lo presiona.

Solo quedan montadas las páginas abiertas y sus vecinas, 6 como máximo. Las demás pierden su estado, así que guarda un pedido o un formulario por encima de `FlipBook`:

```tsx
import { FlipBook } from '@foliflip/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

const productos = ['Taladro percutor', 'Taladro inalámbrico', 'Lijadora'];

export function Tienda() {
  const [pedido, setPedido] = useState<string[]>([]);
  return (
    <>
      <Text>{pedido.length} en tu pedido</Text>
      <FlipBook
        style={{ flex: 1 }}
        pageCount={productos.length}
        renderPage={(i) => <Button title={`Agregar ${productos[i]}`} onPress={() => setPedido([...pedido, productos[i]!])} />}
      />
    </>
  );
}
```

## Un PDF

Es un paquete aparte, con código nativo: vuelve a compilar la app después de instalarlo. El teléfono lee el archivo, así que no hay nada más que descargar.

```sh
npm install @foliflip/react-native-pdf
```

Hasta la primera versión, suma `--filter @foliflip/react-native-pdf` al empaquetar, e instala también su archivo.

> Probado en un teléfono con Android 13 y en emuladores con Android 12 y 16. **En iPhone está escrito, pero nunca se compiló ni se probó.**

```tsx
import { FlipBook } from '@foliflip/react-native';
import { openPdf, type PdfFile } from '@foliflip/react-native-pdf';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

export function Catalogo({ direccion }: { direccion: string }) {
  const [pdf, setPdf] = useState<PdfFile>();

  useEffect(() => {
    const control = new AbortController();
    let archivo: PdfFile | undefined;
    openPdf(direccion, { signal: control.signal, onLinkTap: ({ href }) => void Linking.openURL(href) })
      .then((it) => setPdf((archivo = it)))
      .catch((error) => control.signal.aborted || console.error(error));
    return () => {
      control.abort();
      void archivo?.close();
      setPdf(undefined);
    };
  }, [direccion]);

  return pdf && <FlipBook style={{ flex: 1 }} {...pdf.source} />;
}
```

- El archivo es una ruta, una dirección `file://` o `content://`, o una `http(s)`, que primero se descarga entera.
- Llama a `close()` cuando el visor se va o cuando otro archivo toma su lugar.
- Los enlaces y las palabras para los lectores de pantalla necesitan Android 15. Las versiones anteriores muestran las páginas sin ellos, y no abren un archivo con contraseña.
- Un enlace a una página pasa a ella. Cualquier otro es para tu app, con `onLinkTap`. Android no entrega [algunos de los que van a páginas](../../packages/react-native-pdf/README.md#links-and-words): prueba el índice de tus archivos.
- Android no dibuja [lo que se agregó encima de una página](../../packages/react-native-pdf/README.md#pages), como un sello o un resaltado.
- Con el zoom, la página ampliada se dibuja de nuevo, más nítida.

Las contraseñas, el progreso y lo que significa cada error están [en su página](../../packages/react-native-pdf/README.md), en inglés.

## Zonas para tocar

Vienen incluidas: no hay que sumar un plugin. `onHotspotTap` recibe todos los toques.

| La zona tiene | `href` en el evento | Qué pasa |
|---|---|---|
| `"href": "#taladros"` | `null` | El visor va a esa página |
| Otro `href` | La dirección completa | Tu app la abre |
| Solo `data` | `null` | Tu app lee `hotspot.data` |

## Dos páginas y de derecha a izquierda

Con `spread="auto"` muestra dos páginas desde unos 725 puntos de ancho, si caben: una tableta, o algunos teléfonos en horizontal. `"single"` y `"double"` lo fijan. La primera página va sola, como portada; `cover={false}` la junta con la segunda.

```tsx
import { FlipBook } from '@foliflip/react-native';
import { Text } from 'react-native';

export const Manga = () => (
  <FlipBook style={{ flex: 1 }} pageCount={20} spread="double" direction="rtl" renderPage={(i) => <Text>{i + 1}</Text>} />
);
```

Un libro en JSON puede decir su `direction` y su `cover`, y los props mandan. La dirección no sigue el idioma del teléfono.

## Zoom

Pellizco, doble toque y dos botones, hasta 4 veces. Mientras está ampliado, un dedo mueve el libro y nunca pasa la página. Pedir otra página vuelve al tamaño normal. Se apaga con `zoom={false}`.

- Desde 1.5 veces, la página del medio recibe su imagen más grande. Dale una de 2160 píxeles [con `"use": "zoom"`](../books.md#images), para que no se use antes.
- Lo que devuelve `renderPage` solo se agranda. `renderZoom` puede dar una versión más nítida, que se pone encima de la página desde 1.5 veces y no recibe los toques.
- Un doble toque sobre una zona o un botón no amplía, así que responden al instante. Con `tapToTurn`, ningún doble toque lo hace.

## Accesibilidad

- Un lector de pantalla encuentra las páginas abiertas, cada una con su nombre, "Page 3 of 40", su `alt`, su `text` y sus zonas. Las demás están ocultas.
- Con `spread="auto"`, muestra una sola página mientras VoiceOver o TalkBack está activo: dos lado a lado son muy pequeñas para algunas personas. Si fijas `"double"`, Android las lee en orden; en un iPhone no se ha probado.
- Un enlace a otra página y el botón para reintentar llevan el lector de pantalla al nombre de la página.
- El número de página se ajusta: desliza arriba o abajo sobre él para pasar la hoja. El nuevo número se anuncia.
- Con movimiento reducido, el giro es un fundido corto y el zoom no se desliza. La hoja sigue al dedo igual.
- Lo que hay en `renderPage` es tuyo: ponles nombre a sus botones.
- Con `controls={false}`, agrega tus propios botones que llamen a `next()` y `prev()`. Arrastrar no puede ser la única forma de pasar la página.

Los textos vienen en inglés. Tradúcelos con `labels`:

```tsx
import { FlipBook, type Book, type Labels } from '@foliflip/react-native';

const textos: Partial<Labels> = {
  previous: 'Página anterior',
  next: 'Página siguiente',
  zoomIn: 'Acercar',
  zoomOut: 'Alejar',
  retry: 'Reintentar',
  pages: (n, total) => (n.length > 1 ? `Páginas ${n[0]} y ${n[1]} de ${total}` : `Página ${n[0]} de ${total}`),
};

export const Catalogo = ({ libro }: { libro: Book }) => <FlipBook style={{ flex: 1 }} book={libro} labels={textos} />;
```

Sin un libro en JSON, súmales `book`, el nombre del conjunto.

## El gesto de volver

Compite con el que pasa la página. El visor deja un margen a cada lado para el de Android. En iOS, apágalo en la pantalla del libro, con `gestureEnabled: false` en React Navigation, y pon un botón para cerrarla.

## Props

Da un `book`, o `pageCount` con `renderPage`.

| Prop | Por defecto | |
|---|---|---|
| `book` | | El JSON de un [libro](../books.md), ya leído |
| `baseUrl` | | Dirección de ese JSON. Sus imágenes y enlaces son relativos a ella |
| `renderImage(imagen)` | `Image` | Recibe `source`, `style`, `onLoad` y `onError`. Pasa los cuatro |
| `pageCount` | | |
| `renderPage(pageIndex, contexto)` | | Lo que muestra una página. Mira [lo que recibe](#lo-que-recibe-renderpage) |
| `renderZoom(pageIndex, contexto)` | | Una versión más nítida de una página, que se pone encima cuando se amplía más de 1.5 veces |
| `pageAspectRatio` | `0.7071` | Ancho entre alto. Un libro usa el de su primera página |
| `initialPageIndex` | `0` | Solo se lee al empezar |
| `spread` | `'auto'` | `'auto'`, `'single'` o `'double'` |
| `direction` | Lo que diga el libro, o `'ltr'` | `'rtl'` para árabe, hebreo o manga |
| `cover` | Lo que diga el libro, o `true` | La primera página va sola |
| `drag` | `true` | |
| `zoom` | `true` | |
| `tapToTurn` | `false` | Un toque pasa la página |
| `motion` | `'auto'` | `'auto'` sigue al teléfono; `'full'` o `'reduced'` |
| `controls` | `true` | Botones y número de página |
| `labels` | En inglés | `book`, `previous`, `next`, `zoomIn`, `zoomOut`, `retry` y `pages` |
| `style` | | Necesita un alto |

| Evento | Recibe |
|---|---|
| `onPageChange` | `pageIndex`, `visiblePages` |
| `onTurnStart` | `from`, `to` |
| `onTurnEnd` | `pageIndex`, y `completed`, que es `false` cuando la hoja regresó |
| `onHotspotTap` | `hotspot`, `pageIndex`, `href` |
| `onError` | `error`, `pageIndex` |

Un `ref` da un `FlipBookController`: `pageIndex`, `visiblePages`, `next()`, `prev()` y `goTo(pageIndex)`. Los tres métodos aceptan `{ animate: false }`. En el código las páginas empiezan en 0; en los textos, en 1.

### Lo que recibe `renderPage`

Para las páginas que cargan algo, `renderPage` y `renderZoom` reciben lo que usan las imágenes de un libro:

| | |
|---|---|
| `goTo(pageIndex)` | Pasa a otra página, para los enlaces de esta |
| `open` | Si el lector ve la página, o es una vecina |
| `onError(error)` | Avisa a `onError` del visor que la página falló |
| `placeholder(reintentar)` | El número de la página, mientras carga. Con una función, también el botón para reintentar, que la llama |

## Lo que tiene la versión web y esta no

- La esquina que se levanta para invitar a pasar la hoja.
- `plugins` y `update()`. Aquí cambias los props.
- `preventDefault()` en `onHotspotTap`: ningún enlace se abre solo, y uno a `#pagina` siempre pasa la hoja.
- Las flechas y las demás teclas de un teclado.
- `data-no-turn`: un control deslizante o un mapa dentro de una página puede perder el dedo ante la hoja.
- Una pantalla que se desplaza con el dedo sobre el libro: dentro de un `ScrollView` vertical, los movimientos verticales sobre él no la desplazan.
