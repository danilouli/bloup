import { parse } from "yaml"

export const scenarioIdRule = "^[a-z][a-z0-9-]*$"
export const scenarioIdPattern = new RegExp(scenarioIdRule)

export function objectDocument(text: string): { record: Record<string, unknown> } | { problem: string } {
  let value: unknown
  try {
    value = parse(text)
  } catch (error) {
    return { problem: `invalid YAML: ${errorText(error)}` }
  }
  if (!isRecord(value)) return { problem: "root must be an object" }
  return { record: value }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function errorText(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error"
  const line = error.message.split("\n")[0]
  return line === undefined || line.length === 0 ? "unknown error" : line
}
