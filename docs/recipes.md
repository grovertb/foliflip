# Recipes

[En español](es/recetas.md)

Small pieces to copy. There is no package for these frameworks, because a few lines are enough.

- [Vue](#vue)
- [Svelte](#svelte)
- [Angular](#angular)
- [A page without a bundler](#a-page-without-a-bundler)
- [WordPress](#wordpress)
- [A WebView in React Native](#a-webview-in-react-native)

> FoliFlip is not on npm yet. Until the first release, [build it from the source](../README.md#development).

For React there is [a component](../packages/react/README.md). In every recipe:

- Only the open pages and their neighbours exist. What a page must remember, such as an order, goes in the component above.
- `signal` is aborted when a page goes away. That is the moment to take down what you put in it.
- `destroy()` removes the viewer, its listeners and its pages.

## Vue

Vue 3.5 or later. Each page is a slot, so it can use your state and your components.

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

const products = ref(['Drill', 'Hammer', 'Saw', 'Pliers', 'Level', 'Tape']);
const order = ref<string[]>([]);
</script>

<template>
  <FlipBook v-slot="{ pageIndex }" :page-count="products.length">
    <h2>{{ products[pageIndex] }}</h2>
    <button @click="order.push(products[pageIndex]!)">Add</button>
  </FlipBook>
  <p>In the order: {{ order.length }}</p>
</template>
```

When `products` changes, Vue updates the open pages and `pageCount` updates the viewer.

## Svelte

Svelte 5. Each page is a snippet. It needs a second file, because a snippet has to be mounted from a component.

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

  let products = $state(['Drill', 'Hammer', 'Saw', 'Pliers', 'Level', 'Tape']);
  let order = $state<string[]>([]);
</script>

<FlipBook pageCount={products.length}>
  {#snippet children(pageIndex)}
    <h2>{products[pageIndex]}</h2>
    <button onclick={() => order.push(products[pageIndex]!)}>Add</button>
  {/snippet}
</FlipBook>
<p>In the order: {order.length}</p>
```

## Angular

Angular 20 or later. Each page is a template.

```sh
npm install foliflip
```

In `src/styles.css`:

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
        <button (click)="add(pageIndex)">Add</button>
      </ng-template>
    </app-flip-book>
    <p>In the order: {{ order().length }}</p>
  `,
})
export class App {
  readonly products = signal(['Drill', 'Hammer', 'Saw', 'Pliers', 'Level', 'Tape']);
  readonly order = signal<string[]>([]);

  add(pageIndex: number) {
    this.order.update((order) => [...order, this.products()[pageIndex]!]);
  }
}
```

When `products` changes, Angular updates the open pages and `pageCount` updates the viewer.

## A page without a bundler

Copy `foliflip.min.js` and `style.css` from the `dist` folder of the package to the folder `foliflip` of your site, and write this `index.html`:

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Catalogue</title>
<link rel="stylesheet" href="./foliflip/style.css">
<div id="viewer" style="height: 80vh"></div>
<button id="change">Another catalogue</button>
<button id="close">Close</button>
<script type="module">
  import { createFlipBook } from './foliflip/foliflip.min.js';

  const pages = (names) => ({
    pageCount: names.length,
    renderPage(pageIndex, element) {
      element.textContent = names[pageIndex];
    },
  });

  const viewer = createFlipBook(document.querySelector('#viewer'), pages(['Drill', 'Hammer', 'Saw', 'Pliers']));

  document.querySelector('#change').onclick = () => viewer.update(pages(['Brush', 'Roller']));
  document.querySelector('#close').onclick = () => viewer.destroy();
</script>
```

- Open it from a server, such as `npx serve`. A browser does not load modules from a `file://` address.
- `zoom.min.js` and `hotspots.min.js` are in the same folder. Each one is imported in the same way.
- After the first release, a CDN can take the place of your copy. Write the whole version, so that your page does not change by itself: `https://cdn.jsdelivr.net/npm/foliflip@0.9.0/dist/foliflip.min.js`, and `style.css` in the same folder.

## WordPress

A small plugin with a shortcode, for WordPress 6.5 or later where you can install your own plugins. Make a folder `foliflip-book` with `foliflip.min.js`, `hotspots.min.js` and `style.css` from the `dist` folder of the package, and these two files.

`foliflip-book.php`:

```php
<?php
/**
 * Plugin Name: FoliFlip book
 * Description: Shows a book with [foliflip book="/catalogue/book.json"].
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
    element.textContent = 'The catalogue could not be opened.';
    console.error(error);
  }
}
```

Compress the folder, install it in Plugins, and upload the [book](books.md) and its images to a folder of your site, by FTP or with the file manager of your hosting: the media library does not accept JSON. Then write `[foliflip book="/catalogue/book.json"]` in a Shortcode block. Two pages side by side need about 725 px: put the block in a wide group if your theme is narrow.

To change the catalogue, replace those files. There is nothing to destroy: the viewer goes away with the page. It is not an editor, and it does not add the text of the book to the HTML that the server sends.

## A WebView in React Native

For apps that cannot use Reanimated 4, which [`@foliflip/react-native`](react-native.md) needs. The viewer of the web runs inside the app, without a connection except for the images of the book.

It is not the same: the page is drawn by the browser of the phone, which has to be Chrome 102 or Safari 15.5 or later, and it takes a moment to start. **This recipe was tried in a desktop browser, not on a phone.**

```sh
npm install react-native-webview
npm install --save-dev foliflip esbuild
```

`viewer/viewer.ts` is what runs inside the WebView:

```ts
import { createFlipBook, type Book, type FlipBookController } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import { zoom } from 'foliflip/zoom';
import 'foliflip/style.css';

let viewer: FlipBookController | undefined;
const app = (window as { ReactNativeWebView?: { postMessage(text: string): void } }).ReactNativeWebView;
const tell = (message: object) => app?.postMessage(JSON.stringify(message));

// The app calls it, the first time and when the book changes.
Object.assign(window, {
  show(book: Book, baseUrl: string) {
    if (viewer) return viewer.update({ book, baseUrl });
    viewer = createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
      book,
      baseUrl,
      plugins: [zoom(), hotspots()],
      onPageChange: ({ pageIndex }) => tell({ type: 'page', pageIndex }),
      onHotspotTap(event) {
        if (event.hotspot.href?.startsWith('#')) return; // to another page of the book
        event.preventDefault();
        tell({ type: 'tap', href: event.href, data: event.hotspot.data });
      },
    });
  },
});
tell({ type: 'ready' });
```

`viewer/build.mjs` puts it in one text, with its styles. Run `node viewer/build.mjs` after installing or updating `foliflip`:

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
  /** Complete address of the JSON: the images are relative to it. */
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

When the component goes away, the WebView closes its page and the viewer with it.

## What was tried

On 27 December 2026, in Chromium on a computer, with the packages as npm would get them.

| | Version | |
|---|---|---|
| Vue, Svelte, Angular | 3.5.48, 5.63.0, 22.3 | A button on a page, a corner dragged, more and fewer pages, and twelve viewers removed in the middle of a turn: no elements or listeners were left |
| Without a bundler | | The copy, and the address of the CDN answered with the same files |
| WordPress | 6.5.5, PHP 8.3 | The plugin active and the shortcode in a page |
| WebView | 17.2.0 | The types, the page alone, and the component with a frame in the place of the WebView. **No phone** |
