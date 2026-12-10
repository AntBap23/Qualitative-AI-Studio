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
