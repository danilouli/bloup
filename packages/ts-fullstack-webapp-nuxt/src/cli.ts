#!/usr/bin/env node
import { runNuxtRecipeCli } from "./index.ts"

process.exitCode = await runNuxtRecipeCli(process.argv.slice(2))
