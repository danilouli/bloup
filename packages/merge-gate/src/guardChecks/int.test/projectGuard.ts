/** Fixture project guard: default export is GuardCheck[] as guards.project packages will provide. */
export default [
  {
    name: "project-fixture",
    stages: ["testImpl", "impl", "directImpl", "ci"],
    run: () => ["project fixture problem"],
  },
]
