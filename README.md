# React + TypeScript + Vite

## Testing

Run `bun --bun run test` for backend and frontend unit tests and
`bun --bun run lint` for linting. For the browser regression tests, first
build without `VITE_CONVEX_URL` (and without a populated `.env.local`) using
`bun --bun run build`, then run `bun --bun run test:e2e`. The browser tests
use the production build for the missing-configuration case and a separate
Vite server with a placeholder Convex URL for configured routes; they do not
test a live backend. Install Playwright's Chromium if needed, or set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed Chromium-compatible browser.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

## Admin password

Set `ADMIN_PASSWORD` as a Convex deployment environment variable in the Convex
Dashboard (Settings → Environment Variables), or with `npx convex env set
ADMIN_PASSWORD` for the selected development deployment. Configure production
and preview deployments separately. Do not put this value in `VITE_*` variables,
client code, source control, or build-time configuration. Admin login is
disabled when the server variable is missing.

## E2E safety

The Playwright registration scenarios use the in-memory `VITE_MOCK_CONVEX`
backend on the local Vite server; they do not write to Convex or production.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
