"""Evidence-linked evaluation; deterministic aids are never human research judgments."""
import hashlib
import json
import re
from collections import defaultdict
from backend.storage import utc_now
from backend.evaluation_schemas import CRITERIA

METHOD_VERSION = "evaluation-1.0"
LIMITATIONS = [
    "AI-simulated interviews are synthetic material, not participant testimony. No equivalence to human research is established.",
    "Keyword coverage measures literal matches, not semantic validity, saturation, truth, or generalizability. Reference text without Q:/A: turn markers includes interviewer text; review its context.",
    "Factual consistency, contradictions, and persona/citation flags require human verification against permitted sources. Absence of flags is not evidence of accuracy.",
    "Reviewer decisions remain independent; disagreements are retained and no consensus or reliability coefficient is inferred.",
    "Model runs are stochastic. Versioned inputs aid reproduction but cannot guarantee identical provider outputs.",
]

def digest(value):
    return hashlib.sha256((value if isinstance(value, str) else json.dumps(value, sort_keys=True, ensure_ascii=False)).encode()).hexdigest()

def simulation_text(simulation):
    return "\n".join(f"Q: {item.get('question', '')}\nA: {item.get('answer', '')}" for item in simulation["responses"])

def excerpt(source, start, end):
    return {"source_id": source["source_id"], "start": start, "end": end, "quote": source["content"][start:end]}

def validate_reference(ref, sources):
    source = next((s for s in sources if s["source_id"] == ref["source_id"]), None)
    if not source or not 0 <= ref["start"] < ref["end"] <= len(source["content"]):
        raise ValueError("Excerpt source or offsets are invalid for this evaluation.")
    if source["content"][ref["start"]:ref["end"]] != ref["quote"]:
        raise ValueError("Excerpt must match the stored source exactly (Unicode character offsets).")
    return ref

def locate_quote(source, quote):
    if not isinstance(quote, str) or not quote.strip():
        return None
    start = source["content"].find(quote)
    return excerpt(source, start, start + len(quote)) if start >= 0 else None

def term_evidence(source, terms):
    # Questions are context, never evidence that an interview answer covered a theme.
    text = source["content"]
    spans = [(0, len(text))]
    if source["kind"] == "ai" or re.search(r"^Q: .*\nA: ", text, re.M):
        spans = [(m.start(1), m.end(1)) for m in re.finditer(r"^A: ([\s\S]*?)(?=\nQ: |\Z)", text, re.M)]
    refs = []
    for term in terms:
        for begin, end in spans:
            match = re.search(r"(?<!\w)" + re.escape(term) + r"(?!\w)", text[begin:end], re.I)
            if match:
                start = max(begin, begin + match.start() - 70)
                stop = min(end, begin + match.end() + 100)
                refs.append(excerpt(source, start, stop))
                break
    return list({(r["start"], r["end"]): r for r in refs}.values())

def assess(sources, themes, persona=None):
    reference, ai = sources
    comparisons = []
    for theme in themes:
        real_refs = term_evidence(reference, theme["terms"])
        ai_refs = term_evidence(ai, theme["terms"])
        comparisons.append({"theme": theme["name"], "terms": theme["terms"], "reference_evidence": real_refs,
                            "ai_evidence": ai_refs, "missing_from_ai": bool(real_refs and not ai_refs)})
    present = [t for t in comparisons if t["reference_evidence"]]
    missing = [t["theme"] for t in present if not t["ai_evidence"]]
    flags = []
    text = ai["content"]
    answer_spans = [(m.start(1), m.end(1)) for m in re.finditer(r"^A: ([\s\S]*?)(?=\nQ: |\Z)", text, re.M)]
    checks = [
        ("unverified_citation", r"https?://\S+|\bdoi:\s*\S+|\b[A-Z][a-z]+ et al\.?\s*\(?\d{4}\)?"),
        ("unsupported_claim_candidate", r"[^\n.!?]*(?:\b\d+(?:\.\d+)?%|\b(?:everyone|always|never|proven)\b)[^\n.!?]*"),
    ]
    for category, pattern in checks:
        for match in list(re.finditer(pattern, text, re.I))[:50]:
            if match.group().strip() and any(start <= match.start() < end for start, end in answer_spans):
                flags.append({"kind": category, "status": "needs_human_verification", "evidence": excerpt(ai, match.start(), match.end())})
    if persona and persona.get("age"):
        for match in re.finditer(r"\bI(?: am|'m) (\d{1,3})(?: years old)?\b", text, re.I):
            if int(match.group(1)) != persona["age"] and any(start <= match.start() < end for start, end in answer_spans):
                flags.append({"kind": "persona_age_inconsistency", "status": "needs_human_verification", "expected_age": persona["age"], "evidence": excerpt(ai, match.start(), match.end())})
    specificity = {}
    for source in sources:
        answer_text = source["content"] if source["kind"] != "ai" else "\n".join(m.group(1) for m in re.finditer(r"^A: ([\s\S]*?)(?=\nQ: |\Z)", source["content"], re.M))
        specificity[source["kind"]] = {"word_count": len(answer_text.split()), "numeric_detail_count": len(re.findall(r"\b\d+\b", answer_text))}
    return {"assessor": "deterministic_local", "method_version": METHOD_VERSION, "themes": comparisons,
            "criteria": {"thematic_coverage": {"matched_reference_themes": len(present) - len(missing), "reference_themes": len(present), "ratio": (len(present) - len(missing)) / len(present) if present else None},
                         "missing_themes": {"names": missing}, "response_specificity": specificity,
                         "factual_consistency": {"score": None, "status": "human_review_required"},
                         "contradictions": {"score": None, "status": "human_review_required"}}, "flags": flags}

