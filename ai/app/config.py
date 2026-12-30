from typing import Literal, Self

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Aurora AI (Abby)"
    debug: bool = False
    ai_service_token: SecretStr = SecretStr("")
    metrics_token: str = ""
    database_url: str = "postgresql://localhost/aurora"
    model_cache_dir: str = "/app/models"

    # Ollama configuration (for MedGemma and other LLMs)
    ollama_base_url: str = ""
    ollama_model: str = ""
    ollama_timeout: int = 120

    # Synthetic and unconfigured deployments use only structured features.
    fingerprint_encoder: Literal["structured", "sapbert", "ollama"] = "structured"

    # SapBERT model (for embedding generation)
    sapbert_model: str = "cambridgeltl/SapBERT-from-PubMedBERT-fulltext"

    # Ariadne concept mapping configuration
    ariadne_vocab_schema: str = "omop"

    # Memory settings
    memory_intent_stack_max_depth: int = 3
    memory_intent_expiry_turns: int = 10
    memory_summarization_threshold: float = 0.7
    memory_context_budget_working: int = 1500
    memory_context_budget_page: int = 500
    memory_context_budget_live: int = 800
    memory_context_budget_episodic: int = 400
    memory_context_budget_semantic: int = 600
    memory_context_budget_institutional: int = 200
    memory_profile_calibration_min_interactions: int = 5
    memory_profile_decay_factor: float = 0.85

    # Claude API (hybrid LLM routing)
    claude_api_key: str = ""
    claude_model: str = "claude-sonnet-4-20250514"
    claude_max_tokens: int = 4096
    claude_timeout: int = 60

    # Google Gemini. Its free tier may use what it receives to improve Google's
    # products, so a key is accepted only where every record is synthetic.
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-4-hydrogen"
    gemini_timeout: int = 60
    gemini_max_output_tokens: int = 8192
    gemini_daily_requests: int = 500
    gemini_daily_tokens: int = 2_000_000
    synthetic_data_only: bool = False

    # PHI sanitization (data governance)
    phi_detection_enabled: bool = True
    phi_block_on_detection: bool = True

    # BioMCP evidence retrieval (PubMed / trials / variants)
    biomcp_enabled: bool = False

    # Cost controls (budget enforcement)
    cloud_monthly_budget_usd: float = 500.0
    cloud_budget_alert_thresholds: list[float] = [0.50, 0.80, 0.95]
    cloud_budget_cutoff_threshold: float = 0.95

    # Knowledge graph
    knowledge_cache_ttl: int = 3600
    knowledge_cache_prefix: str = "abby:kg:"
    knowledge_max_traversal_depth: int = 5
    knowledge_vocab_schema: str = "vocab"
    knowledge_cdm_schema: str = "cdm"

    # Opt-in only. Approval to export a cohort does not enable outbound queries.
    federation_enabled: bool = False
    federation_relay_url: str = ""
    federation_local_api_token: str = ""
    federation_institution_id: str = ""
    federation_query_approved_sources: str = ""

    # Agency (tool execution)
    agency_api_base_url: str = ""
    agency_plan_expiry_seconds: int = 600
    agency_rate_limit_low: int = 20
    agency_rate_limit_medium: int = 10
    agency_rate_limit_high: int = 3

    # Institutional intelligence
    institutional_faq_threshold: int = 3
    institutional_staleness_days: int = 180
    institutional_max_suggestions: int = 3

    @field_validator("ollama_model", "claude_model", "gemini_model")
    @classmethod
    def require_explicit_version(cls, value: str) -> str:
        value = value.strip()
        if value.lower().endswith((":latest", "-latest")) or value.lower() == "latest":
            raise ValueError("Choose a versioned model identifier.")
        return value

    @model_validator(mode="after")
    def validate_model_config(self) -> Self:
        if not self.ollama_model:
            # Disable local inference if a legacy installation supplies
            # the address alone. Never select an implicit default model.
            self.ollama_base_url = ""
        elif ":" not in self.ollama_model.split("/")[-1] or self.ollama_model.endswith(
            ":"
        ):
            raise ValueError("OLLAMA_MODEL requires an explicit version tag.")
        if self.fingerprint_encoder == "ollama" and not self.ollama_base_url:
            raise ValueError("Ollama fingerprints require an explicit host and model.")
        if self.claude_api_key and not self.claude_model:
            raise ValueError("CLAUDE_MODEL is required for a configured provider.")
        if self.gemini_api_key.get_secret_value():
            if not self.synthetic_data_only:
                raise ValueError("GEMINI_API_KEY requires SYNTHETIC_DATA_ONLY=true.")
            if not self.gemini_model:
                raise ValueError("GEMINI_MODEL is required for a configured provider.")
        return self

    model_config = SettingsConfigDict(env_file=".env")


settings = Settings()


def active_model() -> str:
    """The model that answers, for attribution next to its output."""
    if settings.gemini_api_key.get_secret_value():
        return settings.gemini_model
    return settings.ollama_model
