import type {
  GuardCheck,
  GuardCheckResult,
  GuardChecksOutcome,
  GuardContext,
} from "./typing.ts"

export type {
  GuardCheck,
  GuardCheckResult,
  GuardChecksOutcome,
  GuardContext,
  GuardStage,
} from "./typing.ts"

function duplicateProblems(architecture: readonly GuardCheck[], project: readonly GuardCheck[]): string[] {
  const architectureNames = new Set(architecture.map((check) => check.name))
  const seen = new Set<string>()
  const problems: string[] = []
  for (const check of project) {
    if (!architectureNames.has(check.name) || seen.has(check.name)) continue
    seen.add(check.name)
    problems.push(`duplicate guard check ${check.name}`)
  }
  return problems
}

function applies(check: GuardCheck, stage: GuardContext["stage"]): boolean {
  return check.stages.includes(stage)
}

async function runOne(check: GuardCheck, context: GuardContext): Promise<GuardCheckResult> {
  const problems = await check.run(context)
  const advisory = check.advisory === true
  return { name: check.name, problems, advisory, failed: problems.length > 0 && !advisory }
}

export async function runGuardChecks(
  architecture: readonly GuardCheck[],
  project: readonly GuardCheck[],
  context: GuardContext,
): Promise<GuardChecksOutcome> {
  const problems = duplicateProblems(architecture, project)
  if (problems.length > 0) {
    return { ok: false, results: [], failed: 0, problems }
  }
  const ordered = [
    ...architecture.filter((check) => applies(check, context.stage)),
    ...project.filter((check) => applies(check, context.stage)),
  ]
  const results: GuardCheckResult[] = []
  for (const check of ordered) {
    results.push(await runOne(check, context))
  }
  return {
    ok: true,
    results,
    failed: results.filter((result) => result.failed).length,
    problems: [],
  }
}
