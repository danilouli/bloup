# @bloupdev/ts-fullstack-webapp

Layered fullstack TypeScript architecture recipe extending [`@bloupdev/ts-recommended`](../ts-recommended) (frontend-framework agnostic).

Provides:
- `schemaTrait` (`schema.json` + `typing.ts` + `index.ts`) and JSON-Schema entity `typegen`
- `fullstackDomainTrait` (`function`, `schema`, `domain`, `types`, `constants`)
- Layered port/adapter checks: `injectionsArePorts`, `implementationSatisfiesProblems`, `domainDuplicatesDriverProblems`
- Runtime reachability into locked code: `buildImportGraph`, `runtimeReach`, `typeOnlyChange`, `reachableProblems`, and `createReachableCriticalTrait`
- Fullstack capability & barrel ESLint preset (`@bloupdev/ts-fullstack-webapp/eslint`)

## License

MIT
