# From AI interview simulation to evidence-based research evaluation

## Research question

The project asks whether AI-simulated interviews preserve the thematic signals of human reference interviews, and where they omit nuance, specificity or context. The product brief references a 28-human/28-AI interview study. Its original protocol, participant transcripts, authorization records and measured outcomes were not available in this workspace, so this case study does not claim to reproduce that study or recover its findings.

The actionable product question was: **How can a researcher inspect AI interview behavior against authorized reference material, retain independent interpretations, and export a transparent research record?**

## Starting point

Qualitative AI Studio already supported studies, protocols, personas, guides, stored transcripts, AI simulations, structured comparison payloads and Gioia-oriented analysis. It also integrated with a separate Customer Ticket Agent. The comparison interface showed useful thematic cards, but model quotes lacked source validation, field completeness was presented as “confidence,” and researcher notes existed only in browser storage. Gioia analysis requested fixed theme counts and returned free text. Simulation model/prompt settings were not retained as a durable research record.

Those gaps made generated output difficult to evaluate as evidence. An attractive thematic hierarchy alone could not establish grounding, reviewer agreement or equivalence to human research.

## Product solution

The product now follows **Study → Protocol → Interviews → Comparison → Evaluation → Report**. Supporting persona, guide and simulation tools remain available without crowding the main journey.

The new Evaluation section builds on the existing comparison and Gioia outputs. It freezes source material and criteria; checks quotes against exact character offsets; supports first-order concepts, second-order themes and aggregate dimensions; and records accept/modify/reject decisions under each reviewer's authenticated identity. Reviewers can disagree, revise their own decisions and preserve the full history.

Local comparison and review work without sending participant material to a model. External use requires recorded authorization. Model runs retain exact messages, versions, parameters, input snapshots and timestamps. Researchers can compare saved versions and export editable reports plus the underlying evaluation data, with automated aids visibly separate from human judgments.

## Measured findings: implementation validation only

The bundled dataset is explicitly synthetic: one handwritten fictional reference and two handwritten AI-output fixtures. It contains **no research participants and no live model responses**. The test deliberately omits childcare from fixture A and includes it in fixture B.

Both versions use the same reference and three criteria: Travel (`transport`, `bus`), Care (`childcare`), and Waiting (`wait`, `weeks`).

| Fixture | Reference themes matched in AI answers | Literal coverage | Missing theme |
| --- | ---: | ---: | --- |
| A | 2 of 3 | 66.7% | Care |
| B | 3 of 3 | 100% | None by the configured literal terms |

These values are calculated by the [offline harness](../scripts/evaluate_research.py) and preserved in [the machine-readable findings](synthetic-evaluation-results.json), including source/manifest hashes and exact excerpt references. Re-running the harness produces the same result. The apparent difference is engineered fixture behavior, not a measured improvement in a model or prompt.

The implementation validation suite passes **35 Python unit/integration tests**, including the five existing support-chat bridge tests. Coverage includes cross-study rejection, private-source external-use gates, exact evidence references, invalid AI quotes, reuse of comparison/Gioia suggestions, independent reviewer disagreement and revision history, exports, upload limits, authenticated access, repeated simulation provenance and concurrent local review writes.

A synthetic-only browser walkthrough verified opening an evaluation, locating an excerpt, saving an annotation, creating a code, accepting it, recording a human rubric judgment, viewing two fixture versions side by side and downloading the underlying JSON. No live participant material, model request or production identity was used in that walkthrough.

SQL syntax and JavaScript module syntax were checked. A live Supabase schema application, live model output quality, real authentication-provider integration and a usability study were not measured by these checks. The prepared database upgrade remains unapplied.

## Decisions and tradeoffs

- **Evidence before confidence:** exact source matches replace field-completeness confidence badges. A verified quote can still support a poor interpretation, so researcher review remains necessary.
- **Independent review before consensus:** append-only decisions expose differences rather than overwriting them or inferring agreement.
- **Coverage without equivalence:** literal matching is useful for an inspectable baseline, but semantic accuracy, saturation, truth and generalizability need separate evidence. No composite equivalence score is generated.
- **Private by default:** permission to store or review a transcript does not imply permission to send it externally or publish it. Public evaluation-report export is blocked because notes and prompt snapshots can remain sensitive.
- **Extend the application:** comparison/Gioia payloads, existing auth, storage adapters, simulation exports and the separate ticket-agent bridge remain the integration points.

## Limitations and next research work

There are no measured findings here about the original 28×28 study, participant populations, real-model thematic validity, reviewer reliability, task completion time or research efficiency. Those would require authorized material, a documented sampling design, an appropriate independent coding process and a sufficiently sized evaluation.

A subsequent study can import the original 28-reference/28-AI material only when available and authorized, freeze a codebook, run independent review, examine repeated model versions and report the resulting evidence and disagreements. The product supplies an auditable workflow for that work; it does not substitute for it.

See the [audit](RESEARCH_EVALUATION_AUDIT.md), [methodology](EVALUATION_METHODOLOGY.md) and [architecture decisions](EVALUATION_ARCHITECTURE.md) for implementation details and operational constraints. Nothing was deployed as part of this work.

The separate Customer Ticket Agent also builds successfully and passes all **9 Node regression tests** in an isolated source copy. See the [validation record](VALIDATION.md) for commands, environment details and the limits of these checks.


Release update (December 11, 2026): the authorized additive database upgrade was subsequently applied and its schema/permissions verified. Existing research-table access controls were preserved. This operational release adds no participant findings or live-model measurements; the findings above remain synthetic implementation validation. See the release section of the [validation record](VALIDATION.md).
