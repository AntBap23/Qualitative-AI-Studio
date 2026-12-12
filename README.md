# Qualitative AI Studio

An evidence-based workspace for evaluating AI-simulated interviews against authorized reference material. Researchers can inspect thematic differences, code transcript excerpts, record independent judgments, and export a transparent research report.

**[Open the application](https://qualitative-ai-studio.onrender.com)** · **[Portfolio case study](docs/PORTFOLIO_CASE_STUDY.md)** · **[Evaluation methodology](docs/EVALUATION_METHODOLOGY.md)** · **[Architecture](docs/EVALUATION_ARCHITECTURE.md)**

> AI interviews are synthetic material, not participant testimony. This product does not establish equivalence between AI interviews and human participant research. Automated assessments and human researcher judgments are kept distinct.

## Research workflow

**Study → Protocol → Interviews → Comparison → Evaluation → Report**

| Step | Researcher task |
| --- | --- |
| Study | Create an isolated study and select its active workspace. |
| Protocol | Record shared context, interview guidance, consistency rules, and analysis focus. Prepare personas and an interview guide as needed. |
| Interviews | Store reference transcripts, import authorized datasets, or run explicitly authorized AI simulations. |
| Comparison | Pair a reference interview with an AI interview. Local pairing makes no model call; external AI suggestions require recorded source authorization. |
| Evaluation | Apply consistent thematic criteria, annotate exact excerpts, review codes, and record independent judgments. |
| Report | Compare saved model/prompt versions and export editable Markdown/HTML reports plus the underlying JSON data. |

## Evaluation and human review

- Review thematic coverage, factual consistency, response specificity, contradictions, and missing themes using a documented rubric.
- Build a Gioia-oriented hierarchy of first-order concepts, second-order themes, and aggregate dimensions, linked to supporting excerpts.
- Accept, modify, or reject suggestions from the existing comparison and Gioia-analysis workflows. Invalid suggested quotations are flagged and excluded from reviewable codes.
- Grant another authenticated researcher evaluation access to a study. Each reviewer keeps their own decisions; disagreements and revision history remain visible without forced consensus.
- Freeze source text, criteria, SHA-256 hashes, and exact Unicode excerpt offsets so later source edits cannot silently change an evaluation's evidence.

Local automated aids use literal thematic matches and descriptive counts. They do not determine truth, semantic equivalence, saturation, or generalizability. Citation, claim, and persona-inconsistency flags require human verification. Human scores are separate ordinal judgments, never a composite “equivalence score.” See the [methodology and limitations](docs/EVALUATION_METHODOLOGY.md).

## Reproducible simulations and datasets

Native simulations record the requested model, prompt-template version, protocol version/hash, generation parameters and date, exact per-turn messages, and persona/protocol/guide snapshots. Repeated runs (1–5) have independent records and a shared batch ID. The report screen supports side-by-side version review and warns when reference material or criteria differ.

Dataset imports accept synthetic or explicitly authorized research manifests. The `original_28x28` format supports exactly 28 reference and 28 AI interviews when the original material is available and authorized. No original participants, original transcripts, or original-study results are bundled or fabricated. Imported generation metadata is labeled importer-attested rather than independently verified.

Try **Evaluation → Load synthetic example** for a local walkthrough. The [fixture](datasets/synthetic-evaluation.json) contains one fictional reference and two handwritten AI-output fixtures, with no research participants or live model responses. Its expected literal thematic coverage is **2/3 for A** and **3/3 for B**. These are implementation checks, not measured model improvements or human-research findings. [Machine-readable findings](docs/synthetic-evaluation-results.json).

## Privacy, permissions, and support

- Transcripts default to private, with external model use and public demonstration use disabled.
- Local comparison, coding, evaluation, and reporting require no model calls. External comparison/Gioia requires recorded permission for every source sent; simulation requires authorization covering its persona, guide, and protocol.
- Persona and guide preparation are local by default, with explicit authorization for optional AI extraction.
- Private report exports require authentication and include source snapshots and reviewer notes. Public evaluation-report export is blocked because nested notes or prompts may remain sensitive.
- Existing owner/study isolation, Supabase session authentication, trusted-origin checks, security headers, sign-in rate limits, and upload restrictions remain in place. The default file limit is 5 MiB.
- The separate [Customer Ticket Agent](https://github.com/AntBap23/customer-ticket-agent) retains its authenticated bridge and human handoff. Research transcripts and evaluation evidence are not automatically added to support context.

The legacy NiceGUI prototype remains in `app.py`. Multiuser research evaluation uses FastAPI and the static frontend. Legacy external comparison functions require source authorization sidecars; details are in the methodology.

## Local setup

Python **3.11+** is required; the recorded validation environment uses Python 3.13.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

Configure the private `.env` file, then start the application:

```bash
python -m uvicorn backend.main:app --reload
```

Open [localhost:8000](http://127.0.0.1:8000). `python install.py` and `./run.sh` remain available as setup/start helpers. Do not commit credentials or participant material.

| Configuration | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` | Existing session authentication; database storage when enabled. Keep the service-role key server-side. |
| `STORAGE_BACKEND=local` or `supabase` | Local JSON or Supabase storage. Local storage still requires authentication. |
| `LOCAL_STORAGE_ROOT` | Private local storage/export directory. |
| `OPENAI_API_KEY` | Required only for authorized external extraction, simulation, comparison, or Gioia calls. |
| `CORS_ORIGINS`, `AUTH_COOKIE_SECURE`, `AUTH_COOKIE_SAMESITE` | Allowed origins and session-cookie settings; use secure cookies in production. |
| `MAX_UPLOAD_BYTES`, `ALLOWED_UPLOAD_EXTENSIONS` | Upload limits and accepted formats. |
| `CUSTOMER_AGENT_URL`, `CUSTOMER_AGENT_BRIDGE_SECRET` | Optional separate support-agent connection. |
| `N8N_SUPPORT_TICKET_WEBHOOK_URL`, `N8N_SUPPORT_TICKET_WEBHOOK_SECRET` | Optional existing ticket-triage webhook. |

See [backend/settings.py](backend/settings.py) for all settings and [support integration documentation](docs/customer-support-ticket-agent-context.md) for the bridge contract.

## Database upgrade and deployment

For a fresh Supabase database, use [supabase/schema.sql](supabase/schema.sql). For an existing installation, apply [supabase/research_evaluation_upgrade.sql](supabase/research_evaluation_upgrade.sql) **before** releasing the evaluation code. The upgrade adds evaluation records and private-by-default metadata while preserving existing research rows.

Research records are accessed through the authenticated FastAPI service-role adapter. The existing-installation upgrade preserves existing study/transcript RLS, policies, and grants; it requires those research tables to already have RLS enabled. Only the five new evaluation tables receive service-only access controls, so direct clients cannot bypass excerpt validation or reviewer attribution. The fresh-database bootstrap establishes its own research-table access controls and must not be used as an existing-installation upgrade.

The existing Render service builds from `main` using:

```text
Build: pip install -r requirements.txt
Start: python -m uvicorn backend.main:app --host 0.0.0.0 --port $PORT
Health endpoint: /health
```

Configure production secrets in Render and set `CORS_ORIGINS` to the deployed origin. Database migration and deployment verification are separate from local test success. Historical implementation findings and validation limits remain documented in [the validation record](docs/VALIDATION.md).

## Validation

```bash
python -m pip install -r requirements-test.txt
python -m unittest discover -s tests -v
python scripts/evaluate_research.py --output docs/synthetic-evaluation-results.json
node --check frontend/app.js
node --check frontend/evaluation.js
```

The implementation has passed **35 Python unit/integration tests**, including the five existing support-chat tests, and the separate Ticket Agent has passed **9 Node regression tests**. A synthetic-only browser walkthrough verified annotation, coding, independent judgment, version comparison, and data export. Exact test dependencies are recorded in [docs/validation-environment.txt](docs/validation-environment.txt).

Tests and the harness use synthetic material and mocked model/identity calls. They do not measure live model quality, original-study findings, researcher usability, or statistical reviewer reliability. For permitted research datasets, supply `--dataset` and `--themes` and choose a private output path.

## Repository guide

| Path | Responsibility |
| --- | --- |
| `backend/` | API, authentication, storage, comparison, evidence validation, review events, and reports. |
| `frontend/` | Study pages, navigation, excerpt coding, evaluation, reporting, and support widget. |
| `scripts/` | Interview simulation, Gioia analysis, document exports, and offline evaluation harness. |
| `datasets/` | Explicitly synthetic demonstration manifest; keep private material outside tracked files. |
| `tests/` | Scoring, evidence, review state, isolation, permissions, reproducibility, and support regressions. |
| `supabase/` | Bootstrap schema and existing-installation upgrade. |
| `docs/` | [Audit](docs/RESEARCH_EVALUATION_AUDIT.md), [methodology](docs/EVALUATION_METHODOLOGY.md), [architecture](docs/EVALUATION_ARCHITECTURE.md), [case study](docs/PORTFOLIO_CASE_STUDY.md), and [validation](docs/VALIDATION.md). |
