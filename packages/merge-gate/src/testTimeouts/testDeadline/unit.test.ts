import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { EventEmitter } from "node:events"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import {
  deadlineExitCode,
  expiredStatus,
  killChildGroup,
  maybeInvokeCli,
  runTestDeadline,
  shouldRunCli,
} from "./main.ts"

const deadlineMain = fileURLToPath(new URL("./main.ts", import.meta.url))

class FakeChild extends EventEmitter {
  pid: number | undefined = 4242
}

test("deadline exit codes and CLI entry detection", () => {
  assert.equal(deadlineExitCode(true, 0), expiredStatus)
  assert.equal(deadlineExitCode(true, null), expiredStatus)
  assert.equal(deadlineExitCode(false, 0), 0)
  assert.equal(deadlineExitCode(false, null), 1)
  assert.equal(shouldRunCli(["node", deadlineMain], {}), true)
  assert.equal(shouldRunCli(["node", fileURLToPath(import.meta.url)], {}), false)
  assert.equal(shouldRunCli(["node", deadlineMain], { NODE_TEST_CONTEXT: "1" }), false)
  const noPid: number[] = []
  killChildGroup({ pid: undefined }, (pid) => noPid.push(pid))
  assert.deepEqual(noPid, [])
  killChildGroup({ pid: 9 }, () => { throw new Error("nope") })
  const kills: number[] = []
  killChildGroup({ pid: 12 }, (pid) => kills.push(pid))
  assert.deepEqual(kills, [-12])
})

test("runTestDeadline integrates with the real spawn helper", async () => {
  let exitCode: number | undefined
  const { child, timer } = runTestDeadline(
    ["5000", "10", "true"],
    spawn,
    (code) => {
      exitCode = code
    },
    () => undefined,
  )
  await new Promise<void>((resolve, reject) => {
    child.on("exit", () => resolve())
    child.on("error", reject)
  })
  clearTimeout(timer)
  assert.equal(exitCode, 0)
})

test("runTestDeadline exits with the child code when the deadline does not fire", async () => {
  const child = new FakeChild()
  let exitCode: number | undefined
  const { timer } = runTestDeadline(
    ["1000", "1", "node", "-e", "process.exit(0)"],
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    () => undefined,
  )
  child.emit("exit", 0)
  await new Promise((resolve) => setImmediate(resolve))
  clearTimeout(timer)
  assert.equal(exitCode, 0)
})

test("runTestDeadline keeps status 124 even when the child reports an exit code", async () => {
  const child = new FakeChild()
  let exitCode: number | undefined
  const { timer } = runTestDeadline(
    ["1", "1", "node", "-e", "1"],
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    () => undefined,
  )
  await new Promise((resolve) => setTimeout(resolve, 20))
  child.emit("exit", 7)
  await new Promise((resolve) => setImmediate(resolve))
  clearTimeout(timer)
  assert.equal(exitCode, expiredStatus)
})

test("runTestDeadline exits 124 when the deadline kills the child", async () => {
  const child = new FakeChild()
  let exitCode: number | undefined
  const kills: number[] = []
  runTestDeadline(
    ["1", "1", "node", "-e", "1"],
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    (pid) => {
      kills.push(pid)
    },
  )
  await new Promise((resolve) => setTimeout(resolve, 20))
  child.emit("exit", null)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(exitCode, expiredStatus)
  assert.ok(kills.includes(-4242))
})

test("runTestDeadline exits 1 when the child exits with a null code before the deadline", async () => {
  const child = new FakeChild()
  let exitCode: number | undefined
  const { timer } = runTestDeadline(
    ["1000", "1", "node", "-e", "1"],
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    () => undefined,
  )
  child.emit("exit", null)
  await new Promise((resolve) => setImmediate(resolve))
  clearTimeout(timer)
  assert.equal(exitCode, 1)
})

test("runTestDeadline ignores kill errors and children without a pid", async () => {
  const child = new FakeChild()
  child.pid = undefined
  let exitCode: number | undefined
  const { timer } = runTestDeadline(
    ["1000", "1", "node", "-e", "0"],
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    () => {
      throw new Error("kill refused")
    },
  )
  child.emit("exit", 0)
  await new Promise((resolve) => setImmediate(resolve))
  clearTimeout(timer)
  assert.equal(exitCode, 0)
})

test("runTestDeadline swallows kill failures while shutting down a live pid", async () => {
  const child = new FakeChild()
  child.pid = 77
  let exitCode: number | undefined
  const { timer } = runTestDeadline(
    ["1000", "1", "node", "-e", "0"],
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    () => {
      throw new Error("kill refused")
    },
  )
  child.emit("exit", 0)
  await new Promise((resolve) => setImmediate(resolve))
  clearTimeout(timer)
  assert.equal(exitCode, 0)
})

test("maybeInvokeCli runs the deadline wrapper when argv points at main", async () => {
  const child = new FakeChild()
  let exitCode: number | undefined
  assert.equal(maybeInvokeCli(
    [process.execPath, deadlineMain, "1000", "1", "node", "-e", "0"],
    {},
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    () => undefined,
  ), true)
  child.emit("exit", 0)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(exitCode, 0)
  assert.equal(maybeInvokeCli(["node", fileURLToPath(import.meta.url)], {}, spawn, () => {}, () => undefined), false)
})

test("runTestDeadline exits 1 when the child errors", async () => {
  const child = new FakeChild()
  let exitCode: number | undefined
  const { timer } = runTestDeadline(
    ["1000", "1", "missing"],
    (() => child) as unknown as typeof import("node:child_process").spawn,
    (code) => {
      exitCode = code
    },
    () => undefined,
  )
  child.emit("error", new Error("spawn failed"))
  await new Promise((resolve) => setImmediate(resolve))
  clearTimeout(timer)
  assert.equal(exitCode, 1)
})
