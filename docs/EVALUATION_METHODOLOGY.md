# Evaluation methodology and limitations

## Purpose

Evaluate the relationship between a reference interview and an AI-simulated interview, using a documented codebook, exact evidence, independent researcher judgments and reproducible inputs. Simulations can help develop protocols and investigate model behavior. They do not constitute human participant research, and this product does not establish equivalence between them.

## Researcher journey

1. **Study:** create/select a study. All comparison inputs and evaluations must belong to it.
2. **Protocol:** save the study context, interview guidance, consistency rules and analysis focus. Persona and guide preparation remain available as supporting steps.
3. **Interviews:** add a permitted reference or private participant transcript for local review; generate explicitly authorized simulations or import authorized AI material. Repeated runs (1–5) share a batch ID and have independent records.
4. **Comparison:** pair reference and AI records using the existing comparison screen. Local pairing makes no external model call. External comparison is optional and requires recorded source authorization for both inputs.
5. **Evaluation:** specify literal theme terms, annotate selected excerpts, code concepts/themes/dimensions, and independently assess the five criteria. Existing comparison and structured Gioia suggestions are checked against full stored text before appearing as codes.
6. **Report:** inspect human judgments, evidence and limitations; compare model/prompt versions against the same reference and criteria; export editable Markdown/HTML plus full JSON data.

The synthetic example imports one fictional reference and two handwritten AI-output fixtures and prepares evaluations for both versions. These are test materials, not generated interviews or study findings.

## Consistent criteria

Evaluation method version: `evaluation-1.0`.

| Criterion | Local automated aid | Human judgment |
| --- | --- | --- |
| Thematic coverage | Case-insensitive literal-term matches with word boundaries. Denominator is the configured themes actually found in the reference; numerator is those also found in AI answers. | Assess semantic coverage, depth, nuance and relevance using excerpts. |
| Factual consistency | No automatic truth score. Flag selected numerical/absolute claims and compare explicitly stated age to a recorded persona age. | Verify claims against authorized reference material. Distinguish factual inconsistency from differing lived experience. |
| Response specificity | Descriptive word counts and numeric-detail counts, separately for reference and AI. No automatic quality score. | Assess concrete examples, context and appropriate detail. Length or numbers alone do not imply quality. |
| Contradictions | Human review required; selected persona-age conflicts produce a verification flag. | Record within-interview and persona/protocol contradictions, including supporting excerpts. |
| Missing themes | List themes matched in the reference but not the AI answer text. | Check for paraphrases, important omissions, false matches and unanticipated themes. |

For Q:/A: formatted sources, only A: spans count as thematic coverage evidence. Reference free text may include interviewer speech, so reviewers must inspect context. This parser does not infer arbitrary speaker labels. A theme absent from the reference is excluded from the coverage denominator. With no reference-matched themes the ratio is `null` (unassessed), never a perfect score. Terms and theme names are frozen with an evaluation; create another evaluation to change criteria.

Human ratings use a separate 0–4 ordinal rubric: **0 no support, 1 limited, 2 mixed, 3 substantial, 4 strong support** for the desired property. Higher means better coverage, consistency and specificity, fewer contradictions, and fewer missing themes. Leave a criterion unassessed if evidence is insufficient. Scores require an excerpt and explanatory note. Rubric scores are subjective ordinal judgments, not calibrated numerical measures and not averaged into an “equivalence score.”

## Coding and evidence

Each code retains a first-order concept, second-order theme, aggregate dimension, origin and one or more exact excerpts. Human labels may use participant language while second-order themes and dimensions express researcher interpretation. The product supports a Gioia-oriented workflow; it does not certify methodological validity merely by producing a three-level hierarchy.

References contain source ID, start/end Unicode **code-point** offsets, and the exact quote. Source text and SHA-256 hashes are frozen at evaluation creation. JavaScript selection offsets are converted from UTF-16 units to code points. Every incoming reference is checked against the evaluation snapshot. Later transcript edits cannot silently change existing evidence. A source ID from another evaluation is rejected.

