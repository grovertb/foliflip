# Empezar

[In English](../getting-started.md)

```sh
npm install foliflip
```

El contenedor necesita un alto propio. Es el error más común: sin él no se ve nada.

```html
<div id="visor" style="height: 80vh"></div>
```

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

createFlipBook(document.querySelector<HTMLElement>('#visor')!, {
  pageCount: 8,
  renderPage(i, elemento) {
    elemento.innerHTML = `<h2>Página ${i + 1}</h2><button>Comprar</button>`;
  },
  labels: {
    previous: 'Página anterior',
    next: 'Página siguiente',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    retry: 'Reintentar',
    pages: (n, total) => (n.length > 1 ? `Páginas ${n[0]} y ${n[1]} de ${total}` : `Página ${n[0]} de ${total}`),
  },
});
```

Arrastra una esquina, o usa los botones o las flechas. Desde unos 725 px de ancho muestra dos páginas si caben.

| Tienes | Usa |
|---|---|
| Imágenes, con o sin productos para tocar | Un [libro](../books.md) en JSON |
| HTML | `pageCount` y `renderPage`, como arriba |
| Componentes de React | [`@foliflip/react`](../../packages/react/README.md) |
| Vue, Svelte, Angular, WordPress o una página sin compilador | Una [receta](recetas.md) |
| Un PDF, en la web | [`@foliflip/pdf`](../../packages/pdf/README.md) |
| Una app para teléfonos | [React Native](react-native.md) o [Flutter](flutter.md), también con archivos PDF |

- En el código las páginas empiezan en 0; en los textos, en 1.
- Solo existen las páginas abiertas y sus vecinas. Lo que una página deba recordar va fuera de ella.
- Si una página no carga, muestra su número y un botón para reintentar. También lo intenta sola cuando el lector llega a ella o vuelve la conexión.
- Al quitar el contenedor, llama a `destroy()` en lo que devuelve `createFlipBook`.

También en español: [recetas](recetas.md), [React Native](react-native.md), [Flutter](flutter.md), y cómo migrar desde [page-flip](migrar-desde-page-flip.md) o [react-pageflip](migrar-desde-react-pageflip.md). El resto de la documentación está [en inglés](../README.md).
