# @foliflip/fold

Page fold geometry and a closed-form spring. Pure functions, no dependencies, under 1 kB. `fold` and `spring` carry their own `'worklet'` directive, so Reanimated can run them on the UI thread.

```sh
npm install @foliflip/fold
```

```ts
import { fold, spring } from '@foliflip/fold';

// Sheet of 400 x 560 grabbed by its bottom right corner, with the finger at (120, 480).
const { flat, frontClip, backClip, back } = fold(400, 560, 560, 120, 480, 1);
```

The origin is the top of the spine. `frontClip` is what still lies flat, `backClip` is what is lifted, and `back` is the CSS matrix that places the back page.

`@foliflip/fold/book` checks the JSON of a book and resolves its addresses. Its functions are not worklets.
