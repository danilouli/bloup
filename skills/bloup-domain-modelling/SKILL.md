---
name: bloup-domain-modelling
description: Model a Bloup product domain from an explored or grilled intent, including its vocabulary, entities, value objects, relationships, invariants, lifecycles, and use cases. Use when the user asks for domain modelling or modeling, an ontology, domain entities and rules, or a domain model before requirements, tickets, or implementation.
---

# Bloup domain modelling

Turn an agreed product intent into a precise, technology-independent domain model. Establish what things mean, which rules always hold, and which operations change them before deciding how to implement them.

This is a collaborative modelling step, not an implementation step. If the underlying idea is still fuzzy, use `bloup-explore` first. If the intent is clear but its contracts need stress-testing, use `bloup-grilling` first or alongside this skill.

## Ground the model

1. Read `.agents/skills/bloup-architecture/references/layout.md` for the binding Bloup boundaries. Read `method.md` beside it when the reason for a boundary is unclear.
2. Read `.agents/memory/AGENTS.md` and the topic files relevant to the product behavior.
3. Inspect existing requirements, domain schemas, public barrels, and tests that touch the same concepts. Reuse established names and rules. Identify contradictions instead of silently creating a parallel model.
4. Reflect the actors, their goals, the scope, and the non-goals back in a few sentences. Separate what is already decided from what still needs a domain decision.

If the repository or docs answer a question, use that evidence instead of asking the user.

## Build the model collaboratively

Work through the model in small increments. Ask one focused question at a time, with a recommendation and a concrete example when useful. Wait for the answer before moving on.

1. **Establish the ubiquitous language.** Give each important concept one canonical name and a plain-language definition. Record aliases only to map existing vocabulary. Use product terms, not database, framework, or UI terms.
2. **Explore concrete scenarios.** Cover the nominal path, meaningful failures, permissions, boundaries, and transitions. Derive rules from examples, then confirm the general rule.
3. **Distinguish entities from value objects.** An entity has continuity through a stable identity and usually a lifecycle. A value object is defined by its values and has no independent identity. Do not make everything an entity.
4. **Define relationships and ownership.** State cardinality, optionality, who owns the relationship, and whether a related object can exist independently. Name the invariant that governs creation, modification, and deletion.
5. **Model state and rules.** List meaningful states, legal transitions, and invariants. An invariant must always hold, not merely be checked by one screen or endpoint. Name the operation responsible for preserving it.
6. **Define use cases.** For each command or query, state its actor, input, output, preconditions, business failures, and effects. Keep business decisions pure; describe reads, writes, emails, payments, LLM calls, and other side effects as dependencies or resulting effects, not domain logic hidden in an SDK.
7. **Challenge the model.** Look for duplicate concepts, ambiguous ownership, impossible states, anemic entities with rules scattered across callers, and rules that depend on a particular UI or storage choice.

Do not introduce events, aggregates, repositories, or extra services just because they are common domain-driven design patterns. Add one only when the scenarios require it, and define what it means in this product.

## Map the model to Bloup

Keep the conceptual model primary, then make its architectural ownership explicit:

- `packages/core` owns main entity schemas, domain types, pure use cases, and repository types. Once the model is accepted, define each main entity as a schema atom: a draft-07 `schema.json`, use `const` and `enum` for literals, then run `npm run typegen` to generate its sibling `typing.ts`. Commit the generated file and never hand-edit it. Core does not import technical implementations, apps, libs, or capabilities.
- `packages/libs` owns technical implementations and technical contracts. UI also belongs here unless it is app assembly.
- `packages/apps` composes core and libs into API, web, worker, or other executables. Apps do not own domain rules or import other apps.
- `packages/capabilities/` owns secrets and critical ceilings through its existing closed functions. Reference those boundaries when relevant; do not model a way around them or propose a capability change silently.
- A core domain under `src/domains/<name>/` groups atoms worth integration-testing together. It is not a folder for every noun in the model. A use-case function is an atom; dependencies are passed in explicitly.

For every concept or rule, identify its canonical owner. If two packages or domains could enforce the same rule, resolve that ambiguity before finishing. Keep HTTP shapes, database tables, component trees, and file-level implementation planning out of the domain model unless the user explicitly asks for them.

## Finish with a shared domain model

When I confirm the model is precise enough, summarize it concisely using the sections that apply:

1. **Context and scope** — actors, goals, and non-goals.
2. **Glossary** — canonical terms and definitions.
3. **Entities and value objects** — identity or value semantics, meaningful fields, and lifecycle.
4. **Relationships and invariants** — cardinality, ownership, always-true rules, and their enforcing use cases.
5. **Use cases** — actor, input/output, preconditions, failures, and side effects.
6. **Scenarios** — a few concrete examples that pin down nominal, boundary, and failure behavior.
7. **Bloup ownership** — core domains and the boundaries with libs, apps, and capabilities.

The final model must not contain unresolved questions or silently chosen product rules. Do not write implementation code or create requirements and tickets unless I ask. Offer `bloup-write-requirements` or `bloup-write-tickets` as the next step after the model is accepted.
