import { createDomainTrait } from "@bloupdev/ts-recommended"

export const fullstackDomainTrait = createDomainTrait({
  folderTraits: ["function", "schema", "domain"],
})

export default fullstackDomainTrait
