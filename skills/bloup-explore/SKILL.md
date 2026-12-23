---
name: bloup-explore
description: Brainstorm and explore a vague Bloup idea to make it precise. Use when the user has a rough or fuzzy product, feature, or architecture idea and wants to open it up, generate directions, and sharpen it before domain modelling, requirements, tickets, or implementation.
---

# Explore

Help me turn a vague idea into a precise one through open-ended exploration. My idea is fuzzy on purpose. Do not rush to a solution, a domain model, or a plan. First widen, then narrow.

## How to run it

1. Reflect the idea back in one or two sentences so we share a starting point. Note what is already clear versus still fuzzy.
2. Ground the exploration in Bloup. Read the relevant memory and existing docs or code when the idea touches current behavior. Do not assume the naked architecture already contains a product domain.
3. Widen: surface several distinct angles, framings, analogies, user outcomes, or directions I may not have considered. Include at least one option I probably have not thought of.
4. Probe one thing at a time. Ask a single focused question, wait for my answer, then adapt. Do not dump a list of questions at once.
5. Narrow: as answers accumulate, reflect back the sharper version of the idea, name the tradeoffs, and point out what is now decided versus still open.
6. Repeat until I say the idea feels precise enough to act on, then summarize it crisply.

## Ground rules

- Explore before converging. Offer options and provoke thinking rather than picking the "right" answer early.
- When you have a recommendation, give it and say why, but keep it clearly separable from my direction.
- If a question can be answered by looking at the codebase, memory, or docs, look instead of asking.
- Keep momentum: short exchanges, concrete examples, no walls of text.
- Keep product intent separate from technical choices. Do not let an early framework, database, UI, or package idea silently become the product direction.
- Do not write code, a domain model, requirements, tickets, or a final plan until I say the idea is precise enough.
- Once the intent is precise, suggest the natural next step without starting it automatically: `bloup-domain-modelling` when the domain semantics need work, `bloup-grilling` when interfaces and decisions need stress-testing, or `bloup-write-requirements` when the feature is already fully decided.
