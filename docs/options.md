# Options, methods and events

These are the ones of the web. [React Native](react-native.md#props) and [Flutter](flutter.md#options) have their own tables.

The types have the same notes, so your editor shows them.

## Pages

Give a `book`, or `pageCount` with `renderPage`.

| Option | Default | |
|---|---|---|
| `book` | | The JSON of a [book](books.md) |
| `baseUrl` | The current page | Address of that JSON. Its images are relative to it |
| `pageCount` | | |
| `renderPage(pageIndex, element, { signal, goTo })` | | Fills an element. `signal` is aborted when the page goes away. `goTo(pageIndex)` turns to another page, for the links inside this one |
| `renderZoom(pageIndex, element, { signal })` | | With the zoom plugin, draws a sharper page over an enlarged one. Returns a promise |
| `pageAspectRatio` | `0.7071` | Width divided by height. A book uses the one of its first page |
| `plugins` | `[]` | `zoom()`, `hotspots()`. Only read at the start |

## Layout

| Option | Default | |
|---|---|---|
| `initialPageIndex` | `0` | Only read at the start |
| `spread` | `'auto'` | `'auto'`, `'single'` or `'double'` |
| `cover` | What the book says, or `true` | The first page stands alone |
| `direction` | What the book says, or `'ltr'` | `'rtl'` for Arabic, Hebrew or manga |
| `controls` | `true` | Buttons and page number |
| `labels` | English | [Texts](accessibility.md#what-is-up-to-you): `book`, `previous`, `next`, `zoomIn`, `zoomOut`, `retry` and `pages` |

## Movement

| Option | Default | |
|---|---|---|
| `drag` | `true` | |
| `cornerHint` | `true` | Lifts the corner a little when the mouse is near |
| `tapToTurn` | `false` | A tap turns the page. With it, a double tap does not zoom |
| `motion` | `'auto'` | `'auto'` follows the system; `'full'` or `'reduced'` |

An element with `data-no-turn` keeps the drag and the arrow keys for itself, such as a slider or a map.

## Methods

`createFlipBook` returns a `FlipBookController`:

| | |
|---|---|
| `next()`, `prev()`, `goTo(pageIndex)` | They accept `{ animate: false }` |
| `pageIndex` | The page asked for or, after a gesture, the first visible one |
| `visiblePages` | One index, or two in a pair |
| `update(options)` | Changes options and keeps the page. All but `plugins` and `initialPageIndex`, that are only read at the start |
| `destroy()` | |

## Events

| | Gets |
|---|---|
| `onPageChange` | `pageIndex`, `visiblePages` |
| `onTurnStart` | `from`, `to` |
| `onTurnEnd` | `pageIndex`, and `completed`, false when the sheet went back |
| `onHotspotTap` | `hotspot`, `pageIndex`, `href`, `preventDefault()` |
| `onError` | `error`, `pageIndex`. Without it, errors go to the console |

## Pages that fail

An empty page shows its number while its image, its PDF or the promise of `renderPage` takes long. If it fails, `onError` is called and the page has a button to try again, with the text of `labels.retry`. It asks for everything that failed. The button is under the number. If the small image or part of the page is in sight, it is at the bottom edge, and it covers what is there, also hotspots: the keyboard still gets to them.

It also tries by itself when the reader gets to that page, and when the connection comes back. With `renderPage`, to try again is to call it again with a new element.

## Styles

These variables are public. Set them on the container or above it:

| Variable | |
|---|---|
| `--ff-paper` | Color of the sheet |
| `--ff-ink` | Color of its text |
| `--ff-focus` | Ring of the focused element |

And these classes, for your own colors, borders and fonts:

| Class | |
|---|---|
| `.foliflip` | The whole viewer |
| `.ff-controls` | The bar |
| `.ff-button` | Its buttons |
| `.ff-status` | The page number |
| `.ff-hotspot` | The places to tap, also the links of a PDF |

Every other class, variable and element is internal, and can change in any version.

## Your own plugins

Not yet. `zoom()` and `hotspots()` are the only supported plugins. The types `PluginHost` and `PluginPage`, that they use inside, are experimental and can change in any version, without a notice.
