"""Bounded input contracts for study evaluation, evidence and append-only review events."""
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, Field, StrictInt, model_validator
from backend.schemas import MaterialPermissions

CRITERIA = ("thematic_coverage", "factual_consistency", "response_specificity", "contradictions", "missing_themes")

class ThemeCriterion(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    terms: list[str] = Field(..., min_length=1, max_length=20)

    @model_validator(mode="after")
    def nonempty_terms(self):
        self.name = self.name.strip()
        self.terms = list(dict.fromkeys(t.strip() for t in self.terms))
        if not self.name or any(not t or len(t) > 160 for t in self.terms):
            raise ValueError("Theme names and search terms must be nonempty and at most 160 characters.")
        return self

class EvaluationCreate(BaseModel):
    comparison_id: str
    themes: list[ThemeCriterion] = Field(default_factory=list, max_length=50)

class EvidenceReference(BaseModel):
    source_id: str
    start: int = Field(..., ge=0)
    end: int = Field(..., gt=0)
    quote: str = Field(..., min_length=1, max_length=10000)

class AnnotationCreate(BaseModel):
    evidence: EvidenceReference
    note: str = Field(..., min_length=1, max_length=5000)

class CodeCreate(BaseModel):
    @model_validator(mode="after")
    def meaningful_labels(self):
        for name in ("first_order_concept", "second_order_theme", "aggregate_dimension"):
            if not getattr(self, name).strip():
                raise ValueError("Code labels cannot be blank.")
        return self

    first_order_concept: str = Field(..., min_length=1, max_length=300)
    second_order_theme: str = Field(..., min_length=1, max_length=300)
    aggregate_dimension: str = Field(..., min_length=1, max_length=300)
    evidence: list[EvidenceReference] = Field(..., min_length=1, max_length=30)

class ReviewCreate(BaseModel):
    target_code_id: str | None = None
    decision: Literal["accept", "modify", "reject", "judgment"]
    modified_code: CodeCreate | None = None
    scores: dict[str, StrictInt] = Field(default_factory=dict)
    note: str = Field(..., min_length=1, max_length=5000)
    evidence: list[EvidenceReference] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def review_shape(self):
        if any(key not in CRITERIA or type(value) is not int or not 0 <= value <= 4 for key, value in self.scores.items()):
            raise ValueError("Use rubric criteria and integer scores from 0 to 4.")
        if self.decision == "judgment":
            if self.target_code_id or self.modified_code or not self.scores:
                raise ValueError("A judgment needs criterion scores and no target code.")
        elif not self.target_code_id:
            raise ValueError("A code decision needs a target code.")
        if (self.decision == "modify") != (self.modified_code is not None):
            raise ValueError("Only a modify decision requires a replacement code.")
        return self

class ReviewerGrant(BaseModel):
    reviewer_user_id: UUID

class DatasetInterview(MaterialPermissions):
    name: str = Field(..., min_length=1, max_length=160)
    kind: Literal["reference", "ai"]
    content: str = Field(..., min_length=1, max_length=1000000)
    generation_metadata: dict = Field(default_factory=dict)

class DatasetImport(BaseModel):
    label: str = Field(..., min_length=1, max_length=200)
    origin: Literal["synthetic", "permitted_research", "original_28x28"]
    authorization_note: str = Field(..., min_length=1, max_length=2000)
    interviews: list[DatasetInterview] = Field(..., min_length=1, max_length=100)

    @model_validator(mode="after")
    def provenance_required(self):
        if not self.authorization_note.strip():
            raise ValueError("A dataset provenance or authorization note is required.")
        for item in self.interviews:
            if self.origin == "synthetic" and item.material_kind != "synthetic":
                raise ValueError("Synthetic datasets may contain only synthetic material.")
            if self.origin != "synthetic" and not item.permission_note.strip():
                raise ValueError("Research imports require an authorization record for every interview.")
        if self.origin == "original_28x28":
            if sum(i.kind == "reference" for i in self.interviews) != 28 or sum(i.kind == "ai" for i in self.interviews) != 28:
                raise ValueError("Original 28x28 imports require exactly 28 reference and 28 AI interviews.")
        return self
