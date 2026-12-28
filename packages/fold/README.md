# @foliflip/fold

Page fold geometry, a closed-form spring and the check of a book. It is not on npm: each package that uses it carries its own copy inside, put there by its build. The Flutter version has the same in Dart, and both are checked with the numbers of [`vectors`](../../vectors).

```ts
import { fold, spring } from '@foliflip/fold';

// Sheet of 400 x 560 grabbed by its bottom right corner, with the finger at (120, 480).
const { flat, frontClip, backClip, back } = fold(400, 560, 560, 120, 480, 1);
```

The origin is the top of the spine. `frontClip` is what still lies flat, `backClip` is what is lifted, and `back` is the CSS matrix that places the back page.

`@foliflip/fold/book` checks the JSON of a book and resolves its addresses. Its functions are not worklets.
