import assert from "node:assert/strict"
import { test } from "node:test"
import type { CheckTrait, ContentEntry, Json } from "@bloupdev/core"
import { callBond, createDomainTrait, domainTrait, portCallBond, renderBond, type Bond, type DomainData } from "../index.ts"
import traits from "./index.ts"

const billing = "src/domains/billing"

function child(name: string): string {
  return `${billing}/${name}`
}

function file(path: string): ContentEntry {
  return { path: { path, type: "file" }, text: "" }
}

function folder(path: string): ContentEntry {
  return { path: { path, type: "folder" } }
}

function answering(heldPaths: Record<string, readonly string[]>): CheckTrait {
  return async (name, path) => (heldPaths[name]?.includes(path) === true ? [true, {}] : undefined)
}

function checkFolder(path: string, content: ContentEntry[], checkTrait: CheckTrait = answering({})) {
  return domainTrait.check({ path: { path, type: "folder" }, content, root: "/repo", checkTrait })
}

function record(
  atoms: string[],
  files: string[],
  folders: string[],
  missing: string[] = [],
  unexpected: string[] = [],
  bonds: Bond[] = [],
): DomainData {
  return { atoms, files, folders, missing, unexpected, bonds }
}

function reported(bonds: readonly Bond[]): Json {
  return { bonds: [...bonds] } as Json
}

function holding(matches: Record<string, Record<string, Json>>): CheckTrait {
  return async (name, file) => {
    const data = matches[name]?.[file]
    return data === undefined ? undefined : [true, data]
  }
}

function domainName(name: "domain"): "domain" {
  return name
}

const ready = [file(child("index.ts")), file(child("int.test.ts"))]

test("holds on a domains folder that contains index.ts", async () => {
  const result = await checkFolder(billing, ready)
  assert.deepEqual(result, [true, record([], ["index.ts", "int.test.ts"], [])])
})

test("allows scenarios.yml without treating it as unexpected", async () => {
  const present = await checkFolder(billing, [...ready, file(child("scenarios.yml"))])
  assert.deepEqual(present, [true, record([], ["index.ts", "int.test.ts", "scenarios.yml"], [])])
})

test("rejects a folder whose parent is not domains and does not classify its children", async () => {
  const result = await checkFolder("src/billing", [
    file("src/billing/index.ts"),
    file("src/billing/helpers.ts"),
    folder("src/billing/charge"),
  ])
  assert.deepEqual(result, [false, record([], ["index.ts", "helpers.ts"], ["charge"], ["int.test.ts"]), ["folder is not directly under a domains/ folder: src/billing"]])
})

test("rejects a domains folder that has no index.ts", async () => {
  const result = await checkFolder(billing, [file(child("int.test.ts")), file(child("helpers.ts")), folder(child("charge"))])
  assert.deepEqual(result, [false, record([], ["int.test.ts", "helpers.ts"], ["charge"], ["index.ts"]), ["missing index.ts"]])
})

test("rejects a folder named domains", async () => {
  const result = await checkFolder("pkg/areas/domains", [file("pkg/areas/domains/index.ts"), file("pkg/areas/domains/int.test.ts")])
  assert.deepEqual(result, [false, record([], ["index.ts", "int.test.ts"], []), ["folder is not directly under a domains/ folder: pkg/areas/domains"]])
})

test("reports both hold failures when the folder is outside domains and has no index.ts", async () => {
  const result = await checkFolder("src/billing", [file("src/billing/helpers.ts")])
  assert.deepEqual(result, [
    false,
    record([], ["helpers.ts"], [], ["index.ts", "int.test.ts"]),
    ["folder is not directly under a domains/ folder: src/billing", "missing index.ts"],
  ])
})

test("holds on a nested domain under a domain's domains folder", async () => {
  const orders = `${billing}/domains/orders`
  const result = await checkFolder(orders, [file(`${orders}/index.ts`), file(`${orders}/int.test.ts`)])
  assert.deepEqual(result, [true, record([], ["index.ts", "int.test.ts"], [])])
})

