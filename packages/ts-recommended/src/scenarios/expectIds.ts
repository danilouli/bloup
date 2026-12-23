import { isRecord, objectDocument, scenarioIdPattern, scenarioIdRule } from "./document.ts"

export type ScenarioContract = { creates: string[]; updates: string[]; deletes: string[] }

const listNames = ["creates", "updates", "deletes"] as const
type ListName = (typeof listNames)[number]
type Lists = { problems: string[]; owners: Map<string, ListName[]> }

export function scenarioContract(text: string): { contract: ScenarioContract; problems: string[] } {
  const document = objectDocument(text)
  if ("problem" in document) return { contract: emptyContract(), problems: [document.problem] }
  const section = document.record.scenarios
  if (section === undefined) return { contract: emptyContract(), problems: [] }
  if (!isRecord(section)) return { contract: emptyContract(), problems: ["scenarios must be an object"] }
  return readSection(section)
}

function readSection(section: Record<string, unknown>): { contract: ScenarioContract; problems: string[] } {
  const lists: Lists = { problems: [], owners: new Map() }
  const contract = emptyContract()
  for (const name of listNames) contract[name] = readList(section[name], name, lists)
  return { contract, problems: [...lists.problems, ...overlapProblems(lists.owners)] }
}

function readList(value: unknown, name: ListName, lists: Lists): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    lists.problems.push(`scenarios.${name} must be an array`)
    return []
  }
  const within = new Set<string>()
  const ids: string[] = []
  for (let index = 0; index < value.length; index += 1) {
    const id = readEntry(value[index], { name, index, within }, lists)
    if (id !== undefined) ids.push(id)
  }
  return ids
}

function readEntry(
  item: unknown,
  place: { name: ListName; index: number; within: Set<string> },
  lists: Lists,
): string | undefined {
  if (typeof item !== "string") {
    lists.problems.push(`scenarios.${place.name}[${place.index}] must be a string`)
    return undefined
  }
  if (!scenarioIdPattern.test(item)) lists.problems.push(`scenario id "${item}" must match ${scenarioIdRule}`)
  if (place.within.has(item)) lists.problems.push(`duplicate scenario id "${item}" in ${place.name}`)
  else place.within.add(item)
  const owners = lists.owners.get(item)
  if (owners === undefined) lists.owners.set(item, [place.name])
  else if (!owners.includes(place.name)) owners.push(place.name)
  return item
}

function overlapProblems(owners: Map<string, ListName[]>): string[] {
  const problems: string[] = []
  for (const [id, names] of owners) {
    if (names.length > 1) problems.push(`scenario id "${id}" is in ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`)
  }
  return problems
}

function emptyContract(): ScenarioContract {
  return { creates: [], updates: [], deletes: [] }
}
