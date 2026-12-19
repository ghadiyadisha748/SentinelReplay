"""Provision AWS DynamoDB tables, S3 snapshot bucket, and CloudWatch audit log group."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

import boto3
from botocore.exceptions import ClientError

# Ensure project root is importable when running `python infra/setup_aws.py`
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.config import DEFAULT_POLICY, Settings, get_settings


def ensure_dynamodb_table(
    ddb_client: Any,
    table_name: str,
    key_schema: list[dict[str, str]],
    attr_defs: list[dict[str, str]],
) -> None:
    """Create a DynamoDB table in on-demand mode if it does not already exist."""
    try:
        ddb_client.describe_table(TableName=table_name)
        print(f"[OK] DynamoDB table already exists: {table_name}")
        return
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "ResourceNotFoundException":
            raise

    ddb_client.create_table(
        TableName=table_name,
        KeySchema=key_schema,
        AttributeDefinitions=attr_defs,
        BillingMode="PAY_PER_REQUEST",
    )
    waiter = ddb_client.get_waiter("table_exists")
    waiter.wait(TableName=table_name)
    print(f"[CREATED] DynamoDB table: {table_name}")


def seed_default_policy(ddb_resource: Any, table_name: str) -> None:
    """Insert the default Circuit Breaker policy if missing."""
    table = ddb_resource.Table(table_name)
    existing = table.get_item(Key={"policy_id": "default"}).get("Item")
    if existing:
        print("[OK] Default policy already seeded in SentinelPolicies")
        return
    table.put_item(Item=DEFAULT_POLICY)
    print("[SEEDED] Default policy in SentinelPolicies")


def ensure_s3_bucket(s3_client: Any, bucket: str, region: str) -> None:
    """Create the S3 snapshot bucket if missing (handling us-east-1 region rule)."""
    try:
        s3_client.head_bucket(Bucket=bucket)
        print(f"[OK] S3 bucket already exists: {bucket}")
        return
    except ClientError as exc:
        code = exc.response["Error"].get("Code", "")
        if code not in {"404", "NoSuchBucket"}:
            raise

    params: dict[str, Any] = {"Bucket": bucket}
    if region != "us-east-1":
        params["CreateBucketConfiguration"] = {"LocationConstraint": region}
    s3_client.create_bucket(**params)
    print(f"[CREATED] S3 snapshot bucket: {bucket}")


def ensure_cloudwatch_logs(logs_client: Any, log_group: str, log_stream: str) -> None:
    """Create the CloudWatch log group and audit stream if missing."""
    groups = logs_client.describe_log_groups(logGroupNamePrefix=log_group).get("logGroups", [])
    if not any(g["logGroupName"] == log_group for g in groups):
        logs_client.create_log_group(logGroupName=log_group)
        print(f"[CREATED] CloudWatch log group: {log_group}")
    else:
        print(f"[OK] CloudWatch log group already exists: {log_group}")

    streams = logs_client.describe_log_streams(
        logGroupName=log_group, logStreamNamePrefix=log_stream
    ).get("logStreams", [])
    if not any(s["logStreamName"] == log_stream for s in streams):
        logs_client.create_log_stream(logGroupName=log_group, logStreamName=log_stream)
        print(f"[CREATED] CloudWatch log stream: {log_stream}")
    else:
        print(f"[OK] CloudWatch log stream already exists: {log_stream}")


def verify_bedrock_access(settings: Settings) -> None:
    """Send a minimal Bedrock Converse probe to confirm model access."""
    client = boto3.client("bedrock-runtime", region_name=settings.aws_region)
    resp = client.converse(
        modelId=settings.bedrock_model_id,
        messages=[{"role": "user", "content": [{"text": "Reply with OK only."}]}],
        inferenceConfig={"maxTokens": 10, "temperature": 0.0},
    )
    text = resp["output"]["message"]["content"][0].get("text", "").strip()
    print(f"[OK] Amazon Bedrock ({settings.bedrock_model_id}) responded: {text}")


def provision_all(settings: Settings, check_bedrock: bool = False) -> None:
    """Provision all AWS DynamoDB, S3, and CloudWatch resources for SentinelReplay."""
    session = boto3.Session(region_name=settings.aws_region)
    ddb_client = session.client("dynamodb")
    ddb_resource = session.resource("dynamodb")
    s3_client = session.client("s3")
    logs_client = session.client("logs")

    ensure_dynamodb_table(
        ddb_client,
        settings.ddb_runs_table,
        [{"AttributeName": "run_id", "KeyType": "HASH"}],
        [{"AttributeName": "run_id", "AttributeType": "S"}],
    )
    ensure_dynamodb_table(
        ddb_client,
        settings.ddb_steps_table,
        [
            {"AttributeName": "run_id", "KeyType": "HASH"},
            {"AttributeName": "step_index", "KeyType": "RANGE"},
        ],
        [
            {"AttributeName": "run_id", "AttributeType": "S"},
            {"AttributeName": "step_index", "AttributeType": "N"},
        ],
    )
    ensure_dynamodb_table(
        ddb_client,
        settings.ddb_policies_table,
        [{"AttributeName": "policy_id", "KeyType": "HASH"}],
        [{"AttributeName": "policy_id", "AttributeType": "S"}],
    )
    seed_default_policy(ddb_resource, settings.ddb_policies_table)
    ensure_s3_bucket(s3_client, settings.s3_bucket, settings.aws_region)
    ensure_cloudwatch_logs(logs_client, settings.cloudwatch_log_group, settings.cloudwatch_log_stream)

    if check_bedrock:
        verify_bedrock_access(settings)


def main() -> None:
    parser = argparse.ArgumentParser(description="Provision AWS infrastructure for SentinelReplay.")
    parser.add_argument(
        "--verify-bedrock",
        action="store_true",
        help="Also send a minimal Converse test message to verify Amazon Bedrock model access.",
    )
    args = parser.parse_args()
    settings = get_settings()
    provision_all(settings, check_bedrock=args.verify_bedrock)


if __name__ == "__main__":
    main()
