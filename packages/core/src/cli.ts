#!/usr/bin/env node
import { runCheck } from "./command/runCheck.ts"

process.exitCode = await runCheck({ root: process.cwd(), args: process.argv.slice(2), log: (line) => console.log(line) })