test("holds when the parent folder is named domains outside src/domains", async () => {
  const area = "pkg/areas/domains/billing"
  const result = await checkFolder(area, [file(`${area}/index.ts`), file(`${area}/int.test.ts`)])
  assert.deepEqual(result, [true, record([], ["index.ts", "int.test.ts"], [])])
})

test("lists direct function, types, constants, and nested domain children", async () => {
  const charge = child("charge")
  const orders = `${billing}/domains/orders`
  const money = child("money.type.ts")
  const limits = child("limits.const.ts")
  const result = await checkFolder(billing, [
    ...ready,
    file(money),
    file(limits),
    folder(child("int.test")),
    folder(child("domains")),
    folder(charge),
    folder(orders),
  ], answering({
    function: [charge],
    domain: [orders],
    types: [money],
    constants: [limits],
  }))
  assert.deepEqual(result, [true, record(
    [money, limits, charge, orders],
    ["index.ts", "int.test.ts", "money.type.ts", "limits.const.ts"],
    ["int.test", "domains", "charge", "orders"],
  )])
})

test("createDomainTrait supports custom extra folder traits", async () => {
  const custom = createDomainTrait({ folderTraits: ["function", "vue-component", "schema", "domain"] })
  const charge = child("charge")
  const card = child("card")
  const price = child("price")
  const result = await custom.check({
    path: { path: billing, type: "folder" },
    content: [...ready, folder(charge), folder(card), folder(price)],
    root: "/repo",
    checkTrait: answering({ function: [charge], "vue-component": [card], schema: [price] }),
  })
  assert.deepEqual(result, [true, record(
    [charge, card, price],
    ["index.ts", "int.test.ts"],
    ["charge", "card", "price"],
  )])
})

test("reports a missing int.test.ts and still holds", async () => {
  const charge = child("charge")
  const result = await checkFolder(billing, [file(child("index.ts")), folder(charge)], answering({ function: [charge] }))
  assert.deepEqual(result, [true, record([charge], ["index.ts"], ["charge"], ["int.test.ts"])])
})

test("reports a stray helpers.ts and a non-atom folder as unexpected", async () => {
  const result = await checkFolder(billing, [...ready, file(child("helpers.ts")), folder(child("notes"))])
  assert.deepEqual(result, [true, record(
    [],
    ["index.ts", "int.test.ts", "helpers.ts"],
    ["notes"],
    [],
    ["helpers.ts", "notes"],
  )])
})

test("leaves the int.test and domains folders out of atoms when a trait would hold", async () => {
  const support = child("int.test")
  const nested = child("domains")
  const result = await checkFolder(billing, [...ready, folder(support), folder(nested)], answering({
    function: [support],
    domain: [nested],
  }))
  assert.deepEqual(result, [true, record([], ["index.ts", "int.test.ts"], ["int.test", "domains"])])
})

test("treats a child trait that does not hold as unexpected", async () => {
  const notes = child("notes")
  const checkTrait: CheckTrait = async (name, path) => (
    name === "function" && path === notes ? [false, {}, ["no main.ts"]] : undefined
  )
  const result = await checkFolder(billing, [...ready, folder(notes)], checkTrait)
  assert.deepEqual(result, [true, record([], ["index.ts", "int.test.ts"], ["notes"], [], ["notes"])])
})

test("classifies children without asking the domain trait about its own folder", async () => {
  const charge = child("charge")
  const checkTrait: CheckTrait = async (name, path) => {
    if (name === "domain" && path === billing) throw new Error("domain checked its own folder")
    return name === "function" && path === charge ? [true, {}] : undefined
  }
  const result = await checkFolder(billing, [...ready, folder(charge)], checkTrait)
  assert.deepEqual(result, [true, record([charge], ["index.ts", "int.test.ts"], ["charge"])])
})

