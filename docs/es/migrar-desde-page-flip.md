# Migrar desde page-flip

La [guía en inglés](../migrate-from-page-flip.md) tiene además las tablas de métodos y eventos.

La última versión de [page-flip](https://github.com/Nodlik/StPageFlip) (StPageFlip) es de abril de 2021.

## Antes

```js
import { PageFlip } from 'page-flip';

const pageFlip = new PageFlip(document.getElementById('libro'), { width: 400, height: 600 });
pageFlip.loadFromHTML(document.querySelectorAll('.pagina'));
pageFlip.on('flip', (e) => console.log(e.data));
```

## Después

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

const paginas = [...document.querySelectorAll<HTMLElement>('.pagina')];
for (const pagina of paginas) pagina.remove();

const visor = createFlipBook(document.getElementById('libro')!, {
  pageCount: paginas.length,
  pageAspectRatio: 400 / 600,
  cover: false,
  tapToTurn: true,
  renderPage: (i, elemento) => elemento.append(paginas[i]!),
  onPageChange: (e) => console.log(e.pageIndex),
});
```

1. **Dale un alto a `#libro`**, como `height: 80vh`. El libro se acomoda a su contenedor.
2. `cover: false` y `tapToTurn: true` conservan lo que page-flip hace por defecto.
3. Las páginas lejanas salen del documento y `document.querySelector` no las encuentra. Quedan en `paginas`, con lo escrito en sus campos.
4. page-flip mostraba cada página y le daba el tamaño de la hoja. Ahora lo hace tu CSS: `.pagina { display: block; box-sizing: border-box; height: 100% }`.

| page-flip | FoliFlip | |
|---|---|---|
| `width`, `height` | `pageAspectRatio` | Ancho entre alto |
| `size`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `autoSize` | CSS del contenedor | |
| `startPage` | `initialPageIndex` | Ambos empiezan en 0 |
| `showCover` | `cover` | Allá viene apagado; aquí, encendido. Sin tapas duras |
| `usePortrait` | `spread` | `true` es `'auto'` y `false`, `'double'` |
| `useMouseEvents` | `drag` y `tapToTurn` | Si era `false`, apaga los dos |
| `showPageCorners` | `cornerHint` | |
| `disableFlipByClick` | `tapToTurn` | Al revés |
| `mobileScrollSupport`, `swipeDistance`, `clickEventForward` | No hacen falta | |
| `drawShadow`, `maxShadowOpacity`, `flippingTime`, `startZIndex`, `data-density` | No existen | |
| `loadFromImages()` | `book` | Un [libro](../books.md) en JSON, con rutas relativas o `https://` |
| `flipNext()`, `flipPrev()`, `flip(n)` | `next()`, `prev()`, `goTo(n)` | |
| `turnToPage(n)` | `goTo(n, { animate: false })` | |
| Un enlace de una página a otra | `goTo` de `renderPage(i, elemento, { goTo })` | |

**Quédate con page-flip** si necesitas tapas duras, tu propia duración o sombra, o navegadores anteriores a Chrome 102, Safari 15.5 o Firefox 112.
