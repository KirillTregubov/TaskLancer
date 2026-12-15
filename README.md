# TaskLancer

Track work time and generate printable invoices with currency-aware totals and payments.

## Development

Use Node.js 26.x (what Vercel builds with) and Bun:

```sh
bun install --frozen-lockfile
bun run dev
```

Open the URL printed by Nuxt. To use a specific port, run `bun run dev --port 3018`.

## Checks

```sh
bun test
bun run typecheck
bunx eslint .
bunx oxfmt --check .
bun run build
```

Stop the dev server before building: Nuxt's development and production commands share generated files.

`bun run build` checks types before running `nuxt generate` to prerender static files. All data lives in
browser storage, so there is nothing to render on a server, and Vercel serves the site from its CDN
with no server function. `bun run preview` serves the generated site locally.

Type checking follows [Nuxt's TypeScript guidance](https://nuxt.com/docs/4.x/guide/concepts/typescript):
`bun run typecheck` runs `nuxt typecheck` with `vue-tsc`. TypeScript is pinned to
the 6.0 series for compatibility with the compiler API used by the current Vue
and ESLint tooling. The root `tsconfig.json` references Nuxt's generated app,
server, shared, and Node configurations, plus a separate project for Bun tests.

Run `bun run lint` to apply ESLint fixes, including Nuxt config key ordering.
Run `bun run format` to format with Oxfmt and sort imports, Tailwind classes,
and package metadata.

## Invoices

Select the invoice currency before entering amounts. Currency codes identify amounts
in the form and on the printed invoice. Changing currency does not convert values.
The currency determines decimal precision; totals use integer minor units to preserve
cents. Negative line items represent discounts, and overpayments show a credit balance.

Print Invoice opens the browser's print dialog, where you can print or save as PDF.

## Agents

TaskLancer offers its project operations to AI agents in the browser as
[WebMCP](https://webmachinelearning.github.io/webmcp/) tools, using Nuxt's experimental
`webmcp` support. Agent changes go through the same browser storage as the UI and appear
immediately, with a toast naming the change.

- `list_projects` and `create_project` act on the app.
- `add_time`, `remove_time`, `start_timer` and `stop_timer` act on one project, passed as
  `target`. Agents get the projects on screen from Nuxt's `list_targets` tool.
- Durations accept `4h`, `1.5h`, `1h 30m`, `90m`, `45s` or `2:30`. A failed call returns an error
  result explaining why.

The tools are registered in `useProjectAgentTools`, and nothing registers in browsers without
WebMCP. In Chrome, enable `chrome://flags/#enable-webmcp-testing`. During `bun run dev`, Nuxt
writes the registered tools to `.nuxt/webmcp/schema.json`, and `window.tasklancer` exposes the
same operations for the console, addressed by project name or id:

```js
tasklancer.addTime('Pollution Reporter', '4h')
tasklancer.list()
```
