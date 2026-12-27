# Domain Docs

**Layout:** Single bounded context.

- **Glossary:** [`GLOSSARY.md`](../../GLOSSARY.md) at the repo root — canonical Bodh Gaya domain vocabulary. Zero implementation details.
- **ADRs:** [`docs/bodh-gaya/DECISIONS.md`](../bodh-gaya/DECISIONS.md) — settled architectural decisions (`ADR-001` through `ADR-008` and future ADRs). Do not create a duplicate `docs/adr/` directory.
- **Specs & plans:** `docs/bodh-gaya/GOALS.md`, `docs/bodh-gaya/RESEARCH_FINDINGS.md`, `docs/bodh-gaya/SOURCES.md`, `docs/bodh-gaya/LANDMARKS.md`, and active tickets on GitHub (`rznies/bodh-gaya-3d`).

## Consumer Rules

- Read `GLOSSARY.md` when naming new files, data schemas, UI labels, or writing specs/tickets so terms stay consistent across sessions and Mistral Vibe CLI runs.
- During `/grill-with-docs` or `domain-modeling`, update `GLOSSARY.md` inline whenever a new domain term crystallises, and append an ADR to `docs/bodh-gaya/DECISIONS.md` only when a decision is hard to reverse, surprising without context, and a genuine trade-off.
