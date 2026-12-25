# Site

The page of FoliFlip, the demo that opens a PDF and the documentation. The documentation is made from `docs/` and the READMEs of the packages, so change it there.

```sh
pnpm build                      # the packages and the site, in apps/site/dist
node apps/site/server.mjs       # http://localhost:4330; add --lan to open it from a phone
```

- `src/text.mjs` has every text, in English and Spanish.
- `SITE_URL` changes the address used in links for search engines. Default: `https://foliflip.com`.
- `public/_headers` only lets the page connect to its own address, so a PDF cannot be sent anywhere else.

The shop of the sample catalogue is made up, and its photographs were made for it.

The typeface is Familjen Grotesk, under the [SIL Open Font License](public/fonts/OFL.txt), not MIT.
