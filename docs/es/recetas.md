# Recetas

[In English](../recipes.md)

Piezas cortas para copiar. No hay un paquete para estos frameworks porque bastan unas líneas.

- [Vue](#vue)
- [Svelte](#svelte)
- [Angular](#angular)
- [Una página sin compilador](#una-página-sin-compilador)
- [WordPress](#wordpress)
- [Un WebView en React Native](#un-webview-en-react-native)

> FoliFlip todavía no está en npm. Hasta la primera versión, [ármalo desde el código](../../README.md#development).

Para React hay [un componente](../../packages/react/README.md). En todas las recetas:

- Solo existen las páginas abiertas y sus vecinas. Lo que una página deba recordar, como un pedido, va en el componente de arriba.
- `signal` se cancela cuando una página se va. Es el momento de quitar lo que pusiste en ella.
- `destroy()` quita el visor, sus escuchas y sus páginas.
- Los textos del visor salen en inglés. Agrega [`labels`](empezar.md) para tenerlos en español.

## Vue

Vue 3.5 o posterior. Cada página es un slot, así que puede usar tu estado y tus componentes.

```sh
npm install foliflip
```

`FlipBook.vue`:

```vue
<script setup lang="ts">
import { createFlipBook, type FlipBookController } from 'foliflip';
import 'foliflip/style.css';
import { onBeforeUnmount, onMounted, shallowReactive, useTemplateRef, watch } from 'vue';

const props = defineProps<{ pageCount: number }>();
const emit = defineEmits<{ pageChange: [pageIndex: number] }>();
defineSlots<{ default(props: { pageIndex: number }): unknown }>();

const box = useTemplateRef<HTMLElement>('box');
const pages = shallowReactive(new Map<number, HTMLElement>());
let viewer: FlipBookController | undefined;

onMounted(() => {
  viewer = createFlipBook(box.value!, {
    pageCount: props.pageCount,
    renderPage(pageIndex, element, { signal }) {
      pages.set(pageIndex, element);
      signal.addEventListener('abort', () => pages.delete(pageIndex));
    },
    onPageChange: (e) => emit('pageChange', e.pageIndex),
  });
});
watch(() => props.pageCount, (pageCount) => viewer?.update({ pageCount }));
onBeforeUnmount(() => viewer?.destroy());

defineExpose({
  next: () => viewer?.next(),
  prev: () => viewer?.prev(),
  goTo: (pageIndex: number) => viewer?.goTo(pageIndex),
});
</script>

<template>
  <div ref="box" style="height: 80vh">
    <Teleport v-for="[pageIndex, element] in pages" :key="pageIndex" :to="element">
      <slot :page-index="pageIndex" />
    </Teleport>
  </div>
</template>
```

`App.vue`:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import FlipBook from './FlipBook.vue';

const products = ref(['Taladro', 'Martillo', 'Sierra', 'Alicate', 'Nivel', 'Cinta']);
const order = ref<string[]>([]);
</script>

<template>
  <FlipBook v-slot="{ pageIndex }" :page-count="products.length">
    <h2>{{ products[pageIndex] }}</h2>
    <button @click="order.push(products[pageIndex]!)">Agregar</button>
  </FlipBook>
  <p>En el pedido: {{ order.length }}</p>
</template>
```

Cuando cambia `products`, Vue actualiza las páginas abiertas y `pageCount` actualiza el visor.

## Svelte

Svelte 5. Cada página es un snippet. Hace falta un segundo archivo, porque un snippet se monta desde un componente.

```sh
npm install foliflip
```

`Sheet.svelte`:

```svelte
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { page, pageIndex }: { page: Snippet<[number]>; pageIndex: number } = $props();
</script>

{@render page(pageIndex)}
```

`FlipBook.svelte`:

```svelte
<script lang="ts">
  import { createFlipBook, type FlipBookController } from 'foliflip';
  import 'foliflip/style.css';
  import { getAllContexts, mount, onMount, unmount, untrack, type Snippet } from 'svelte';
  import Sheet from './Sheet.svelte';

  interface Props {
    pageCount: number;
    children: Snippet<[number]>;
    onpagechange?: (pageIndex: number) => void;
  }
  let { pageCount, children, onpagechange }: Props = $props();

  const context = getAllContexts();
  let box: HTMLElement;
  let viewer: FlipBookController | undefined;

  onMount(() => {
    viewer = createFlipBook(box, {
      pageCount,
      renderPage(pageIndex, target, { signal }) {
        const sheet = mount(Sheet, { target, props: { page: children, pageIndex }, context });
        signal.addEventListener('abort', () => void unmount(sheet));
      },
      onPageChange: (e) => onpagechange?.(e.pageIndex),
    });
    return () => viewer?.destroy();
  });
  $effect.pre(() => {
    const count = pageCount;
    untrack(() => viewer?.update({ pageCount: count }));
  });

  export const next = () => viewer?.next();
  export const prev = () => viewer?.prev();
  export const goTo = (pageIndex: number) => viewer?.goTo(pageIndex);
</script>

<div bind:this={box} style="height: 80vh"></div>
```

`App.svelte`:

```svelte
<script lang="ts">
  import FlipBook from './FlipBook.svelte';

  let products = $state(['Taladro', 'Martillo', 'Sierra', 'Alicate', 'Nivel', 'Cinta']);
  let order = $state<string[]>([]);
</script>

<FlipBook pageCount={products.length}>
  {#snippet children(pageIndex)}
    <h2>{products[pageIndex]}</h2>
    <button onclick={() => order.push(products[pageIndex]!)}>Agregar</button>
  {/snippet}
</FlipBook>
<p>En el pedido: {order.length}</p>
```

## Angular

Angular 20 o posterior. Cada página es una plantilla.

```sh
npm install foliflip
```

En `src/styles.css`:

```css
@import 'foliflip/style.css';
```

`flip-book.ts`:

```ts
import { afterNextRender, Component, contentChild, DestroyRef, effect, ElementRef, inject, input, output, TemplateRef, viewChild, ViewContainerRef } from '@angular/core';
import { createFlipBook, type FlipBookController } from 'foliflip';

@Component({
  selector: 'app-flip-book',
  template: '<div #box style="height: 80vh"></div>',
})
export class FlipBookComponent {
  readonly pageCount = input.required<number>();
  readonly pageChange = output<number>();

  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly page = contentChild.required<TemplateRef<{ $implicit: number }>>(TemplateRef);
  private readonly views = inject(ViewContainerRef);
  private viewer?: FlipBookController;

  constructor() {
    afterNextRender(() => {
      this.viewer = createFlipBook(this.box().nativeElement, {
        pageCount: this.pageCount(),
        renderPage: (pageIndex, element, { signal }) => {
          const view = this.views.createEmbeddedView(this.page(), { $implicit: pageIndex });
          element.append(...view.rootNodes);
          view.detectChanges();
          signal.addEventListener('abort', () => view.destroy());
        },
        onPageChange: (e) => this.pageChange.emit(e.pageIndex),
      });
    });
    effect(() => {
      const pageCount = this.pageCount();
      this.viewer?.update({ pageCount });
    });
    inject(DestroyRef).onDestroy(() => this.viewer?.destroy());
  }

  next() {
    this.viewer?.next();
  }
  prev() {
    this.viewer?.prev();
  }
  goTo(pageIndex: number) {
    this.viewer?.goTo(pageIndex);
  }
}
```

`app.ts`:

```ts
import { Component, signal } from '@angular/core';
import { FlipBookComponent } from './flip-book';

@Component({
  selector: 'app-root',
  imports: [FlipBookComponent],
  template: `
    <app-flip-book [pageCount]="products().length">
      <ng-template let-pageIndex>
        <h2>{{ products()[pageIndex] }}</h2>
        <button (click)="add(pageIndex)">Agregar</button>
      </ng-template>
    </app-flip-book>
    <p>En el pedido: {{ order().length }}</p>
  `,
})
export class App {
  readonly products = signal(['Taladro', 'Martillo', 'Sierra', 'Alicate', 'Nivel', 'Cinta']);
  readonly order = signal<string[]>([]);

  add(pageIndex: number) {
    this.order.update((order) => [...order, this.products()[pageIndex]!]);
  }
}
```

Cuando cambia `products`, Angular actualiza las páginas abiertas y `pageCount` actualiza el visor.

## Una página sin compilador

Copia `foliflip.min.js` y `style.css` de la carpeta `dist` del paquete a la carpeta `foliflip` de tu sitio, y escribe este `index.html`:

```html
<!doctype html>
<html lang="es">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Catálogo</title>
<link rel="stylesheet" href="./foliflip/style.css">
<div id="viewer" style="height: 80vh"></div>
<button id="change">Otro catálogo</button>
<button id="close">Cerrar</button>
<script type="module">
  import { createFlipBook } from './foliflip/foliflip.min.js';

  const pages = (names) => ({
    pageCount: names.length,
    renderPage(pageIndex, element) {
      element.textContent = names[pageIndex];
    },
  });

  const viewer = createFlipBook(document.querySelector('#viewer'), pages(['Taladro', 'Martillo', 'Sierra', 'Alicate']));

  document.querySelector('#change').onclick = () => viewer.update(pages(['Brocha', 'Rodillo']));
  document.querySelector('#close').onclick = () => viewer.destroy();
</script>
```

- Ábrela desde un servidor, como `npx serve`. Un navegador no carga módulos desde una dirección `file://`.
- `zoom.min.js` y `hotspots.min.js` están en la misma carpeta. Cada uno se importa igual.
- Después de la primera versión, un CDN puede reemplazar tu copia. Escribe la versión completa, para que tu página no cambie sola: `https://cdn.jsdelivr.net/npm/foliflip@0.9.0/dist/foliflip.min.js`, y `style.css` en la misma carpeta.

## WordPress

Un plugin pequeño con un shortcode, para WordPress 6.5 o posterior donde puedas instalar tus propios plugins. Haz una carpeta `foliflip-book` con `foliflip.min.js`, `hotspots.min.js` y `style.css`, de la carpeta `dist` del paquete, y estos dos archivos.

`foliflip-book.php`:

```php
<?php
/**
 * Plugin Name: Libro FoliFlip
 * Description: Muestra un libro con [foliflip book="/catalogo/book.json"].
 * Version: 1.0.0
 * Requires at least: 6.5
 */
defined( 'ABSPATH' ) || exit;

add_shortcode( 'foliflip', function ( $atts ) {
	$atts = shortcode_atts( array( 'book' => '', 'height' => '80vh' ), $atts, 'foliflip' );
	wp_enqueue_style( 'foliflip', plugins_url( 'style.css', __FILE__ ), array(), '0.9.0' );
	wp_enqueue_script_module( 'foliflip-book', plugins_url( 'start.js', __FILE__ ), array(), '0.9.0' );
	return sprintf( '<div data-foliflip="%s" style="height:%s"></div>', esc_url( $atts['book'] ), esc_attr( $atts['height'] ) );
} );
```

`start.js`:

```js
import { createFlipBook } from './foliflip.min.js';
import { hotspots } from './hotspots.min.js';

for (const element of document.querySelectorAll('[data-foliflip]')) {
  try {
    const url = new URL(element.dataset.foliflip, location.href).href;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    createFlipBook(element, { book: await response.json(), baseUrl: url, plugins: [hotspots()] });
  } catch (error) {
    element.textContent = 'No se pudo abrir el catálogo.';
    console.error(error);
  }
}
```

Comprime la carpeta, instálala en Plugins, y sube el [libro](../books.md) y sus imágenes a una carpeta de tu sitio, por FTP o con el administrador de archivos de tu hosting: la biblioteca de medios no acepta JSON. Después escribe `[foliflip book="/catalogo/book.json"]` en un bloque Shortcode. Dos páginas juntas necesitan unos 725 px: si tu tema es angosto, pon el bloque en un grupo ancho.

Para cambiar el catálogo, reemplaza esos archivos. No hay nada que destruir: el visor se va con la página. No es un editor, y no agrega el texto del libro al HTML que envía el servidor.

## Un WebView en React Native

Para apps que no pueden usar Reanimated 4, que [`@foliflip/react-native`](react-native.md) necesita. El visor de la web corre dentro de la app, sin conexión salvo para las imágenes del libro.

No es lo mismo: la página la dibuja el navegador del teléfono, que tiene que ser Chrome 102 o Safari 15.5 o posterior, y tarda un momento en empezar. **Esta receta se probó en un navegador de escritorio, no en un teléfono.**

```sh
npm install react-native-webview
npm install --save-dev foliflip esbuild
```

`viewer/viewer.ts` es lo que corre dentro del WebView:

```ts
import { createFlipBook, type Book, type FlipBookController } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import { zoom } from 'foliflip/zoom';
import 'foliflip/style.css';

let viewer: FlipBookController | undefined;
const app = (window as { ReactNativeWebView?: { postMessage(text: string): void } }).ReactNativeWebView;
const tell = (message: object) => app?.postMessage(JSON.stringify(message));

// La app la llama la primera vez y cuando cambia el libro.
Object.assign(window, {
  show(book: Book, baseUrl: string) {
    if (viewer) return viewer.update({ book, baseUrl });
    viewer = createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
      book,
      baseUrl,
      plugins: [zoom(), hotspots()],
      onPageChange: ({ pageIndex }) => tell({ type: 'page', pageIndex }),
      onHotspotTap(event) {
        if (event.hotspot.href?.startsWith('#')) return; // a otra página del libro
        event.preventDefault();
        tell({ type: 'tap', href: event.href, data: event.hotspot.data });
      },
    });
  },
});
tell({ type: 'ready' });
```

`viewer/build.mjs` lo junta en un solo texto, con sus estilos. Corre `node viewer/build.mjs` después de instalar o actualizar `foliflip`:

```js
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';

const { outputFiles } = await build({
  entryPoints: ['viewer/viewer.ts'],
  outdir: 'viewer',
  bundle: true,
  minify: true,
  write: false,
  target: ['chrome102', 'safari15.5'],
});
const [js, css] = ['.js', '.css'].map((end) => outputFiles.find((file) => file.path.endsWith(end)).text);
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>html, body, #viewer { height: 100%; margin: 0 }${css}</style><div id="viewer"></div><script>${js}</script>`;
writeFileSync('viewer/html.ts', `export const html = ${JSON.stringify(html)};\n`);
```

`Catalogue.tsx`:

```tsx
import type { Book } from 'foliflip';
import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { html } from './viewer/html';

const source = { html };

interface Props {
  book: Book;
  /** Dirección completa del JSON: las imágenes se buscan desde ahí. */
  baseUrl: string;
  onAdd(data: unknown): void;
}

export function Catalogue({ book, baseUrl, onAdd }: Props) {
  const web = useRef<WebView>(null);
  const [loads, setLoads] = useState(0);

  useEffect(() => {
    if (loads) web.current?.injectJavaScript(`show(${JSON.stringify(book)}, ${JSON.stringify(baseUrl)}); true;`);
  }, [loads, book, baseUrl]);

  return (
    <WebView
      ref={web}
      source={source}
      originWhitelist={['*']}
      scrollEnabled={false}
      style={{ flex: 1 }}
      onMessage={({ nativeEvent }) => {
        const message = JSON.parse(nativeEvent.data);
        if (message.type === 'ready') setLoads((n) => n + 1);
        if (message.type === 'tap') {
          if (message.href) Linking.openURL(message.href);
          else onAdd(message.data);
        }
      }}
    />
  );
}
```

Cuando el componente se va, el WebView cierra su página, y con ella el visor.

## Qué se probó

El 27 de diciembre de 2026, en Chromium en una computadora, con los paquetes como los recibiría npm.

| | Versión | |
|---|---|---|
| Vue, Svelte, Angular | 3.5.48, 5.63.0, 22.3 | Un botón de una página, arrastrar una esquina, más y menos páginas, y doce visores quitados a mitad de un giro: no quedaron elementos ni escuchas |
| Sin compilador | | La copia, y la dirección del CDN respondida con los mismos archivos |
| WordPress | 6.5.5, PHP 8.3 | El plugin activo y el shortcode en una página |
| WebView | 17.2.0 | Los tipos, la página sola, y el componente con un marco en lugar del WebView. **Ningún teléfono** |
