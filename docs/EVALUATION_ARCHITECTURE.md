# Research evaluation architecture

## Extension points

The existing FastAPI app, static frontend, `ResearchBackendService` and `StorageAdapter` remain the application boundary. No new hosted service, model provider or ticket-agent dependency was introduced.

```mermaid
flowchart LR
    Study --> Protocol --> Interviews --> Comparison --> Evaluation --> Report
    Comparison --> Existing[Existing comparison payload]
    Gioia[Existing Gioia endpoint] --> Structured[Structured theme_review]
    Existing --> Verify[Exact excerpt verification]
    Structured --> Verify
    Verify --> Evaluation
    Evaluation --> Human[Independent authenticated review events]
    Human --> Report
    Report --> Export[Private Markdown / HTML / JSON]
```

- `backend/evaluation_schemas.py`: bounded request contracts and material manifest validation.
- `backend/evaluation.py`: deterministic assessment, exact excerpt checking, snapshot creation, independent review state, membership boundaries and report rendering.
- `backend/evaluation_routes.py`: routes built using the existing service dependency; authenticated user IDs come from the existing auth layer.
- `backend/services.py`: existing comparison defaults to local pairing; opt-in external comparison and Gioia retain their endpoint/output compatibility. Simulation records gain snapshots and generation metadata.
- `frontend/evaluation.js`, `evaluation.html`, `report.html`: study-level evaluation and report screens integrated into existing navigation. Existing browser-only comparison notes remain visible for manual copying; new review notes persist on the backend.
- `scripts/evaluate_research.py`: local-only synthetic/permitted-material harness. No provider client or API call is used.

## Records and boundaries

| Collection | Role |
| --- | --- |
| `transcripts` | Reference material plus provenance and separate authorization flags. Legacy rows default private. |
| `simulations` | Existing response arrays plus reproducibility metadata; imported AI records can have null persona/guide IDs rather than invented inputs. |
| `comparisons` | Existing reference/simulation pairing and optional AI-suggested payload. |
| `gioia_analyses` | Existing Markdown plus optional structured payload and assessment metadata. |
| `evaluations` | Immutable source snapshots, comparison snapshot, method/version, criteria, deterministic aids, warnings and limitations. |
| `evaluation_codes` | Original AI suggestions or human-authored concept/theme/dimension hierarchies with validated excerpts. |
| `evaluation_annotations` | Attributed excerpt notes. |
| `evaluation_reviews` | Append-only reviewer decisions/replacements and rubric judgments. |
| `evaluation_datasets` | Import provenance and resulting record references. |

Every new record has an owner and study. Review events additionally record the acting authenticated reviewer. References are validated against the evaluation's snapshot rather than arbitrary record IDs. Cross-study pairings fail even when the same owner owns both records. No public content is generated from private transcripts. Source byte limits apply to direct saves and manifest uploads, and file extraction reads only the configured limit plus one byte.

Local JSON upserts use an interprocess file lock and atomic replacement to avoid lost concurrent review events or partially written collections on supported POSIX hosts. Imports and evaluation construction span multiple records and are not database transactions. Local JSON is suitable for small single-host installations; a production multi-host deployment should use Supabase.

## Supabase compatibility

`supabase/schema.sql` bootstraps a fresh database. `supabase/research_evaluation_upgrade.sql` upgrades an existing schema. Both include the evaluation tables and new columns. The additive upgrade was applied during the authorized December 11, 2026 release as migration `20261212044248_additive_research_evaluation_v1`. Production metadata checks verified all five evaluation tables, 12 added columns, service-role CRUD access, and unchanged existing research-table grants and policy count. Validate it in an isolated environment before applying it to another installation.

The fresh-database bootstrap enables research-table RLS and revokes direct `anon`/`authenticated` Data API grants. The additive existing-installation upgrade preserves existing research-table RLS, policies and grants, verifies that existing RLS is enabled, and applies service-only access controls to the five new evaluation tables. The existing server service-role adapter retains access after FastAPI performs ownership/membership checks. Review attribution and append-only behavior are API-controlled. This is deliberate: direct client insert policies would let callers bypass excerpt validation or forge metadata. See [Supabase RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security). Keep the service-role credential server-side. New evaluation records are available through the authenticated FastAPI API; existing direct research-table access is unchanged by the additive upgrade.

Existing authentication, cookie refresh, trusted-origin enforcement, security headers and support routes remain. The evaluation code does not authorize by editable user role metadata. Existing personal analytics consent does not authorize transcript external processing; these are separate decisions.

## API surface

- Existing: `POST /api/comparisons` accepts `assessment_mode: local|external`; default `local`.
- Existing: `POST /api/simulations` accepts model, template version, temperature, token limit, repetitions (1–5) and `inputs_authorized`. Each run is persisted independently; response includes run IDs/provenance. Earlier successful runs remain saved if a later provider call fails.
- Existing: `POST /api/analyses/gioia` retains Markdown and adds a structured payload.
- `GET|POST /api/studies/{study_id}/evaluations`
- `GET /api/evaluations/{evaluation_id}` includes source snapshots, codes, annotations, full/current reviews and disagreements.
- `POST /api/evaluations/{evaluation_id}/annotations|codes|reviews`
- `POST /api/studies/{study_id}/reviewers` and `DELETE /api/studies/{study_id}/reviewers/{user_id}`
- `GET /api/studies/{study_id}/datasets`
- `POST /api/studies/{study_id}/datasets/import` accepts a bounded `.json` multipart upload.
- `POST /api/studies/{study_id}/datasets/demo` imports only the checked synthetic fixture.
- `PATCH /api/transcripts/{id}/permissions` and `/api/simulations/{id}/permissions` let the owner record or revoke authorization for legacy/imported sources.
- `GET /api/evaluations/{id}/exports/md|html|json`; authenticated private exports. `audience=public` is blocked, including for otherwise public-safe excerpts, because notes and input snapshots may still be private.

Editable reports are Markdown/HTML; JSON includes full underlying data. Report responses are attachments with no-cache headers. HTML escapes all research text. Existing simulation document exports remain available. New private reports are streamed from memory rather than copied into static/public directories.

## Product decisions

| Decision | Reason |
| --- | --- |
| Local pairing is the default | Human review should work without model access or permission to transmit participant material. |
| Extend theme_review and Gioia payloads | Preserve useful comparison work and one coding workflow. |
| No completeness-based “confidence” badges | A populated model response is not a reliability estimate. |
| Separate immutable suggestions and review events | Preserve reviewer independence and disagreement. |
| No aggregate equivalence score | Literal matches and ordinal human ratings cannot establish research equivalence. |
| Freeze source content and criteria | Protect evidence links from subsequent edits and make comparisons auditable. |
| No fabricated legacy metadata | Unknown model, prompt or study provenance remains explicitly unavailable. |
| Public report export blocked | Notes and nested prompt/persona material can be more sensitive than the selected excerpt. |
| Existing support integration unchanged | Research evidence should not flow into the separate Customer Ticket Agent implicitly. |

## Validation boundaries

Unit/API integration tests use temporary storage and mocked identities/provider calls. A synthetic-only temporary preview server is used for browser inspection; its test identity is outside the repository and is never part of app startup. SQL was syntax-checked and the additive production migration was verified during the authorized release. Live authentication-provider behavior and model quality are separate from the mocked local test results. See the validation record for the distinction between initial implementation checks and release checks.
