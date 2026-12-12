# Validation record

Validated December 9, 2026. No deployment, remote schema change, original-study import or live model call was performed.

## Research evaluation and support bridge

**35 Python tests pass**, including the five existing support-chat bridge tests. Tests run against the actual workspace source with a separate temporary Python 3.13 environment; exact installed package versions are recorded in [validation-environment.txt](validation-environment.txt). The application virtual environment was not changed.

```bash
python -m unittest discover -s tests -v
```

Checks include literal coverage (including zero-denominator behavior and exclusion of AI interview questions), exact/foreign excerpt references, invented quotes, comparison/Gioia suggestion reuse, private-source permission gates, authenticated access and reviewer revocation, independent decisions/disagreements, modification history, report/data round trips, HTML escaping, frozen source snapshots, material/import limits, legacy defaults, repeated-run provenance and concurrent local JSON writes.

## Separate Customer Ticket Agent

**Build passes; all 9 Node tests pass.** Validation used an isolated temporary source copy with the Agent's locked dependencies, because the workspace's existing dependency files loaded too slowly. No Ticket Agent source or deployment was changed by the evaluation implementation. Tests use local Miniflare and mocked external identity/model services.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
```

Coverage includes the authenticated customer bridge, independent support staff identity, human handoff/reopening, D1 workflow/audit/concurrency, severity rules, citation/grounding checks, model-failure recovery and knowledge review/publication behavior.

## Synthetic evaluation harness

```bash
python scripts/evaluate_research.py --output docs/synthetic-evaluation-results.json
```

One explicitly fictional reference and two handwritten AI-output fixtures produce the expected literal coverage: fixture A **2/3**, fixture B **3/3**. The missing theme in A is Care. Repeatability is tested. The [result artifact](synthetic-evaluation-results.json) records hashes, criteria and supporting excerpts. This validates the implementation only; it does not measure real model quality, participant findings or equivalence to human research.

## Browser walkthrough

An isolated localhost preview used temporary synthetic data and a test-only identity defined outside the repository. Verified selecting a study, opening an evaluation, locating an excerpt, saving an annotation, creating a code, accepting it, recording a human rubric judgment, viewing versions side by side and downloading the JSON export. After readability/navigation refinements, reloaded and verified the report's readable summaries and six-step navigation. No browser console errors were observed. The preview tab and server were closed after validation; no test authentication bypass was added to application startup.

## Static and database checks

- `node --check frontend/app.js` and `node --check frontend/evaluation.js` pass.
- Python compilation of backend, scripts, tests and legacy `app.py` passes.
- PostgreSQL parser `pglast` accepts the upgrade (18 statements) and bootstrap schema (61 statements).
- The SQL has **not** been executed against Supabase. A real development database must validate grants, foreign keys and storage-adapter behavior before release.
- Live Supabase sign-in, live model access/output quality, original-study authenticity and participant/reviewer usability were not measured.

## Environment notes

The original workspace virtual environment and some Desktop files loaded very slowly. Dependency installation and full Agent validation were isolated in temporary directories. Early duplicate validation processes and the incomplete temporary Agent copy were stopped, then validation completed with the full fixture set. These were environment/setup issues, not application test failures in the final runs.


## Authorized database release — December 11, 2026

The user subsequently authorized release to `main` and deployment. The README was rewritten for the complete evaluation workflow, setup, privacy model and database-first deployment process.

Automatic approval rejected the initial upgrade because its access-control loop also affected existing research tables. The release uses a narrower additive upgrade: existing RLS, policies and grants remain unchanged; only the five newly created evaluation tables receive service-only access controls. An explicit preflight rejects installations whose existing research tables lack RLS.

Supabase migration `20261212044248_additive_research_evaluation_v1` was applied successfully. Metadata verification confirmed:

- All five evaluation tables exist, have RLS enabled, and allow service-role SELECT/INSERT/UPDATE/DELETE.
- No direct `anon` or `authenticated` grants exist on the new evaluation tables.
- All 12 new study/transcript/simulation/Gioia columns exist.
- The existing research-table grant fingerprint is identical before and after migration; its policy count remains unchanged.
- No participant rows were queried or altered to perform these checks.

These release checks supersede the earlier statement that the upgrade was unapplied. Original-study findings and live model quality remain unmeasured.
