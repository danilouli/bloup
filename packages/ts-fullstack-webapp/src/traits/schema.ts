import { folderTrait } from "@bloupdev/ts-recommended"

export default folderTrait({
  name: "schema",
  entry: "schema.json",
  required: ["typing.ts", "index.ts"],
  files: ["schema.json", "typing.ts", "index.ts"],
  folders: ["internal", "int.test"],
  executionKind: "none",
})