test("declares the int.test.ts command and omits coverage and mutator", () => {
  assert.deepEqual(domainTrait.test, {
    command: "node",
    args: ["--experimental-strip-types", "--test"],
    testFile: "int.test.ts",
  })
  assert.equal(Object.hasOwn(domainTrait, "coverage"), false)
  assert.equal(Object.hasOwn(domainTrait, "mutator"), false)
  assert.equal(domainTrait.target, "folder")
})

test("registers the domain trait under its literal name", () => {
  assert.equal(domainName(domainTrait.name), "domain")
  assert.equal(traits.at(-1), domainTrait)
})

test("exposes both bonds of two direct function children, ordered by from", async () => {
  const charge = child("charge")
  const refund = child("refund")
  const chargeBond = callBond({
    from: charge,
    to: "packages/libs/zeta",
    at: { file: `${charge}/main.ts`, start: 40, end: 48 },
  })
  const refundBond = callBond({
    from: refund,
    to: "packages/libs/alpha",
    at: { file: `${refund}/main.ts`, start: 10, end: 18 },
  })
  const result = await checkFolder(billing, [...ready, folder(refund), folder(charge)], holding({
    function: {
      [refund]: reported([refundBond]),
      [charge]: reported([chargeBond]),
    },
  }))
  assert.deepEqual(result, [true, record(
    [refund, charge],
    ["index.ts", "int.test.ts"],
    ["refund", "charge"],
    [],
    [],
    [chargeBond, refundBond],
  )])
})

test("lists a bond once when two direct children report the same id", async () => {
  const charge = child("charge")
  const refund = child("refund")
  const shared = callBond({
    from: charge,
    to: "packages/libs/shared",
    at: { file: `${charge}/main.ts`, start: 3, end: 9 },
  })
  const only = callBond({
    from: charge,
    to: "packages/libs/money",
    at: { file: `${charge}/main.ts`, start: 20, end: 28 },
  })
  const result = await checkFolder(billing, [...ready, folder(charge), folder(refund)], holding({
    function: {
      [charge]: reported([shared, only]),
      [refund]: reported([shared]),
    },
  }))
  assert.deepEqual(result, [true, record(
    [charge, refund],
    ["index.ts", "int.test.ts"],
    ["charge", "refund"],
    [],
    [],
    [only, shared],
  )])
})

test("omits bonds reported by a nested domain and keeps a direct function bond", async () => {
  const charge = child("charge")
  const orders = `${billing}/domains/orders`
  const kept = callBond({
    from: charge,
    to: "packages/libs/money",
    at: { file: `${charge}/main.ts`, start: 5, end: 11 },
  })
  const nested = portCallBond({
    from: `${orders}/makeCharge`,
    to: "packages/core/domain/src/domains/billing/price.type.ts",
    member: "charge",
    at: { file: `${orders}/makeCharge/main.ts`, start: 12, end: 28 },
  })
  const result = await checkFolder(billing, [...ready, folder(charge), folder(orders)], holding({
    function: { [charge]: reported([kept]) },
    domain: { [orders]: reported([nested]) },
  }))
  assert.deepEqual(result, [true, record(
    [charge, orders],
    ["index.ts", "int.test.ts"],
    ["charge", "orders"],
    [],
    [],
    [kept],
  )])
})

test("a types child and a constants child contribute no bond", async () => {
  const charge = child("charge")
  const money = child("money.type.ts")
  const limits = child("limits.const.ts")
  const kept = callBond({
    from: charge,
    to: "packages/libs/money",
    at: { file: `${charge}/main.ts`, start: 6, end: 12 },
  })
  const result = await checkFolder(billing, [...ready, file(money), file(limits), folder(charge)], holding({
    function: { [charge]: reported([kept]) },
    types: { [money]: { bonds: [] } },
    constants: { [limits]: { bonds: [] } },
  }))
  assert.deepEqual(result, [true, record(
    [money, limits, charge],
    ["index.ts", "int.test.ts", "money.type.ts", "limits.const.ts"],
    ["charge"],
    [],
    [],
    [kept],
  )])
})

