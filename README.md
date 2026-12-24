<img width="400px" alt="suede logo" src="./static/suede-padding.png" />

# suede-template

A SvelteKit starter for full-stack apps on Cloudflare.

## Stack

| Concern         | Choice                                                                           |
| --------------- | -------------------------------------------------------------------------------- |
| Framework       | SvelteKit (Svelte 5)                                                             |
| Hosting         | Cloudflare Workers, through `@sveltejs/adapter-cloudflare` and `wrangler`        |
| Database        | Cloudflare D1 through Drizzle ORM                                                |
| Tests           | Vitest: browser tests in headless Chromium through Playwright                    |
| Styling and UI  | [@taurean/suede-css](https://www.npmjs.com/package/@taurean/suede-css) + Bits UI |
| Package manager | pnpm 10.6.0                                                                      |

## Getting started

```bash
pnpm install
pnpm dev
```

The dev server prints its URL, `http://localhost:5173` by default.

## Commands

| Command            | What it does                                                    |
| ------------------ | --------------------------------------------------------------- |
| `pnpm dev`         | Vite dev server                                                 |
| `pnpm build`       | Generate Worker types, then build to `.svelte-kit/cloudflare/`  |
| `pnpm preview`     | Serve the built Worker locally with `wrangler dev` on port 4173 |
| `pnpm check`       | Generate Worker types, then type-check with `svelte-check`      |
| `pnpm lint`        | Prettier check, then ESLint                                     |
| `pnpm format`      | Prettier write                                                  |
| `pnpm test`        | Vitest, single run                                              |
| `pnpm gen`         | Generate `worker-configuration.d.ts` from `wrangler.jsonc`      |
| `pnpm db:check`    | Check that the D1 variables in `.env` are set                   |
| `pnpm db:push`     | Push the Drizzle schema to D1                                   |
| `pnpm db:generate` | Generate SQL migrations from the schema                         |
| `pnpm db:migrate`  | Apply migrations to D1                                          |
| `pnpm db:studio`   | Open Drizzle Studio                                             |

`worker-configuration.d.ts` is generated and gitignored. `build` and `check` create it; run
`pnpm gen` before anything else that type-checks.

## Annotate

In `pnpm dev`, a toolbar in the corner of every page lets you point at elements, write a note on
each, and copy the notes as markdown that tells a coding agent where each element's code is. To
know that, a Vite plugin adds a `data-source` attribute to every element in `src/`, in dev only.
Nothing of either ships in a build.

Press **Alt+Shift+A** or the Annotate button to turn it on and off. While it is on, click an
element, or move with the arrow keys and press Enter. Notes last until you close the tab.

To remove it, delete everything in `src/lib/dev/` except `docs/`, the `onMount` block in
`src/routes/+layout.svelte`, and `annotateSource()` and its import in `vite.config.ts`.

## Docs

`pnpm dev` also prints a Docs URL, `http://localhost:5173/dev/docs` by default. It documents
every component, function, type and constant that `src/lib` exports, read from the source: types,
JSDoc, `@component` comments and props. A new export appears by itself, and an open page follows
each save. Nothing of it ships in a build.

To show a component live on its page, add `Name.example.svelte` beside `Name.svelte`: a component
that uses it, such as `src/lib/components/ui/SuedeButton.example.svelte`. Examples run outside
SvelteKit, so `$app/state` is empty in them.

To remove it, delete `src/lib/dev/docs/`, every `*.example.svelte`, and `devDocs()` and its import
in `vite.config.ts`.

## D1 setup

The template has no database yet. To add one:

1. Create a D1 database with `wrangler d1 create <name>`, and add the binding it prints to
   `wrangler.jsonc`.
2. Copy `.env.example` to `.env` and fill in `CLOUDFLARE_ACCOUNT_ID`,
   `CLOUDFLARE_DATABASE_ID` and `CLOUDFLARE_D1_TOKEN`. The token needs D1 edit permission.
3. Write the schema in `src/lib/server/db/schema.ts`, the path `drizzle.config.ts` reads.
4. Run `pnpm db:push`, or `pnpm db:generate` and then `pnpm db:migrate`.

Every `db:*` script except `db:studio` runs `scripts/db-check.js` first, which names any
missing variable and exits before Drizzle runs.

## Tests

Component tests are `*.svelte.test.ts` files beside their component, and run in headless
Chromium. Install it once with `node_modules/.bin/playwright install chromium`. Other
`*.test.ts` files run in Node.
