# Bloup

Hard deterministic architecture verification for codebases built around **atoms**, **traits**, **scopes**, and **trait-driven merge gates**.

## Packages

| Package | Role |
| --- | --- |
| [`@bloupdev/core`](packages/core) *(CLI: `bloup`)* | Language-agnostic runner: atoms, traits, scopes, `.bloupignore`, `.bloup/.cache/traits.json` |
| [`@bloupdev/ts-recommended`](packages/ts-recommended) *(CLI: `bloup-ts`)* | Pure TypeScript recipe: `function`, `types`, `constants`, `domain`, bonds, quality, scenarios, integration, mutation, npm package policy adapter, base ESLint |
| [`@bloupdev/vue`](packages/vue) | Composable Vue & Pinia pack: `vue-component`, `vueBonds`, Pinia `storeBonds`, `vueBondVisibility`, `vueMutants`, `runIntegrationVue` |
| [`@bloupdev/ts-fullstack-webapp`](packages/ts-fullstack-webapp) | Layered fullstack TypeScript (frontend-agnostic): `schema` + `typegen`, `injectionsArePorts`, `implementationSatisfies`, `domainDuplicatesDriver`, `reachable-critical`, capability ESLint preset |
| [`@bloupdev/ts-fullstack-webapp-nuxt`](packages/ts-fullstack-webapp-nuxt) *(CLI: `bloup-nuxt`)* | Thin Nuxt + Vue preset composing `@bloupdev/ts-fullstack-webapp` and `@bloupdev/vue` |
| [`@bloupdev/merge-gate`](packages/merge-gate) | Trait-driven auto-merge gate (`critical` trait), language-agnostic package policy engine, PR stage runner, test-first & test-lock checks |

## Requirements

- Node.js `>=22.18.0`

## Development

```bash
npm install
npm run build
npm run typecheck
npm test
```

## Publishing

```bash
npm run publish:dry-run
npm run publish:packages
```

`scripts/publish.mjs` builds all 6 packages in dependency order, skips versions already published on npm, and publishes the rest with `--access public`.

## License

MIT