test("sorts bonds by from, then to, then file, then start", async () => {
  const alpha = child("alpha")
  const zeta = child("zeta")
  const alphaMain = `${alpha}/main.ts`
  const alphaExtra = `${alpha}/extra.ts`
  const byFile = callBond({
    from: alpha,
    to: "packages/libs/mid",
    at: { file: alphaExtra, start: 1, end: 2 },
  })
  const byStart = callBond({
    from: alpha,
    to: "packages/libs/mid",
    at: { file: alphaMain, start: 3, end: 4 },
  })
  const laterStart = callBond({
    from: alpha,
    to: "packages/libs/mid",
    at: { file: alphaMain, start: 8, end: 9 },
  })
  const byFrom = callBond({
    from: zeta,
    to: "packages/libs/early",
    at: { file: `${zeta}/main.ts`, start: 1, end: 2 },
  })
  const result = await checkFolder(billing, [...ready, folder(zeta), folder(alpha)], holding({
    function: {
      [zeta]: reported([byFrom]),
      [alpha]: reported([laterStart, byFile, byStart]),
    },
  }))
  assert.deepEqual(result, [true, record(
    [zeta, alpha],
    ["index.ts", "int.test.ts"],
    ["zeta", "alpha"],
    [],
    [],
    [byFile, byStart, laterStart, byFrom],
  )])
})

test("ignores a direct child whose bonds field is missing or not an array", async () => {
  const charge = child("charge")
  const notes = child("notes")
  const kept = callBond({
    from: charge,
    to: "packages/libs/money",
    at: { file: `${charge}/main.ts`, start: 7, end: 14 },
  })
  const result = await checkFolder(billing, [...ready, folder(charge), folder(notes)], holding({
    function: {
      [charge]: reported([kept]),
      [notes]: { bonds: "nope" },
    },
  }))
  assert.deepEqual(result, [true, record(
    [charge, notes],
    ["index.ts", "int.test.ts"],
    ["charge", "notes"],
    [],
    [],
    [kept],
  )])
})

test("keeps a direct function child's port-call to a core domain declaration", async () => {
  const charge = child("charge")
  const vote = portCallBond({
    from: charge,
    to: "packages/core/domain/src/domains/decisionRound/decisionRoundRepository.type.ts",
    member: "castVote",
    at: { file: `${charge}/main.ts`, start: 70, end: 90 },
  })
  const result = await checkFolder(billing, [...ready, folder(charge)], holding({
    function: { [charge]: reported([vote]) },
  }))
  assert.deepEqual(result, [true, record(
    [charge],
    ["index.ts", "int.test.ts"],
    ["charge"],
    [],
    [],
    [vote],
  )])
})

test("keeps bonds reported by custom folder child traits configured via createDomainTrait", async () => {
  const custom = createDomainTrait({ folderTraits: ["function", "vue-component", "schema", "domain"] })
  const card = child("card")
  const price = child("price")
  const cardBond = renderBond({
    from: card,
    to: "src/domains/billing/price",
    at: { file: `${card}/main.vue`, start: 15, end: 22 },
  })
  const priceBond = callBond({
    from: price,
    to: "packages/libs/alpha",
    at: { file: `${price}/index.ts`, start: 4, end: 8 },
  })
  const result = await custom.check({
    path: { path: billing, type: "folder" },
    content: [...ready, folder(price), folder(card)],
    root: "/repo",
    checkTrait: holding({
      "vue-component": { [card]: reported([cardBond]) },
      schema: { [price]: reported([priceBond]) },
    }),
  })
  assert.deepEqual(result, [true, record(
    [price, card],
    ["index.ts", "int.test.ts"],
    ["price", "card"],
    [],
    [],
    [cardBond, priceBond],
  )])
})

