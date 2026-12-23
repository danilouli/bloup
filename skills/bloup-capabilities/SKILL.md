---
name: bloup-capabilities
description: Works with Bloup capabilities that hold secrets or critical ceilings, including locked payment, cloud, auth, and llm calls. Use when calling checkout, requireUser, putObject, or complete, adding a secret, raising a ceiling, or proposing a capability change.
---

# Bloup capabilities

A **capability** is a critical injectable: it holds a secret or caps a critical behavior (payment, auth, LLM, database). Capabilities live under `packages/capabilities/*` with the `capability` preset. Every change is human-reviewed: no auto-merge.

Anything that needs a secret is a capability (or the connector that boots the client), never an open lib, injectable, or app. There is no `libs/stripe`: the provider call, its token, and its session live behind connectors and capabilities. Agents cannot read or add vault secrets, so a provider integration lands only through a capability proposal and a human accept.

How families relate is in [layout.md](../bloup-architecture/references/layout.md) and [method.md](../bloup-architecture/references/method.md#critical-injectables). Checked by the `capability` preset and by `presets` / `closure` / `connector`.

## Connectors and drivers

**Drivers** (`packages/drivers/*`) are technical libraries: HTTP, cache, retries, parsers, SDK wrappers. They can do I/O. They never hold a secret.

**Connectors** (`packages/connectors/*`) are drivers booted with their secrets: a database client with URL and token, an OAuth client with client id and secret, an LLM client with its API key. Capabilities import connectors (and drivers) to implement a domain type. Only capabilities and guards import connectors. Checked by `connector`.

Do not stub a provider SDK outside capabilities and their connectors. Do not take the secret-bearing client as an argument from product code. Do not log the key.

## Secrets

Secrets live in a gitignored JSON file **grouped by connector**, never in the machine environment. The secrets loader lives with the connectors. Only other connectors and the app boot preload import it. In production, CI writes the file from the vault; the workflow does not call the provider.

```json
{
  "db": { "DATABASE_URL": "file:bloup.db", "DATABASE_TOKEN": "" },
  "github": { "CLIENT_ID": "", "CLIENT_SECRET": "", "LOOP_MASTER_ID": "" },
  "deepseek": { "API_KEY": "" }
}
```

An empty string is missing: the capability or connector refuses with its locked error. A local database may keep a `file:` URL. The example file lists every name. The path override env var (when set) points at another absolute path for the file; it does not hold secret values. Checked by the connector preset, reserved-literal product rules, and `connector`.

Every app starts with the runtime boot preload (`node --import` of the connectors' boot entry). Before any app code runs, the preload reads the file, runs SES `lockdown()`, and pins `fetch` / `Headers` / `Request` / `Response`.

Inside locked code, read a secret through the connectors' secret API and call the network with the locked globals from the same package. In tests, use the testing export of that package to set secrets and stub the network. Only test files may import the testing export. Pull-request validation does not take the `production` environment; the vault workflow on `main` / `workflow_dispatch` writes the file and deletes it in the same job.

## What a capability may import

A capability imports connectors, drivers, other capabilities, and **types** from `core/domain` (`import type`, or `type` on each binding). It does not import open libs, operators, apps, tools, or value imports from core usages / utils beyond what the preset allows. An open injectable maps a domain value onto primitives; it still does not import a connector or a capability. Operators take the real functions from capabilities and pass them in. Checked by the `capability` / `injectable` presets and by `connector`.

This is software isolation inside one process. The known residual risk is third-party package code in `node_modules`, which the rules do not inspect.

## Locked calls

| Call | Starting state |
| --- | --- |
| `checkout(priceId)` | Catalog empty. Throws `PaymentLockedError`. An enabled Price still throws: Stripe checkout is not connected. `reserveCharge` keeps one charge per user per Price. |
| `requireUser()` | No bound session. Throws `AuthUnauthenticatedError`. |
| `putObject()` | Throws `CloudLockedError`. |
| `complete()` | Missing LLM secret. Throws `LlmLockedError`. |

Session state goes through the database capability's `batch` surface so it survives a restart and several instances. Payment's Price catalog and charge ledger are still in memory. `putObject` stays locked.

## Database

`batch` is the write path for SQL from capabilities. It throws when the database connector's secrets are missing. A read-only surface accepts only `SELECT` / read-only `WITH`. Product code and scripts take `batch` as an argument; they do not import a capability's protected barrel. The `capability` preset allows that barrel between capabilities. Product presets refuse it. Checked by `protectedCapabilityImport` in the presets.

## Auth

`withSession` binds the request. An absent or empty token binds anonymous without a query. Any other token is looked up by its SHA-256 hash; a missing or expired row binds anonymous. `requireUser()` returns the bound account or throws. `revokeSession` deletes that session row and clears the binding. GitHub login throws when the OAuth connector's client id or secret is missing. `loopMaster` is true only when the GitHub account id equals the configured loop-master id. Do not call a loop-master MCP.

## Payment

`checkout` takes a Price id only.

- No amount, `price_data`, quantity, coupon, customer id, or idempotency key.
- Quantity is 1. The Price must already be active and have a fixed `unit_amount`.
- The user comes from `requireUser()`.
- One success per user per Price. `reserveCharge` enforces it.
- The idempotency key is derived from the user and the Price. It has no nonce.

## Proposing an update

Write the diff under `packages/capabilities/` (and connectors / drivers when the ticket needs them) and `CAPABILITIES_DEMANDS.md` in the ticket folder. The Lump writes the pull request description; this file is how the maintainer learns what you need:

```markdown
## Why
The intent or ticket the change serves.

## What changes
Operations, ceilings, tables, or Prices added or changed, and what stays locked.

## Secrets
| Capability / connector | Name | What it is | Where the maintainer gets it |
| --- | --- | --- | --- |
| github | CLIENT_ID | GitHub OAuth app client id | GitHub → Settings → Developer settings → OAuth Apps |
```

Write "None" under Secrets when nothing new is needed. Validation refuses a change under capabilities without the three sections; CI posts the file on the pull request when it labels it `needs-accept`. CI blocks the merge. Stop. Do not try to reach the maintainer another way, such as an MCP. Checked by `capability demands`.

A new secret is a name in the committed example and writer mapping; the value lives only in the vault. Add the name under its connector group with an empty string. Map vault names carefully: GitHub Actions secret names cannot start with `GITHUB_`. An empty vault secret stays an empty string, and the capability stays locked until that value is set.

Do not merge it. Do not stub Stripe, Cloudflare, or the LLM in an open package. Do not widen a locked call to accept a raw number so the feature can proceed.

Accept creates a Stripe Product and Price, or raises a ceiling, or enables an operation that already exists. Choosing among ceilings that are already accepted can auto-merge.