Existing AI `theme_review` suggestions are eligible only when a supplied excerpt is an exact contiguous substring. An invalid suggestion is retained as a validation warning and excluded as evidence. Codes with at least one valid excerpt can remain eligible even if another proposed excerpt was invalid; the warning remains visible. Code labels and interpretations themselves still require review. Legacy narrative quotes are not automatically parsed into trusted evidence.

## Independent reviewers

The study owner grants evaluation access to an existing authenticated user ID and can revoke it. Members can read evaluations and add annotations, human codes and their own judgments. They cannot import data, create owner comparisons/evaluations or grant access. Existing study asset endpoints remain owner-only. Membership does not confer access to other studies or an owner's other assets.

Accept/modify/reject decisions are append-only events. A modification stores its own replacement hierarchy and supporting evidence; it does not overwrite the original suggestion or another reviewer's choice. Each reviewer has a current latest decision per code and a latest overall rubric submission; history is retained. A later rubric submission replaces that reviewer's current overall submission, so include all criteria intended to remain current. Different current decisions, replacements or score sets are shown as disagreement. No forced consensus, statistical reliability or inter-rater coefficient is inferred.

## Quality checks and their limits

URLs, DOI-like text and selected author/year citation patterns are flagged as **unverified citations**. Numeric percentage and absolute claims are **unsupported-claim candidates**. A conflicting first-person numeric age is a **persona-age inconsistency candidate**. These are review prompts, not evidence that a citation is invented or a claim false. The system performs no web lookup and cannot establish citation existence or factual truth. Semantic contradictions, job/background inconsistencies and implicit persona drift need human review. A clean flag list does not establish accuracy.

## Material authorization

- Existing and newly saved transcripts default to `private`, external use off and public use off.
- Local comparison, evaluation, coding and reporting do not call external models.
- External comparison and Gioia require explicit stored `external_model_allowed` plus a nonblank permission note for every source sent. Simulation requires a per-request attestation covering persona, guide and protocol; outputs default to private, not public-safe.
- External persona/guide extraction requires explicit authorization; local preparation is the default. File text extraction remains local.
- Authorization notes are researcher attestations, not independently verified consent documents. Remove identifiers and ensure consent scope yourself. Content pasted into support chat or other tools remains subject to those tools' disclosure rules; do not paste private participant transcripts there.
- Public evaluation-report export is blocked because researcher notes, prompts and persona snapshots may contain private material even when excerpts are public. Use the checked synthetic fixture/harness results for public demonstrations. Private authenticated exports contain research data and must be handled accordingly.
- The standalone legacy NiceGUI comparison workflow requires an adjacent `<source-file>.permissions.json` containing `material_kind`, `permission_note` and `external_model_allowed: true` for each file sent. Its single-user interface is not the multiuser evaluation product.

## Dataset import and original study

Upload a JSON manifest matching `backend/evaluation_schemas.py:DatasetImport`; see `datasets/synthetic-evaluation.json`. Origins are `synthetic`, `permitted_research` or `original_28x28`. Every research interview needs an authorization record; each source has independent external/public permissions. An `original_28x28` manifest must contain exactly 28 reference and 28 AI interviews and an authorization note. This checks structure and an attestation, not authenticity. Do not label recreated or synthetic content as original study material.

Imported generation metadata is marked importer-attested and not independently verified. Unknown model/date/settings remain unknown. Import never calls a model. Invalid manifests are rejected before writing. The storage adapter has no multi-record transaction: a storage outage during an otherwise valid import can leave child records; inspect the study and retry only missing material. No original 28×28 dataset is bundled or claimed as reproduced.

## Reproducibility and interpretation

Native simulation records include requested model, prompt-template version, temperature/token limit, protocol content hash, exact protocol/persona/guide snapshots, exact per-turn messages, a prompt hash, generation time and provider model/ID/fingerprint when supplied. Version 1 uses isolated answers; version 2 retains prior answers. Record variations across repeated runs; do not treat one simulation as representative of a model.

Controlled version comparisons require the same reference hash and theme criteria. The UI warns when they differ. Provider model aliases, stochastic sampling and provider changes can still prevent identical regeneration. Human ratings, thematic interpretation, population generalization, utility and saturation require an appropriate study design and adequate independent evidence beyond this tool.
