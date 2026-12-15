# TaskLancer

Track work time and generate printable invoices with currency-aware totals and payments.

## Development

Use Node.js 24 or newer (Vercel builds with 24.x) and Bun:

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
bun run build
```

Stop the dev server before building: Nuxt's development and production commands share generated files.

Type checking follows [Nuxt's TypeScript guidance](https://nuxt.com/docs/4.x/guide/concepts/typescript):
`bun run typecheck` runs `nuxt typecheck` with `vue-tsc`. TypeScript is pinned to
the 6.0 series for compatibility with the compiler API used by the current Vue
and ESLint tooling. The root `tsconfig.json` references Nuxt's generated app,
server, shared, and Node configurations.

## Invoices

Select the invoice currency before entering amounts. Currency codes identify amounts
in the form and on the printed invoice. Changing currency does not convert values.
The currency determines decimal precision; totals use integer minor units to preserve
cents. Negative line items represent discounts, and overpayments show a credit balance.

Print Invoice opens the browser's print dialog, where you can print or save as PDF.

## Agents

TaskLancer exposes its project operations to AI agents running in the browser. Agent changes go
through the same browser storage as the UI and appear immediately, with a toast naming the change.

Tools: `list_projects`, `create_project`, `add_time`, `remove_time`, `start_timer` and
`stop_timer`. Projects are addressed by name (case-insensitive) or id, and durations accept
`4h`, `1.5h`, `1h 30m`, `90m`, `45s` or `2:30`. A failed call returns `{ error }` explaining why.

- **WebMCP:** the tools are registered with [WebMCP](https://webmachinelearning.github.io/webmcp/)
  when the browser supports it (`window.toolManager`, or the earlier `document.modelContext`). In
  Chrome, enable `chrome://flags/#enable-webmcp-testing`.
- **Development:** `bun run dev` also exposes `window.tasklancer`, for browser agents and the
  console:

  ```js
  tasklancer.addTime('Pollution Reporter', '4h')
  tasklancer.call('add_time', { project: 'Pollution Reporter', duration: '4h' })
  tasklancer.tools // names, descriptions and input schemas
  ```
