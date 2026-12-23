import ts from "typescript"

const primitiveFlags = ts.TypeFlags.StringLike
  | ts.TypeFlags.NumberLike
  | ts.TypeFlags.BooleanLike
  | ts.TypeFlags.Null
  | ts.TypeFlags.Undefined
  | ts.TypeFlags.Void
  | ts.TypeFlags.ESSymbolLike
  | ts.TypeFlags.BigIntLike
  | ts.TypeFlags.Never

export function typesMutuallyAssignable(
  checker: ts.TypeChecker,
  left: ts.Type,
  right: ts.Type,
): boolean {
  return checker.isTypeAssignableTo(left, right) && checker.isTypeAssignableTo(right, left)
}

export function isPrimitiveAlias(type: ts.Type): boolean {
  if ((type.flags & primitiveFlags) !== 0) return true
  if ((type.flags & ts.TypeFlags.Union) === 0) return false
  return (type as ts.UnionType).types.every((member) => isPrimitiveAlias(member))
}

export function isObjectOrFunctionType(type: ts.Type): boolean {
  if (isPrimitiveAlias(type)) return false
  return type.getCallSignatures().length > 0 || type.getProperties().length > 0
}
