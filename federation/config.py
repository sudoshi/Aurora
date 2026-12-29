"""
Federation relay configuration.

All settings can be overridden via environment variables with the
FEDERATION_ prefix (e.g., FEDERATION_PORT=8200).
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class FederationSettings(BaseSettings):
    app_name: str = "Aurora Federation Relay"
    host: str = "0.0.0.0"
    port: int = 8200

    # mTLS
    tls_cert_path: str = ""
    tls_key_path: str = ""
    tls_ca_cert_path: str = ""  # CA bundle for verifying peer certificates
    require_mtls: bool = True

    # Registry
    registry_file: str = "registry.json"

    # Relay
    relay_timeout: int = 30
    max_peers: int = 50
    max_query_fan_out: int = 10

    # Security
    allowed_query_types: list[str] = ["similarity", "aggregate_stats"]
    max_results_per_peer: int = 100
    min_k_anonymity: int = 5  # Minimum patients before returning aggregate

    # Identity: signs outbound queries and responses
    institution_id: str = ""
    signing_key_path: str = ""  # File holding a hex Ed25519 private key

    # Shared secret for this instance's own callers (query and peer admin
    # endpoints). Required once a signing key or the responder is configured.
    local_api_token: str = ""

    # Responder: answers peers from a local de-identified snapshot
    respond_enabled: bool = False
    local_cohort_path: str = ""
    respond_similarity_threshold: float = 0.7
    respond_rate_limit_per_hour: int = 60
    audit_log_path: str = ""  # Append-only JSONL; empty = application log only

    model_config = SettingsConfigDict(env_file=".env", env_prefix="FEDERATION_")


settings = FederationSettings()
