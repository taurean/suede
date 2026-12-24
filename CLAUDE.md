# CLAUDE.md

## Commands

- Run tools as `node_modules/.bin/<tool>`, the form `suede.json` and CI use, so a local run
  matches theirs.
- `pnpm install`, `add` and `remove` in a worktree need
  `--config.offline=true --config.store-dir=<store>`, where `<store>` is the `storeDir` line
  of `node_modules/.modules.yaml`. Without them pnpm fails with `ERR_PNPM_UNEXPECTED_STORE`.
- Run `node_modules/.bin/wrangler types` before `svelte-check` or `vite build`. It writes
  the gitignored `worker-configuration.d.ts`, which `tsconfig.json` lists in `types`.
- `db:*` scripts need `.env`, copied from `.env.example` and filled with Cloudflare D1
  credentials. They act on the real database, so never run them in CI or to verify a change.

## Tests

- `*.svelte.test.ts` files run in the `client` Vitest project, in headless Chromium.
  In the agent sandbox Chromium launches only with `--single-process`, and Vitest cannot open a
  page in it then, so `test_all` runs that project only when `CI=true`, which GitHub and Tangled
  both set. CI is where component tests pass or fail.
- Other `*.test.ts` files run in the `server` project. It has no tests yet, which is why
  its commands pass `--passWithNoTests`.
- `vite dev` and Vitest in a worktree under `.claude/worktrees/` fail with `Tsconfig not found`
  when the main checkout has no `node_modules`: rolldown reads the main checkout's `tsconfig.json`,
  whose `$app/tsconfig` only exists after `svelte-kit sync` there. `pnpm install` in the main
  checkout runs that sync through `prepare`.

## Deliberate choices

- `bits-ui` is a dependency with no importer yet. It stays for the interactive components
  to come; do not remove it as unused.
- `src/lib/styles/port-to-suede-css.css` holds tokens that belong in `@taurean/suede-css`
  and are not there yet. `src/app.css` imports it and the components use its tokens.
