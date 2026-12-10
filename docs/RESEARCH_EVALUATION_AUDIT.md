# Research evaluation audit

Audited on December 9, 2026. This workspace is an extracted repository without `.git` metadata; no commit history or original study dataset was available to verify.

## Existing application

| Area | Existing implementation | Finding and extension |
| --- | --- | --- |
| Backend | `backend/main.py`, `backend/services.py`; FastAPI with static multipage frontend | Keep the server, endpoints, authenticated dependencies and service/storage adapter. Add evaluation routes using the same service dependency. |
| Study/protocol | Owner-scoped studies, protocols, personas and question guides | Ownership was checked, but same-owner records could cross studies. Check every referenced input against the resolved study. |
| Comparison | `/api/comparisons`; overview, theme_review, comparison_table, quotes and narrative | Keep endpoint, payload and evidence-card screen. Default to local pairing; retain authorized external suggestions. Extend theme_review into validated codes rather than creating another AI comparison engine. |
| Gioia | `scripts/analyze_gioia.py`, `/api/analyses/gioia` | Previously free Markdown with fixed requested theme counts. Request evidence-supported counts and optional structured theme_review while retaining the Markdown field and script interface. Evaluation consumes existing structured analyses for that simulation. Legacy Markdown stays readable. |
| Evidence | Model-returned strings; UI inferred “confidence” from field completeness | Exact source hashes, frozen text and code-point offsets replace inferred confidence. Invalid suggested quotations never become codes. |
| Human review | Comparison notes in localStorage | Preserve legacy notes for copying; new codes, annotations and judgments persist with authenticated reviewer identity. No client-supplied reviewer identity is trusted. |
| Transcript storage | Owner/study-scoped local JSON or Supabase, file text extraction | Add private-by-default provenance and independent external-use/public-use flags. JSON text and dataset imports also respect byte limits. Source text is never placed in new public frontend assets. |
| Simulation | Per-question model calls, no durable prompt/model/settings record | Record model, template version, exact messages, provider metadata where available, snapshots, hashes, parameters, generation time and repeated-run batch IDs. v2 retains interview history; v1 retains isolated-answer behavior. |
| Authentication | Existing Supabase token/cookie validation, origin checks and upload restrictions | Preserve auth. Evaluation reviewers require explicit study-owner grants; grant revocation takes effect on subsequent requests. Research API responses disable caching. |
| Support integration | `backend/support_chat.py`, support widget, separate `customer-ticket-agent/` | Keep bridge routes, identity headers, credentials, handoff, ticket contracts and safe counts unchanged. No evaluation content is added to support context. |
| Tests | Five support bridge tests | Add scoring, references, review state, permissions, report, privacy, repeatability and API integration coverage. Retain support tests. |
| Legacy UI | `app.py` NiceGUI standalone workflow | Retain functions and outputs, but require `.permissions.json` authorization sidecars before participant/reference or imported AI material can enter legacy external comparison calls. Use FastAPI for multiuser review. |

## Material availability

The checked source-material folders contained no usable original participant transcripts or 28-human/28-AI interview dataset. Existing images are UI captures, not research evidence. No original participants, quotes, study outcomes, reliability coefficients or performance improvements were invented. The new repository-authored fixture is explicitly fictional and includes no participant testimony or live model output.

## Validation phases

1. Add permission defaults, exact excerpt validation, deterministic criteria and study boundaries. Compile, then run core unit tests.
2. Connect study evaluation, independent review, imports, repeated runs and exports to existing comparison/Gioia records. Validate API integration and synthetic harness behavior.
3. Exercise the browser journey with an isolated synthetic preview, retain Customer Ticket Agent regressions, parse SQL, and document methodology and measured fixture results.

No deployment, production database change or remote research-data import is part of these phases. The SQL upgrade is prepared for development validation before any separately approved release.
