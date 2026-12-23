# expect.yml format

```yaml
desc: "Extract acquireLock so setup and teardown share one release callback."
files:
  src/lock.ts:
    desc: "New helper: acquire and release the path lock."
    "-": 0
    "+": 40
    symbols:
      acquireLock: create
      releaseLock: create
  src/run.ts:
    desc: "Call acquireLock. Drop the inlined lock block."
    "-": 12
    "+": 8
    symbols:
      run: update
```

| Field | Required | Rule |
| --- | --- | --- |
| `desc` | yes | One sentence: the whole-slice intent, not a file dump. |
| `files` | yes | Repo-relative paths that should move. The keys are the expect. |
| `files.*.desc` | yes | What this file should do in the change. |
| `files.*."-"` / `"+"` | no | Expected size, not a budget or a pass/fail. Prefer including them. Quote both keys. |
| `files.*.symbols` | no | Not exhaustive: only names already cared about. Values: `create`, `update`, `delete`. Omit an empty map. |

`expect-tests.yml` uses the same shape for test files; its `desc` fields name observable scenarios.

The file lives beside the work it describes, usually the ticket's `desc.yml`.
