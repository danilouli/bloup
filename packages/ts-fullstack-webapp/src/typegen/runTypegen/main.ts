import { syncEntityTypings } from "../syncEntityTypings/index.ts"
import type { SyncEntityTypingsResult } from "../syncEntityTypings/typing.ts"
import type { RunTypegen } from "./typing.ts"

function reportSync(input: {
  result: SyncEntityTypingsResult
  check: boolean
  log: (message: string) => void
  error: (message: string) => void
}): number {
  if (input.result.stale.length > 0) {
    input.error(`Generated entity types are stale. Run npm run typegen.\n${input.result.stale.join("\n")}`)
    return 1
  }
  input.log(input.check
    ? `Entity types are up to date (${input.result.checked} schema(s)).`
    : `Entity types are up to date (${input.result.checked} schema(s), ${input.result.written.length} written).`)
  return 0
}

export const runTypegen: RunTypegen = async (input) => {
  const { args, domainsRoot, log, error } = input
  const check = args.includes("--check")
  if (args.some((arg) => arg !== "--check")) {
    error("Usage: npm run typegen [-- --check]")
    return 4
  }
  try {
    return reportSync({
      result: await (input.sync ?? syncEntityTypings)({ domainsRoot, check }),
      check,
      log,
      error,
    })
  } catch (caught) {
    error(caught instanceof Error ? caught.message : String(caught))
    return 1
  }
}