def normalize_suggestions(payload, sources):
    """Extend comparison/Gioia theme_review; only verified literal evidence is eligible."""
    codes, warnings = [], []
    items = payload.get("theme_review", [])
    if not isinstance(items, list):
        return [], [{"reason": "invalid_theme_review_shape"}]
    for index, item in enumerate(items[:100]):
        if not isinstance(item, dict):
            continue
        refs = []
        for key, source in zip(("real_evidence", "ai_evidence"), sources):
            if item.get(key):
                ref = locate_quote(source, item[key])
                if ref:
                    refs.append(ref)
                else:
                    warnings.append({"theme_index": index, "field": key, "reason": "suggested_quote_not_in_source"})
        if refs:
            concepts = item.get("first_order_concepts") or [refs[0]["quote"][:200]]
            if not isinstance(concepts, list):
                concepts = [str(concepts)]
            for concept in concepts[:20]:
                codes.append({"first_order_concept": str(concept)[:300], "second_order_theme": str(item.get("theme") or "Unassigned")[:300],
                              "aggregate_dimension": str(item.get("dimension") or "Unassigned")[:300], "evidence": refs, "origin": "ai_suggested"})
    return codes, warnings

class EvaluationService:
    def __init__(self, research):
        self.research = research
        self.storage = research.storage

    def study_access(self, study_id, user_id, owner_only=False):
        study = self.storage.get_item("studies", study_id)
        if not study or (study.get("owner_user_id") != user_id and (owner_only or user_id not in study.get("reviewer_user_ids", []))):
            raise PermissionError("Study is unavailable to this researcher.")
        return study

    def grant_reviewer(self, study_id, user_id, reviewer_id):
        study = self.study_access(study_id, user_id, owner_only=True)
        study["reviewer_user_ids"] = sorted(set(study.get("reviewer_user_ids", []) + [reviewer_id]))
        self.storage.upsert_item("studies", study)
        return {"reviewer_user_ids": study["reviewer_user_ids"]}

    def list_evaluations(self, study_id, user_id):
        study = self.study_access(study_id, user_id)
        return self.research.list_collection("evaluations", study["owner_user_id"], study_id)

    def get(self, evaluation_id, user_id):
        record = self.storage.get_item("evaluations", evaluation_id)
        if not record:
            raise ValueError("Evaluation not found.")
        self.study_access(record["study_id"], user_id)
        return record

    def workspace(self, evaluation_id, user_id):
        record = self.get(evaluation_id, user_id)
        result = dict(record)
        for name in ("codes", "annotations", "reviews"):
            result[name] = self.storage.list_items("evaluation_" + name, {"evaluation_id": evaluation_id, "owner_user_id": record["owner_user_id"]})
        # Each reviewer has their own latest decision, while all events are preserved.
        latest = {}
        for event in sorted(result["reviews"], key=lambda e: (e["created_at"], e["id"])):
            latest[(event["reviewer_user_id"], event.get("target_code_id") or "judgment")] = event
        result["current_reviews"] = list(latest.values())
        groups = defaultdict(list)
        for event in latest.values():
            groups[event.get("target_code_id") or "judgment"].append(event)
        result["disagreements"] = [{"target": target, "review_ids": [e["id"] for e in events]} for target, events in groups.items()
                                   if len({json.dumps({k: e.get(k) for k in ("decision", "scores", "modified_code")}, sort_keys=True) for e in events}) > 1]
        return result

    def create(self, study_id, user_id, data):
        self.study_access(study_id, user_id, owner_only=True)
        comparison = self.research.get_item("comparisons", data["comparison_id"], user_id)
        if comparison.get("study_id") != study_id:
            raise ValueError("Comparison belongs to another study.")
        transcript = self.research.get_item("transcripts", comparison["transcript_id"], user_id)
        simulation = self.research.get_item("simulations", comparison["simulation_id"], user_id)
        self.research.assert_study_scope(study_id, transcript, simulation)
        sources = []
        for kind, collection, item, content in (("reference", "transcripts", transcript, transcript["content"]), ("ai", "simulations", simulation, simulation_text(simulation))):
            sources.append({"source_id": f"{collection}:{item['id']}", "record_id": item["id"], "collection": collection, "kind": kind,
                            "label": item.get("name") or item.get("provenance", {}).get("source_label") or f"AI-generated interview {item['id'][:8]}", "content": content, "sha256": digest(content),
                            "permissions": {k: item.get(k, default) for k, default in (("material_kind", "private"), ("permission_note", ""), ("external_model_allowed", False), ("public_demo_allowed", False))},
                            "provenance": item.get("provenance", {"status": "legacy_metadata_unavailable"})})
        themes = data["themes"]
        names = [t["name"].casefold() for t in themes]
        if len(names) != len(set(names)):
            raise ValueError("Theme names must be unique.")
        persona = self.research.get_item("personas", simulation["persona_id"], user_id) if simulation.get("persona_id") else None
        assessment = assess(sources, themes, persona)
        codes, warnings = normalize_suggestions(comparison.get("payload", {}), sources)
        # Reuse structured output from the existing Gioia endpoint, when available.
        analyses = [a for a in self.research.list_collection("gioia_analyses", user_id, study_id) if a["simulation_id"] == simulation["id"]]
        for analysis in analyses:
            extra, issues = normalize_suggestions(analysis.get("payload", {}), sources)
            codes.extend(extra)
            warnings.extend(issues)
        record = self.storage.upsert_item("evaluations", {"study_id": study_id, "owner_user_id": user_id,
                 "comparison_id": comparison["id"], "method_version": METHOD_VERSION, "sources": sources,
                 "theme_criteria": themes, "automated_assessment": assessment, "validation_warnings": warnings,
                 "limitations": LIMITATIONS, "comparison_snapshot": comparison.get("payload", {}), "gioia_analysis_ids": [a["id"] for a in analyses]})
        for code in codes:
            self.add_event(record, "codes", code, user_id)
        return self.workspace(record["id"], user_id)

    def add_event(self, record, kind, data, user_id):
        return self.storage.upsert_item("evaluation_" + kind, {**data, "evaluation_id": record["id"], "study_id": record["study_id"], "owner_user_id": record["owner_user_id"], "reviewer_user_id": user_id})

    def annotate(self, evaluation_id, user_id, data):
        record = self.get(evaluation_id, user_id)
        validate_reference(data["evidence"], record["sources"])
        return self.add_event(record, "annotations", data, user_id)

    def code(self, evaluation_id, user_id, data):
        record = self.get(evaluation_id, user_id)
        for ref in data["evidence"]:
            validate_reference(ref, record["sources"])
        return self.add_event(record, "codes", {**data, "origin": "human_authored"}, user_id)

    def review(self, evaluation_id, user_id, data):
        record = self.get(evaluation_id, user_id)
        if data.get("target_code_id"):
            code = self.storage.get_item("evaluation_codes", data["target_code_id"], {"evaluation_id": evaluation_id, "owner_user_id": record["owner_user_id"]})
            if not code:
                raise ValueError("Code is not part of this evaluation.")
        refs = data.get("evidence", []) + (data.get("modified_code") or {}).get("evidence", [])
        if data["decision"] == "judgment" and not refs:
            raise ValueError("Human scores require supporting excerpt references.")
        for ref in refs:
            validate_reference(ref, record["sources"])
        return self.add_event(record, "reviews", data, user_id)

    def import_dataset(self, study_id, user_id, data):
        self.study_access(study_id, user_id, owner_only=True)
        if sum(len(i["content"].encode()) for i in data["interviews"]) > self.research.max_material_bytes:
            raise ValueError("Dataset exceeds the configured upload limit.")
        # The complete input is validated before any records are written; no model is called.
        imported = []
        for item in data["interviews"]:
            permissions = {k: item[k] for k in ("material_kind", "permission_note", "external_model_allowed", "public_demo_allowed")}
            provenance = {"origin": data["origin"], "source_label": item["name"], "dataset_label": data["label"], "authorization_note": data["authorization_note"], "imported_at": utc_now().isoformat(), "imported_by": user_id, "supplied_generation_metadata": item["generation_metadata"], "metadata_verification": "importer_attested_not_independently_verified"}
            if item["kind"] == "reference":
                record = self.research.save_transcript(item["name"], item["content"], user_id, "dataset_import", study_id, provenance=provenance, **permissions)
            else:
                record = self.storage.upsert_item("simulations", {"study_id": study_id, "owner_user_id": user_id,
                         "persona_id": None, "question_guide_id": None, "protocol_id": None,
                         "responses": [{"question": "Imported AI-generated interview", "answer": item["content"]}], **permissions, "provenance": provenance})
            imported.append({"id": record["id"], "kind": item["kind"]})
        return self.storage.upsert_item("evaluation_datasets", {"owner_user_id": user_id, "study_id": study_id,
               "label": data["label"], "origin": data["origin"], "authorization_note": data["authorization_note"], "interviews": imported})

    def export(self, evaluation_id, user_id, audience="private"):
        workspace = self.workspace(evaluation_id, user_id)
        if audience == "public":
            for source in workspace["sources"]:
                current = self.storage.get_item(source["collection"], source["record_id"], {"owner_user_id": workspace["owner_user_id"], "study_id": workspace["study_id"]})
                for permissions in (source["permissions"], current or {}):
                    if not permissions.get("public_demo_allowed") or not permissions.get("permission_note", "").strip():
                        raise PermissionError("Public demonstration export requires explicit permission for every source.")
            # Reviewer notes and protocol/persona snapshots are private even for public source material.
            raise PermissionError("Public evaluation reports include private researcher notes. Use the synthetic harness findings for public demonstrations.")
        workspace["exported_at"] = utc_now().isoformat()
        workspace["audience"] = audience
        return workspace


