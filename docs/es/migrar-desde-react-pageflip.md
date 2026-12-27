# Migrar desde react-pageflip

[In English](../migrate-from-react-pageflip.md). La tabla de opciones está en la guía de [page-flip](migrar-desde-page-flip.md).

```sh
npm uninstall react-pageflip
npm install foliflip @foliflip/react
```

## Antes

```jsx
<HTMLFlipBook width={300} height={500} ref={libro} onFlip={(e) => console.log(e.data)}>
  <Pagina>Primer texto</Pagina>
  <Pagina>Segundo texto</Pagina>
</HTMLFlipBook>
```

## Después

```tsx
import { useRef } from 'react';
import { FlipBook, type FlipBookController } from '@foliflip/react';
import 'foliflip/style.css';

const textos = ['Primer texto', 'Segundo texto'];

export function MiLibro() {
  const libro = useRef<FlipBookController>(null);
  return (
    <>
      <button onClick={() => libro.current?.next()}>Página siguiente</button>
      <FlipBook
        ref={libro}
        style={{ height: 576 }}
        pageCount={textos.length}
        pageAspectRatio={300 / 500}
        cover={false}
        tapToTurn
        renderPage={(i) => <p>{textos[i]}</p>}
        onPageChange={(e) => console.log(e.pageIndex)}
      />
    </>
  );
}
```

- Suma 76 px al alto que tenías, por los botones y el margen.
- react-pageflip daba a cada página el tamaño de la hoja. Ahora lo hace tu CSS, con `box-sizing: border-box; height: 100%`.
- Las páginas ya no necesitan `React.forwardRef`.
- `ref.current.pageFlip().flipNext()` pasa a `ref.current?.next()`, y `getCurrentPageIndex()` a `ref.current?.pageIndex`. `visiblePages` da las dos de un par.
- Una página puede llevar a otra, como en un índice: `renderPage={(i, { goTo }) => …}`.
- Si ya tienes las páginas como hijos: `const paginas = Children.toArray(children)` y `renderPage={(i) => paginas[i]}`.
- Las páginas lejanas se desmontan y pierden su estado. Guarda un pedido o un formulario por encima de `FlipBook`.

**Quédate con react-pageflip** si necesitas tapas duras, tu propia duración o sombra, o un React anterior a 18.
