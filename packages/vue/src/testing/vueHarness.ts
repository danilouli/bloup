import type { BondRecord } from "../integration/bondRecords.ts"

export type { BondRecord }

type VueInstance = {
  $options: { __file?: string }
  $parent?: VueInstance
  $emit: (event: string, ...args: unknown[]) => unknown
}

export function installVueBondRecorder(input: {
  app: { mixin(options: { mounted(this: VueInstance): void }): void }
  record: (entry: BondRecord) => void
}): void {
  input.app.mixin({
    mounted(this: VueInstance): void {
      const child = this.$options.__file
      const parent = this.$parent?.$options.__file
      if (child === undefined || parent === undefined) return
      input.record({ kind: "mount", parent, child })
      const emit = this.$emit
      this.$emit = (event: string, ...args: unknown[]) => {
        input.record({ kind: "emit", parent, child, event, payload: args[0] })
        return emit.call(this, event, ...args)
      }
    },
  })
}
