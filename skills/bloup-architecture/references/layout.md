# Architecture layout

The target layout. The diagrams illustrate it, and they still draw the retired shape registry (`atom-shapes.json`) and the retired structure grammar:

- [atomic-architecture.excalidraw](atomic-architecture.excalidraw) — families, locks, import arrows, guardrails, pipeline
- [atomic-structure.excalidraw](atomic-structure.excalidraw) — package, domain, atom, and the retired registry

[families.md](families.md) describes what each family is for and what belongs in it. [method.md](method.md) explains why. [checks.md](../../bloup-validation/references/checks.md) is every checked rule and its owner. The markdown wins over the diagrams if a label differs.

## Package families

Every workspace is `packages/<family>/<name>/`, except the four core packages at `packages/core/<part>/`. `packages/bca` and `packages/bca-recipes` are apex packages outside the workspaces. Family direction is enforced by `enola/constraints/dependencies.yaml` through the blocking `enola constraints` step. The recipe and bloup do not carry this table.

| Family | Path | Lock | Imports at runtime |
| --- | --- | --- | --- |
| core domain | `packages/core/domain` | open | `core/extensions` (types only) |
| core extensions | `packages/core/extensions` | reachable | nothing |
| core utils | `packages/core/utils` | open | `core/domain`, `core/extensions` |
| core usages | `packages/core/usages` | open | `core/domain`, `core/utils`, `core/extensions` |
| libs | `packages/libs/*` | open | core except usages, other libs |
| drivers | `packages/drivers/*` | locked | `core/extensions`, heavy technical npm packages |
| connectors | `packages/connectors/*` | locked | drivers, `core/extensions`, other connectors |
| injectables | `packages/injectables/*` | open | drivers, `core/domain`, `core/extensions`, `core/utils` |
| capabilities | `packages/capabilities/*` | locked | connectors, drivers, other capabilities, types from `core/domain` |
| operators | `packages/operators/*` | open | all of core, injectables, capabilities; `import type` from drivers |
| apps | `packages/apps/*` | open | libs, operators, core except usages |
| tools | `packages/tools/*` | open | core except usages, libs, other tools, guards |
| guards | `packages/guards/*` | locked | other guards, drivers, connectors, `core/extensions`; types from anywhere |

