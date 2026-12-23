import { spawn } from "node:child_process"
import { realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"

const modulePath = fileURLToPath(import.meta.url)

/** Usage: testDeadline.ts <deadline-ms> <cpu-seconds> <command...>. Exits 124 when the deadline killed the command. */
export const expiredStatus = 124

export function deadlineExitCode(expired: boolean, code: number | null | undefined): number {
  return expired ? expiredStatus : code ?? 1
}

export function shouldRunCli(argv: readonly string[], env: NodeJS.ProcessEnv): boolean {
  const invokedAsCli = argv[1] !== undefined
    && realpathSync(argv[1]) === realpathSync(modulePath)
  return env.NODE_TEST_CONTEXT === undefined && invokedAsCli
}

export function killChildGroup(
  child: { pid?: number },
  killImpl: (pid: number, signal: NodeJS.Signals) => void,
): void {
  if (child.pid === undefined) return
  try {
    killImpl(-child.pid, "SIGKILL")
  } catch {
    return
  }
}

export function maybeInvokeCli(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  spawnImpl: typeof spawn,
  exitImpl: (code: number) => void,
  killImpl: (pid: number, signal: NodeJS.Signals) => void,
): boolean {
  if (!shouldRunCli(argv, env)) return false
  runTestDeadline(argv.slice(2), spawnImpl, exitImpl, killImpl)
  return true
}

export function runTestDeadline(
  argv: readonly string[],
  spawnImpl: typeof spawn,
  exitImpl: (code: number) => void,
  killImpl: (pid: number, signal: NodeJS.Signals) => void,
): { child: ReturnType<typeof spawn>; timer: NodeJS.Timeout } {
  const [deadlineMs, cpuSeconds, ...command] = argv
  const limited = `ulimit -S -c 0 2>/dev/null; ulimit -S -t ${Number(cpuSeconds)} 2>/dev/null; exec "$@"`
  const child = spawnImpl("/bin/sh", ["-c", limited, "sh", ...command], { stdio: "inherit", detached: true })
  let expired = false

  const killGroup = (): void => killChildGroup(child, killImpl)

  const timer = setTimeout(() => {
    expired = true
    killGroup()
  }, Number(deadlineMs))

  child.on("exit", (code) => {
    clearTimeout(timer)
    killGroup()
    exitImpl(deadlineExitCode(expired, code))
  })
  child.on("error", () => {
    clearTimeout(timer)
    exitImpl(1)
  })
  return { child, timer }
}

maybeInvokeCli(
  process.argv,
  process.env,
  spawn,
  (code) => process.exit(code),
  (pid, signal) => process.kill(pid, signal),
)
