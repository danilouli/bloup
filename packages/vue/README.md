# @bloupdev/vue

Composable Vue and Pinia verification pack for [`@bloupdev/core`](../core) and [`@bloupdev/ts-recommended`](../ts-recommended).

Provides:
- `vueComponentTrait` (`main.vue`) and `vueFunctionTrait` (adds Pinia `storeBonds` to `functionTrait`)
- `vueBonds` (`render`, `listen`), `storeBonds` (`use*` / `storeToRefs`), `vuePortBondsInText`
- `vueBondVisibility` (unimported rendered PascalCase tags, global `app.component(` registration, Pinia store passing & dynamic keys)
- `vueMutants`, `runIntegrationVue`, `installVueBondRecorder`, `vueScriptExtractor`, `vueCompiles`

## License

MIT
