# Build Workflow Playbook (New-Session Operating Manual)

How we turn **Bodh Gaya 3D** goals into clean, verified shipped milestones without relying on one-shot frontier models. Every new conversation follows this exact loop.

## 1. New-Conversation Startup (Read First — 60 seconds)

Read these in order before planning or coding:
1. [`docs/bodh-gaya/HANDOFF.md`](HANDOFF.md) — current HEAD, running services, active ticket, exact next action.
2. [`docs/bodh-gaya/GOALS.md`](GOALS.md) — what belongs in the current Tier (`Tier 1` → `Tier 2` → `Tier 3`) vs out-of-scope.
3. [`docs/bodh-gaya/RESEARCH_FINDINGS.md`](RESEARCH_FINDINGS.md) — verified bottlenecks, live Alexandria counts, data dirt, open-source patterns, dead ends. *(Never re-research settled topics.)*
4. [`GLOSSARY.md`](../../GLOSSARY.md) & [`docs/bodh-gaya/DECISIONS.md`](DECISIONS.md) — canonical terms and ADRs (`ADR-001`–`ADR-008`).
5. [`docs/bodh-gaya/SOURCES.md`](SOURCES.md) *(only when adding external data/assets)* and [`docs/bodh-gaya/LANDMARKS.md`](LANDMARKS.md) *(only when editing Plots/Landmarks)*.

Then check repo state: `git status -s; git log -n 5 --oneline; gh issue list --state open`.

## 2. Role Split (Hard Rule)

- **Architect (main session):** Decisions, grilling, specs, ticket slicing, doc updates, `git commit`/`push`, deterministic CLI runs (`build.py`, `lookup.py`, `npm run build`, `tools/check.mjs --window`), two-axis code review, screenshot inspection. **Does not write production feature code.**
- **Scoped Coder (Mistral 5 Flash `max` via Vibe CLI):** Executes **one** small, zero-ambiguity ticket per fresh context:

```powershell
& "C:\Users\Chauhan\.local\bin\vibe.exe" --model mistral-5-0-flash --thinking max --time-limit 1200 --max-turns 50 --auto-approve --trust --prompt (Get-Content -Raw ".work\bodh-gaya\vibe-runs\wo-XXX-prompt.txt")
```

Always redirect/save run output under `.work/bodh-gaya/vibe-runs/wo-XXX/` (gitignored).

## 3. Skill Routing Table (What Skill to Use When)

Installed project skills live under [`.agents/skills/`](../../.agents/skills/) (from `mattpocock/skills`, MIT).

| Situation / Phase | Skill to Load | Owner | Output |
| --- | --- | --- | --- |
| Start of a new Tier (`Tier 1`, `Tier 2`, `Tier 3`) where requirements still need alignment | **`grill-with-docs`** | Architect + User | Updated `GLOSSARY.md`, ADRs in `DECISIONS.md` |
| Big foggy effort (Tier 2 Rapier physics or Tier 3 3DGS/WebGPU) | **`wayfinder`** | Architect + User | `wayfinder:map` issue + child decision tickets |
| Visual/shader/UX question hard to settle in prose (sandbar look, Devanagari signboard, PBR blend) | **`prototype`** | Architect or 1 short Vibe run | Throwaway check before touching engine |
| Requirements aligned → freeze the contract | **`to-spec`** | Architect | GitHub Issue spec with explicit test seams & out-of-scope |
| Split a spec into Mistral-sized slices | **`to-tickets`** | Architect | Vertical tracer-bullet GitHub Issues with blocking edges (prefactoring first) |
| Execute one ticket | **`implement`** + **`tdd`** | Mistral Vibe CLI (fresh context per ticket) | Focused diff on 1 ticket + unit tests / checks green |
| Hard bug, shader compile error, or visual regression | **`diagnosing-bugs`** | Architect diagnoses → Mistral fixes | Red-first repro command, minimal fix, regression check |
| Before committing any ticket diff | **`code-review`** | Architect | Parallel **Standards** + **Spec** review + GPU screenshot check |
| Every 2–3 completed tickets (or after any painful mistake) | **`retro`** | Architect | New deterministic check or tightened steering rule |
| Once between Tier 1 and Tier 2 | **`improve-codebase-architecture`** | Architect | Deep-module candidates before adding Rapier/PBR layers |
| Editing `AGENTS.md`, skills, or pointed-at docs | **`writing-for-agents`** | Architect | Tight, pointer-driven docs (no bloat) |
| Sharpening terms / naming seams | **`domain-modeling`** / **`codebase-design`** | Architect | Clean `GLOSSARY.md` + small-interface modules |

**Context hygiene rule:** Keep `grill-with-docs → to-spec → to-tickets` in one unbroken conversation. Run each `implement` ticket in a **fresh Vibe CLI context**. Keep Tier 1 tickets **sequential** whenever they touch shared files (`js/city.js`, `js/shade/*`, `data/`); only run disjoint tickets in parallel.

## 4. Mandatory Ticket Verification Gate (Before Commit & Push)

1. **Automated / unit checks** named in the ticket (e.g., Python data-cleaner test, `check_glb.py`, `node --check`).
2. **Build** (if JS bundling changed): `npm run build` (`dist/` is gitignored).
3. **Visual GPU check** (native Windows Direct3D/ANGLE — never headless SwiftShader):
   `node tools/check.mjs --window --timeout 120` (+ `--at` shots for every touched Landmark/Spot, desktop + phone). Inspect PNGs with `read_file`.
4. **Public README hygiene:** If `README.md` changed, confirm zero mentions of `flyaroundbkk`, `pk-code-pk`, `Bangkok`, `Siam`, or `Chao Phraya`.
5. **Two-axis review (`code-review`):** Standards (incl. repo gotchas in `AGENTS.md`: `[east, north]` vs `[x, -north]`, pure-worker `ground.js`, top-level `texture2D`, no `THREE.Light`s, `M.plain` for flat lawns) + Spec compliance.
6. **Closeout:** Update `docs/bodh-gaya/HANDOFF.md` (rolling snapshot), commit cleanly, `git push origin HEAD:main`, close GitHub issue with commit SHA + check results.

## 5. Current Starting Point (Tier 1 Ready)

**Do NOT run `/wayfinder` for Tier 1** — [`RESEARCH_FINDINGS.md`](RESEARCH_FINDINGS.md) already cleared the fog. Start directly at:
1. **`grill-with-docs` for Tier 1** (10–15 min quick alignment on `data/shops.json` schema, shopfront script rules, Falgu sandbar style, and PBR scope).
2. **`to-spec` → `to-tickets`** publishing `WO-008` through `WO-012` as GitHub Issues on `rznies/bodh-gaya-3d`.
3. Execute **`WO-008` → `WO-012`** via Mistral Vibe CLI one ticket at a time using the gate in Section 4.
