# Contributing

Open an issue before a large change. Weight comes first: the budgets are in `package.json`, and a feature that few need goes in a plugin.

```sh
pnpm install
pnpm build
pnpm exec playwright install chromium
```

Before a pull request:

```sh
pnpm typecheck
pnpm test             # geometry and books
pnpm test:browser     # viewer, zoom, PDF, React and accessibility
pnpm size
pnpm check:docs       # compiles the examples of the documentation
pnpm check:packages   # installs the packages in an empty project
pnpm changeset        # a line for the list of changes
```

- For the packages of Flutter: `dart format .`, `flutter analyze` and `flutter test`, in `packages/flutter` and in `packages/flutter_pdf`.
- To see the ones of React Native in an app: `node scripts/try-react-native.mjs`, with `--pdf` for the one that opens a PDF.
- Try what moves on a real phone. An emulator says nothing about smoothness.
- `vectors/` holds the numbers that every platform must give. Run `pnpm vectors` only when the geometry changes on purpose.
- Do not copy code from other libraries, also when their license allows it.

Be kind. Who insults or harasses is blocked.

Your contribution is under the [MIT license](LICENSE).