Owners for these rows are the [check table](../../bloup-validation/references/checks.md#owners).

Rules that apply to every family:

- Apps never import each other. Core imports nothing outside core.
- Nothing in the product imports tools or guards.
- Import another package only through its public barrel. Do not import another atom's `internal/`.
- **Injected types:** a port (a type a usage injects, in domain terms: `Payment`, a repository) lives in `core/domain`, in the business domain that uses it. A technical contract that only implementations see (`Batch`, `Complete`) lives in the driver that defines it. Usages never import a driver. A usage's injected types resolve to `core/domain` or `core/extensions`. The retired `usage-injections` step is replaced by the root scope's `injectionsArePorts`. Each standard injectable factory names what it satisfies (`implementation-satisfies`). A technical contract is defined as a type a driver or connector implements or exposes: drivers and connectors cannot import `core/domain`, so it can only live in the driver, and a copy of its shape in `core/domain` is reported by `domain-duplicates-driver`. A type no driver or connector uses is a port.
- **Closure rule:** locked code imports only locked code, plus `import type` from open code.
- **Reachable lock:** an atom of `core/extensions` reached at runtime by locked code is locked. Type-only changes that still compile are free.
- **Connector rule:** only capabilities and guards import connectors.
- Locked paths: `packages/drivers/**`, `packages/connectors/**`, `packages/capabilities/**`, `packages/guards/**`, plus the other entries in `protectedPaths`. Checked by the protected-path gate.

## Tree (target)

```
package.json              # workspaces and scripts
turbo.json
bloup.config.json         # locked workflow config
whitelist.json            # package policy
.dyod.json
.bloup/traits/            # recipe traits the application registers
bloup.scope.ts            # root scope
enola/constraints/dependencies.yaml
packages/
  bca/                    # core, outside the workspaces
  bca-recipes/            # recipe, outside the workspaces
  core/{domain,usages,utils,extensions}/
  libs/<name>/
  drivers/<name>/         # technical libs, no secrets
  connectors/<name>/      # drivers booted with their secrets
  injectables/<name>/
  capabilities/<name>/
  operators/<name>/
  apps/<name>/
  tools/<name>/           # typegen, e2e, helper scripts
  guards/<name>/          # workflow guards: sdlc and validate
.agents/memory/
.agents/skills/
.lumpcode/
```

`ruleset.json` files remain as data for a follow-up. The presets check that used to read them is retired.

An agent may edit product packages, e2e content under tools, `.agents/memory/` (except locked memory), and skills it created under `.agents/skills/`. Anything in `protectedPaths` of `bloup.config.json` is proposed instead. Under `.lumpcode/`, anything in a lump's `backlogItems/` and a `.md` or `.txt` file directly in a lump folder can still auto-merge; see [checks.md](../../bloup-validation/references/checks.md#protected-paths).

## Atoms and domains

An atom is one unit: one primary export plus its public types, behind a barrel (`index.ts`). Import an atom or a domain only through its `index.ts`. Never import another atom's `internal/`. No cycles.

The shape traits and the strict root scope replace the retired structure grammar. A folder atom holds when a shape trait's entry is present. A file atom holds when its name matches a file trait. The root `bloup.scope.ts` runs `strictSourceFiles`: a file under `src/` must be an atom, inside an atom, a declared entry, a declared framework file, or domain test support (`int.test.ts`, `int.test/`, `scenarios.yml`).

Atom names are identifiers named after their export. Reserved names: `index.ts`, `int.test.ts`, `int.test/`, `internal/`, `domains/`. Atoms live under `src/domains/`.

### Domain

```
src/domains/<name>/
  index.ts         # public surface: only what other code needs
  int.test.ts      # the domain trait records it; the strict scope reports it missing
  int.test/        # optional support for int.test.ts
  scenarios.yml    # scenario contract for the domain
  createUser/      # folder atoms
  user.type.ts     # file atoms
  domains/         # optional public subdomains
```

Outside code imports only the domain's `index.ts`. The domain trait holds on a folder directly under `domains/` that has `index.ts`.

### Folder atom

```
createUser/
  index.ts         # barrel: primary export + public types
  main.ts          # entry for a function atom (main.vue for a Vue component)
  typing.ts        # contracts, when the shape allows it
  unit.test.ts     # required by a logic shape
  internal/        # private helpers the parent atom imports
```

`index.ts` never exports `internal/`. Pass dependencies as arguments; do not hide them in SDK imports. A declared package entry in `src/` (for example `src/main.ts`) is wiring, not an atom: `strictSourceFiles` treats a shape entry that is a declared entry as wiring.

### File atom

No runtime logic that needs a unit test or mutation: types or literal data only.

- `*.type.ts` — the `types` trait (`executionKind: none`).
- `*.const.ts` — the `constants` trait (`executionKind: data`).

Needs logic (a guard, a constructor)? It becomes a folder atom.

### Private domain (`internal/`)

Same atom files, allowed as a folder of a shape. Only the parent atom imports it. A private atom useful elsewhere moves to a subdomain. Internal privacy and the other visibility rules are the root scope's `bondVisibility`.

### Schema atoms

A main entity is a schema folder atom inside a core domain:

```
idea/
  schema.json
  typing.ts      # generated and committed
  index.ts
```

`schema.json` is the hand-written source of truth (JSON Schema draft-07, PascalCase `title`, object root, root-level `required`, `additionalProperties: false`). Run typegen after changing an entity schema. Checked by entity typings / typegen.

### Shape traits

The recipe defines the shapes. The retired `atom-shapes.json` registry is gone. Each trait the application registers lives under `.bloup/traits/`. The root scope allow-list is `function`, `vue-component`, `schema`, `types`, `constants`, and `domain`.

| Trait | Holds on | Entry |
| --- | --- | --- |
| `function` | a folder | `main.ts`, with `index.ts` and `unit.test.ts` |
| `vue-component` | a folder | `main.vue`, with `index.ts` and `unit.test.ts` |
| `schema` | a folder | `schema.json`, with `typing.ts` and `index.ts` |
| `types` | a file | `*.type.ts` |
| `constants` | a file | `*.const.ts` |
| `domain` | a folder under `domains/` | `index.ts` |

## Allow-list outside `src/domains/`

Not atoms. Outside `src/`, a file is never an atom.

- Package root: configs, `package.json`, `ruleset.json`, README — never under `src/`
- Declared entries: `src/main.ts` and other `package.json` `exports` / `bin` entries — wiring only
- Framework folders declared by the root scope (Nuxt `packages/apps/web/app/pages`) — thin, they delegate to domain atoms
- CI/CD and infra files, assets, agent and workflow files, cross-package e2e under tools

Anything else under `src/` is refused by `strictSourceFiles` during `bloup check`.

## Capabilities

Capabilities are critical injectables under `packages/capabilities/*`. How to call and propose them is in the `bloup-capabilities` skill. Secrets are read by connectors; see that skill and the connector rule above.

## Language and packages

TypeScript. A package is allowed when it passes `whitelist.json` (age, stability, blacklist, `capabilityOnly` / connector-only names only inside locked secret-bearing packages). Checked by the package-policy gate.
