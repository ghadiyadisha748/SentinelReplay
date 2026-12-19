"""Central configuration loader for SentinelReplay."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _parse_bool(value: str | None, default: bool = False) -> bool:
    """Convert environment string values into a boolean."""
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


DEFAULT_POLICY: dict[str, Any] = {
    "policy_id": "default",
    "high_risk_tools": ["export_all_users", "delete_order"],
    "external_check_tools": ["send_email"],
    # Zero-Trust Allowlist: only explicitly listed tools are TRUSTED; everything else defaults to UNTRUSTED
    "trusted_tools": ["get_order_status"],
    "allowed_email_domains": ["company.com", "customer-demo.com", "shopper.com"],
    "max_identical_repeats": 3,
    "max_steps_per_run": 15,
}


@dataclass(frozen=True)
class Settings:
    """Runtime settings for AWS mode and local fallback mode."""

    use_aws: bool = field(default_factory=lambda: _parse_bool(os.getenv("USE_AWS"), False))
    aws_region: str = field(default_factory=lambda: os.getenv("AWS_REGION", "us-east-1"))
    bedrock_model_id: str = field(
        default_factory=lambda: os.getenv("BEDROCK_MODEL_ID", "us.amazon.nova-lite-v1:0")
    )
    s3_bucket: str = field(
        default_factory=lambda: os.getenv("S3_BUCKET", "sentinel-replay-snapshots-dev")
    )
    ddb_runs_table: str = field(
        default_factory=lambda: os.getenv("DDB_RUNS_TABLE", "SentinelRuns")
    )
    ddb_steps_table: str = field(
        default_factory=lambda: os.getenv("DDB_STEPS_TABLE", "SentinelSteps")
    )
    ddb_policies_table: str = field(
        default_factory=lambda: os.getenv("DDB_POLICIES_TABLE", "SentinelPolicies")
    )
    lambda_fn_name: str = field(
        default_factory=lambda: os.getenv("LAMBDA_FN_NAME", "SentinelReplaySupportTools")
    )
    cloudwatch_log_group: str = field(
        default_factory=lambda: os.getenv("CLOUDWATCH_LOG_GROUP", "/sentinelreplay/audit")
    )
    cloudwatch_log_stream: str = field(
        default_factory=lambda: os.getenv("CLOUDWATCH_LOG_STREAM", "circuit-breaker")
    )
    enable_bedrock_security_check: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("ENABLE_BEDROCK_SECURITY_CHECK"), False)
    )
    local_db_path: str = field(
        default_factory=lambda: os.getenv(
            "LOCAL_DB_PATH", str(BASE_DIR / ".local_snapshots" / "sentinel.db")
        )
    )


def get_settings() -> Settings:
    """Return a fresh Settings instance reflecting current environment variables."""
    return Settings()
