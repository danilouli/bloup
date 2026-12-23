export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export type MaybePromise<T> = T | Promise<T>

export type TraitName = string

export type Target = "file" | "folder"

export type FilePath = { path: string; type: "file" }
export type FolderPath = { path: string; type: "folder" }
export type Path = FilePath | FolderPath

export type SourceFile = { path: FilePath; text: string }
export type ContentEntry = SourceFile | { path: FolderPath }

export type PathFor<K extends Target> = K extends "folder" ? FolderPath : FilePath
export type ContentFor<K extends Target> = K extends "folder" ? ContentEntry[] : [SourceFile]

export type TraitMatch = [true, Json] | [false, Json, string[]]

export type CheckTrait = (name: TraitName, path: string) => Promise<TraitMatch | undefined>

export type Trait<T extends Json = Json, U extends Json = Json, K extends Target = Target> = {
  name: TraitName
  target: K
  check(input: {
    path: PathFor<K>
    content: ContentFor<K>
    root: string
    checkTrait: CheckTrait
  }): MaybePromise<[true, T] | [false, U, problems: string[]]>
}

export type AnyTrait = Trait<Json, Json, "file"> | Trait<Json, Json, "folder">

export type GetTraits = (path: string) => ReadonlyMap<TraitName, TraitMatch>

export type ScopeCheck = (input: {
  root: string
  scopePath: string
  paths: Path[]
  getTraits: GetTraits
}) => MaybePromise<[true] | [false, string[]]>

export type Scope = {
  root?: true
  traits?: TraitName[]
  autoIgnoreDirectFolderAtomFiles?: boolean
  check?: ScopeCheck
}

export type ScopeFile = Scope | ((parent?: Scope) => Scope)

export type LoadedScope = { scopePath: string; scope: Scope }

export type IgnoreSource = ".git" | ".gitignore" | ".bloupignore"

export type IsIgnored = (path: string) => IgnoreSource | undefined
