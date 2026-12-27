[Español](README.es.md)

# FoliFlip

Page-flip viewer for the web. Pages can be images or live HTML, with working links and buttons.

![A page of a tool catalogue lifts from its corner, folds and turns](docs/assets/demo.gif)

> Not on npm yet. Until the first release, [build it from the source](#development).

```sh
npm install foliflip
```

```html
<div id="book" style="height: 80vh"></div>
```

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

createFlipBook(document.getElementById('book')!, {
  pageCount: 8,
  renderPage(pageIndex, element) {
    element.innerHTML = `<h2>Page ${pageIndex + 1}</h2><button>Buy</button>`;
  },
});
```

The container needs its own height. For pages made of images, with places to tap, describe them in [a JSON file](docs/books.md).

**[Documentation](docs/README.md)** · **[Vue, Svelte, Angular and WordPress](docs/recipes.md)** · **Coming from [page-flip](docs/migrate-from-page-flip.md) or [react-pageflip](docs/migrate-from-react-pageflip.md)?**

**Not included:** curved paper, hard covers, sound.

**Tested on:** Xiaomi 11 Ultra, Android 13, Chrome 159, with TalkBack, and iPhone 14 Pro, Safari, only turning pages. December 2026. The React Native and Flutter versions, on two Android phones, at 60 and 120 Hz, and on no iPhone yet.

## Packages

| Package | What it is | Weight |
|---|---|---:|
| [`foliflip`](packages/web/README.md) | The viewer, no framework. `foliflip/zoom` and `foliflip/hotspots` are optional | 9.1 kB, zoom 3.3, hotspots 0.7 |
| [`@foliflip/react`](packages/react/README.md) | React component, with server rendering | 2 kB |
| [`@foliflip/pdf`](packages/pdf/README.md) | Opens a PDF in the browser, without uploading it | 3.4 kB, and PDF.js when a file is opened |
| [`@foliflip/react-native`](packages/react-native/README.md) | React Native component. Early version, without PDF. [Guide](docs/react-native.md) | 9.9 kB |
| [`foliflip` for Flutter](packages/flutter/README.md) | Flutter widget. Early version, without PDF. [Guide](docs/flutter.md) | |
| [`@foliflip/fold`](packages/fold/README.md) | Only the geometry and the spring | 0.8 kB |

Compressed with gzip. Made for Chrome 102, Safari 15.5 and Firefox 112 or later; for PDF files, Chrome 125, Safari 18 and Firefox 126. The automatic tests run in current versions of the three.

Tried with TalkBack, not yet with VoiceOver. Everything works with a keyboard: [accessibility](docs/accessibility.md).

## When to choose another library

- [page-flip](https://github.com/Nodlik/StPageFlip) or [OpenPageFlip](https://github.com/benhonda/openpageflip), for hard covers.
- [grabfold](https://github.com/JavocSoft/grabfold), for sound and thumbnails.
- [LeafThrough](https://github.com/dmtrbrl/leafthrough), for curved paper in 3D.

## Development

```sh
pnpm install
pnpm build
pnpm dev       # example at http://localhost:4320; add --lan to open it from a phone
```

The rest is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Thanks

To [StPageFlip](https://github.com/Nodlik/StPageFlip) by Oleg Litovski, which inspired this project. FoliFlip does not use its code.

## License

MIT © Grover Trujillo Benites and contributors
