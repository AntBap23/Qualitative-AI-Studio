from datetime import datetime
from typing import Literal
from typing import Any

from pydantic import BaseModel, Field, field_validator, model_validator


class StudyBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    description: str = ""


class StudyCreate(StudyBase):
    pass


class StudyRecord(StudyBase):
    id: str
    reviewer_user_ids: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class StudyProtocolBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    shared_context: str = ""
    interview_style_guidance: str = ""
    consistency_rules: str = ""
    analysis_focus: str = ""


class StudyProtocolCreate(StudyProtocolBase):
    study_id: str | None = None
    pass


class StudyProtocol(StudyProtocolBase):
    id: str
    study_id: str | None = None
    created_at: datetime
    updated_at: datetime


class PersonaBase(BaseModel):
    name: str
    age: int | None = None
    job: str = "Professional"
    education: str = "Not specified"
    personality: str = "Not specified"
    original_text: str = ""
    opinions: dict[str, str] = Field(default_factory=dict)


class PersonaCreate(PersonaBase):
    study_id: str | None = None
    pass


class PersonaExtractRequest(BaseModel):
    external_model_authorized: bool = False
    text: str
    suggested_name: str | None = None


class PersonaRecord(PersonaBase):
    id: str
    study_id: str | None = None
    created_at: datetime
    updated_at: datetime


class QuestionExtractRequest(BaseModel):
    external_model_authorized: bool = False
    text: str
    improve_with_ai: bool = False


class QuestionGuideCreate(BaseModel):
    name: str
    questions: list[str]
    study_id: str | None = None


class QuestionGuideRecord(BaseModel):
    id: str
    name: str
    questions: list[str]
    study_id: str | None = None
    created_at: datetime
    updated_at: datetime


class MaterialPermissions(BaseModel):
    material_kind: Literal["private", "permitted", "synthetic"] = "private"
    permission_note: str = Field("", max_length=2000)
    external_model_allowed: bool = False
    public_demo_allowed: bool = False

    @model_validator(mode="after")
    def require_permission_record(self):
        if (self.material_kind == "permitted" or self.external_model_allowed or self.public_demo_allowed) and not self.permission_note.strip():
            raise ValueError("Record the authorization or synthetic provenance before allowing reuse.")
        return self


class TranscriptCreate(MaterialPermissions):
    name: str = Field(..., min_length=1, max_length=160)
    content: str = Field(..., min_length=1, max_length=1000000)
    source_type: str = "text"
    study_id: str | None = None


class TranscriptRecord(MaterialPermissions):
    provenance: dict[str, Any] = Field(default_factory=dict)
    id: str
    name: str
    content: str
    source_type: str = "text"
    study_id: str | None = None
    created_at: datetime
    updated_at: datetime


class SimulationRequest(BaseModel):
    persona_id: str
    question_guide_id: str
    protocol_id: str | None = None
    study_id: str | None = None
    model: str = Field("gpt-3.5-turbo", min_length=1, max_length=120)
    prompt_version: Literal["interview-v1", "interview-v2"] = "interview-v2"
    temperature: float = Field(0.7, ge=0, le=2)
    max_answer_tokens: int = Field(500, ge=50, le=4000)
    repetitions: int = Field(1, ge=1, le=5)
    inputs_authorized: bool = False


class SimulationResponse(BaseModel):
    id: str
    persona_id: str | None = None
    question_guide_id: str | None = None
    protocol_id: str | None = None
    study_id: str | None = None
    responses: list[dict[str, Any]]
    created_at: datetime
    provenance: dict[str, Any] = Field(default_factory=dict)
    repetitions: list[dict[str, Any]] = Field(default_factory=list)


class GioiaAnalysisRequest(BaseModel):
    simulation_id: str
    protocol_id: str | None = None
    study_id: str | None = None


class GioiaAnalysisResponse(BaseModel):
    id: str
    simulation_id: str
    protocol_id: str | None = None
    study_id: str | None = None
    markdown: str
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class ComparisonRequest(BaseModel):
    transcript_id: str
    simulation_id: str
    protocol_id: str | None = None
    study_id: str | None = None
    assessment_mode: Literal["local", "external"] = "local"


class ComparisonResponse(BaseModel):
    id: str
    transcript_id: str
    simulation_id: str
    protocol_id: str | None = None
    study_id: str | None = None
    payload: dict[str, Any]
    created_at: datetime


class SupportTicketBase(BaseModel):
    customer_name: str = Field(..., min_length=1, max_length=120)
    customer_email: str = Field(..., min_length=3, max_length=180)
    product_area: str = Field("General workspace", min_length=1, max_length=120)
    category: Literal["bug", "account", "billing", "feature", "research-workflow", "other"] = "other"
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    subject: str = Field(..., min_length=1, max_length=180)
    description: str = Field(..., min_length=10, max_length=5000)
    study_id: str | None = None

    @field_validator("customer_email")
    @classmethod
    def normalize_customer_email(cls, value: str) -> str:
        email = value.strip().lower()
        if "@" not in email or email.startswith("@") or email.endswith("@"):
            raise ValueError("Enter a valid customer email address.")
        return email


class SupportTicketCreate(SupportTicketBase):
    pass


class SupportTicketRecord(SupportTicketBase):
    id: str
    status: Literal["new", "triaged", "waiting_on_customer", "resolved"]
    ai_summary: str = ""
    suggested_response: str = ""
    next_action: str = ""
    escalation_required: bool = False
    tags: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class UploadTextResponse(BaseModel):
    text: str


class HealthResponse(BaseModel):
    status: str
    storage_backend: str


class AuthCredentialsBase(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        email = value.strip().lower()
        if "@" not in email or email.startswith("@") or email.endswith("@"):
            raise ValueError("Enter a valid email address.")
        return email


class AuthSignInRequest(AuthCredentialsBase):
    password: str


class AuthSignUpRequest(AuthCredentialsBase):
    password: str

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        password = value or ""
        if len(password) < 12:
            raise ValueError("Password must be at least 12 characters.")
        if password.strip() != password:
            raise ValueError("Password cannot start or end with spaces.")
        return password


class AuthUserResponse(BaseModel):
    id: str
    email: str | None = None
    role: str | None = None


class AuthSessionResponse(BaseModel):
    authenticated: bool
    user: AuthUserResponse | None = None
    message: str | None = None


class UserDataConsentUpdateRequest(BaseModel):
    status: Literal["accepted", "declined"]


class UserDataConsentResponse(BaseModel):
    status: Literal["pending", "accepted", "declined"]
    allows_analytics: bool
    consented_at: datetime | None = None
    updated_at: datetime | None = None
