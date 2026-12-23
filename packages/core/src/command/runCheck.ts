import { loadScopes } from "../load/loadScopes.ts"
import { loadTraits } from "../load/loadTraits.ts"
import { matchIgnored } from "../load/matchIgnored.ts"
import { scanTree } from "../load/scanTree.ts"
import { runScopePass } from "../scopes/scopePass.ts"
import { readTraitMemory } from "../traits/traitMemory.ts"
import { runTraitPass } from "../traits/traitPass.ts"

type Mode = "traits" | "scopes" | "all"

const usage = "usage: bloup check [traits|scopes|all]"

function modeOf(args: readonly string[]): Mode | undefined {
  const [command, mode = "all", ...rest] = args
  if (command !== "check" || rest.length > 0) return undefined
  return mode === "traits" || mode === "scopes" || mode === "all" ? mode : undefined
}

async function check(root: string, mode: Mode, log: (line: string) => void): Promise<number> {
  const traits = await loadTraits(root)
  const isIgnored = matchIgnored(root)
  const scanned = scanTree(root, isIgnored)
  const scopes = await loadScopes(root, scanned, traits.map((trait) => trait.name))
  if (mode !== "scopes") {
    await runTraitPass({ root, traits, scopes, scanned, isIgnored, log })
    log("Traits checked. Cache written to .bloup/.cache/traits.json.")
    if (mode === "traits") return 0
  }
  const failed = await runScopePass({ root, scopes, scanned, memory: readTraitMemory(root), log })
  return failed ? 1 : 0
}

export async function runCheck(options: { root: string; args: readonly string[]; log: (line: string) => void }): Promise<number> {
  const mode = modeOf(options.args)
  if (mode === undefined) {
    options.log(usage)
    return 1
  }
  try {
    return await check(options.root, mode, options.log)
  } catch (error) {
    options.log(error instanceof Error ? error.message : String(error))
    return 1
  }
}
