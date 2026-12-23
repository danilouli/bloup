import fallow from "@fallow-cli/fallow-node"

const { detectDuplication } = fallow

export type CloneGroup = {
  instances: { file: string; start_line: number | null; end_line: number | null }[]
}

export async function duplicationProblems(input: {
  root: string
  base: string
  files: readonly string[]
  minLines: number
  detect?: (options: {
    root: string
    mode: "semantic"
    minLines: number
    changedSince: string
  }) => Promise<{ clone_groups: CloneGroup[] }>
}): Promise<string[]> {
  const groups = await cloneGroups(input)
  const lines: string[] = []
  for (const group of groups) {
    if (!group.instances.some((instance) => input.files.includes(instance.file))) continue
    lines.push(`duplication: ${group.instances.map(instanceLabel).join(" = ")}`)
  }
  return lines.sort()
}

async function cloneGroups(input: Parameters<typeof duplicationProblems>[0]): Promise<CloneGroup[]> {
  const options = {
    root: input.root,
    mode: "semantic" as const,
    minLines: input.minLines,
    changedSince: input.base,
  }
  if (input.detect === undefined) return (await detectDuplication(options)).clone_groups
  return (await input.detect(options)).clone_groups
}

function instanceLabel(instance: CloneGroup["instances"][number]): string {
  if (instance.start_line === null || instance.end_line === null) return instance.file
  return `${instance.file}:${instance.start_line}-${instance.end_line}`
}
