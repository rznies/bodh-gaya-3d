# Issue tracker: GitHub

Issues, specs, and tracer-bullet tickets for this repo live as GitHub issues on **`rznies/bodh-gaya-3d`** (`origin`). Use the `gh` CLI for all operations.

## Conventions

- **Safety check first (ALWAYS pass `--repo`):** In this clone, bare `gh` resolves to **`upstream` (`pk-code-pk/flyaroundbkk`)**, NOT `origin`! Always pass **`--repo rznies/bodh-gaya-3d`** on every `gh issue` / `gh label` command. Never file into `pk-code-pk/flyaroundbkk` or `mattpocock/skills`.
- **Create an issue:** `gh issue create --title "..." --body-file <file>`.
- **Read an issue:** `gh issue view <n> --json number,title,body,labels,comments`.
- **List open issues:** `gh issue list --state open --json number,title,labels`.
- **Sub-issues & blocking:** Prefer native GitHub sub-issues / blocking edges (`gh issue edit --add-blocked-by <n>` on `gh` 2.94+); if unavailable, put `Part of #<parent>` and `Blocked by: #<n>` at the top of the ticket body.
- **Close:** `gh issue comment <n> --body "<verified commit SHA + check results>"` then `gh issue close <n>`.
- **Headless Vibe CLI handoff:** When delegating a ticket to Mistral Vibe CLI, write the focused Work Order prompt to `.work/bodh-gaya/vibe-runs/wo-XXX-prompt.txt` (gitignored) referencing the GitHub issue number `#N`, spec path, exact files allowed, and verification command.

## Labels

- No `/triage` workflow is installed (solo repo). Tickets created by `/to-tickets` are immediately ready to implement.
- For `/wayfinder` efforts (Tier 2 / Tier 3 only): `wayfinder:map`, `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, `wayfinder:task`.

## PRs as a triage surface

**PRs as a request surface: no.**

## When a skill says "publish to the issue tracker"

Create a GitHub issue on `rznies/bodh-gaya-3d` (and link it from `docs/bodh-gaya/HANDOFF.md` if it is the active ticket).

## When a skill says "fetch the relevant ticket"

Run `gh issue view <n> --json number,title,body,labels,comments` (or read the referenced path if a local spec file is given).

## Wayfinding operations (Tier 2 / Tier 3 only)

- **Map:** One issue labelled `wayfinder:map` containing `## Destination`, `## Notes`, `## Decisions so far`, `## Not yet specified`, and `## Out of scope`.
- **Child ticket:** Sub-issue of the map labelled `wayfinder:<research|prototype|grilling|task>`.
- **Claim:** `gh issue edit <n> --add-assignee @me` before starting work.
- **Resolve:** Post the answer with `gh issue comment`, close the issue, and add a pointer under the map's `## Decisions so far`.
