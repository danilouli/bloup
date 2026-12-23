# @bloupdev/core

Language-agnostic architecture verification engine built around **atoms**, **traits**, and **scopes**.

## Requirements

- Node.js `>=22.18.0`

## Install

```bash
npm install -D @bloupdev/core
```

## CLI

- `bloup check` / `bloup check all` — runs the trait pass, writes `.bloup/.cache/traits.json`, then runs the scope pass.
- `bloup check traits` — runs the trait pass only and writes `.bloup/.cache/traits.json`.
- `bloup check scopes` — runs the scope pass only against the existing cache.

## License

MIT