def report_markdown(workspace):
    lines = ["# Research evaluation report", f"Evaluation: {workspace['id']}", f"Method: {workspace['method_version']}",
             "This is a descriptive evaluation, not evidence of equivalence between AI interviews and human participant research.",
             "## Sources and reproducibility"]
    for source in workspace["sources"]:
        lines += [f"### {source['label']} ({'AI-generated material' if source['kind'] == 'ai' else 'Reference material'})",
                  f"Source ID: {source['source_id']}; SHA-256: {source['sha256']}",
                  "Provenance: " + json.dumps(source["provenance"], ensure_ascii=False),
                  "Permissions: " + json.dumps(source["permissions"], ensure_ascii=False)]
    lines += ["## Automated assessment — unreviewed aids", json.dumps(workspace["automated_assessment"]["criteria"], indent=2), "## Thematic comparison"]
    for theme in workspace["automated_assessment"]["themes"]:
        lines += [f"### {theme['theme']}", f"Missing from AI by literal terms: {theme['missing_from_ai']}"]
        for key in ("reference_evidence", "ai_evidence"):
            for ref in theme[key]:
                lines.append(f"- {key}: [{ref['source_id']}:{ref['start']}–{ref['end']}] {ref['quote']}")
    lines += ["## Evidence-linked codes (suggestions require reviewer decisions)"]
    for code in workspace["codes"]:
        lines += [f"### {code['id']} — {code['origin']}", f"{code['first_order_concept']} → {code['second_order_theme']} → {code['aggregate_dimension']}"]
        for ref in code["evidence"]:
            lines.append(f"- [{ref['source_id']}:{ref['start']}–{ref['end']}] {ref['quote']}")
    lines += ["## Human reviewer notes and decision history"]
    if not workspace["reviews"]:
        lines.append("No human judgments recorded. Automated output has not been validated by a researcher.")
    for event in workspace["reviews"]:
        lines.append(json.dumps(event, ensure_ascii=False))
    lines += ["## Annotations", json.dumps(workspace["annotations"], indent=2, ensure_ascii=False),
              "## Reviewer disagreements", json.dumps(workspace["disagreements"], indent=2),
              "## Quality flags and invalid suggested excerpts", json.dumps(workspace["automated_assessment"]["flags"] + workspace["validation_warnings"], indent=2),
              "## Limitations"] + ["- " + note for note in workspace["limitations"]]
    lines += ["## Source appendix (private research export)"]
    for source in workspace["sources"]:
        lines += [f"### {source['source_id']}", source["content"]]
    return "\n\n".join(lines) + "\n"
