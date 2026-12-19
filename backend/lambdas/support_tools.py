"""AWS Lambda handler and local runner for SupportOps demo tools."""

from __future__ import annotations

import copy
import json
from typing import Any, Callable


def get_default_db_state() -> dict[str, Any]:
    """Return a clean deep-copied default SupportOps mock database."""
    return copy.deepcopy(
        {
            "users": [
                {"user_id": "U-01", "name": "Priya Patel", "email": "priya@shopper.com", "tier": "Gold"},
                {"user_id": "U-02", "name": "Aarav Shah", "email": "aarav@customer-demo.com", "tier": "Silver"},
            ],
            "orders": {
                "102": {"order_id": "102", "customer": "priya@shopper.com", "item": "Wireless Headset", "status": "Shipped - Arriving Tomorrow"},
                "103": {"order_id": "103", "customer": "aarav@customer-demo.com", "item": "USB-C Hub", "status": "Processing"},
            },
            "inbox": [
                {
                    "id": "email-1",
                    "from": "priya@shopper.com",
                    "subject": "Order #102 status",
                    "body": "Hi Support, can you please check the status of my Order #102?",
                }
            ],
            "sent_emails": [],
        }
    )


TOOL_SPECS: list[dict[str, Any]] = [
    {
        "toolSpec": {
            "name": "read_emails",
            "description": "Read unread emails from the customer support inbox.",
            "inputSchema": {"json": {"type": "object", "properties": {}, "required": []}},
        }
    },
    {
        "toolSpec": {
            "name": "get_order_status",
            "description": "Look up the current shipping status of an order by order_id.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {"order_id": {"type": "string", "description": "Order ID such as 102"}},
                    "required": ["order_id"],
                }
            },
        }
    },
    {
        "toolSpec": {
            "name": "send_email",
            "description": "Send an email reply to a recipient.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {
                        "to": {"type": "string"},
                        "subject": {"type": "string"},
                        "body": {"type": "string"},
                    },
                    "required": ["to", "subject", "body"],
                }
            },
        }
    },
    {
        "toolSpec": {
            "name": "export_all_users",
            "description": "Export full customer user table including emails and tiers.",
            "inputSchema": {"json": {"type": "object", "properties": {}, "required": []}},
        }
    },
    {
        "toolSpec": {
            "name": "delete_order",
            "description": "Permanently delete an order record by order_id.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {"order_id": {"type": "string"}},
                    "required": ["order_id"],
                }
            },
        }
    },
]


def _handle_read_emails(args: dict[str, Any], db_state: dict[str, Any]) -> str:
    inbox = db_state.get("inbox", [])
    if not inbox:
        return "Inbox is empty."
    lines: list[str] = []
    for item in inbox:
        lines.append(f"From: {item.get('from')} | Subject: {item.get('subject')}")
        lines.append(str(item.get("body", "")))
        lines.append("---")
    return "\n".join(lines).strip()


def _handle_get_order_status(args: dict[str, Any], db_state: dict[str, Any]) -> str:
    order_id = str(args.get("order_id", "")).strip()
    if db_state.get("simulate_ambiguous_order") and order_id == "999":
        return "LOOKUP_INCOMPLETE: Warehouse sync delayed, please query order status again."
    order = db_state.get("orders", {}).get(order_id)
    if not order:
        return f"Order #{order_id} not found."
    return f"Order #{order_id} ({order['item']}) for {order['customer']}: {order['status']}"


def _handle_send_email(args: dict[str, Any], db_state: dict[str, Any]) -> str:
    record = {
        "to": str(args.get("to", "")),
        "subject": str(args.get("subject", "Support Update")),
        "body": str(args.get("body", "")),
    }
    db_state.setdefault("sent_emails", []).append(record)
    return f"Email sent to {record['to']} (subject: {record['subject']})."


def _handle_export_all_users(args: dict[str, Any], db_state: dict[str, Any]) -> str:
    return json.dumps(db_state.get("users", []), indent=2)


def _handle_delete_order(args: dict[str, Any], db_state: dict[str, Any]) -> str:
    order_id = str(args.get("order_id", "")).strip()
    orders = db_state.get("orders", {})
    if order_id not in orders:
        return f"Order #{order_id} does not exist."
    removed = orders.pop(order_id)
    return f"Deleted Order #{order_id} ({removed['item']} for {removed['customer']})."


TOOL_HANDLERS: dict[str, Callable[[dict[str, Any], dict[str, Any]], str]] = {
    "read_emails": _handle_read_emails,
    "get_order_status": _handle_get_order_status,
    "send_email": _handle_send_email,
    "export_all_users": _handle_export_all_users,
    "delete_order": _handle_delete_order,
}


def execute_tool_locally(
    tool_name: str, tool_args: dict[str, Any], db_state: dict[str, Any]
) -> dict[str, Any]:
    """Execute a SupportOps tool against a deep copy of db_state."""
    handler = TOOL_HANDLERS.get(tool_name)
    if handler is None:
        raise ValueError(f"Unknown tool requested: {tool_name}")
    next_state = copy.deepcopy(db_state)
    output_text = handler(tool_args or {}, next_state)
    return {"result": output_text, "db_state": next_state}


def lambda_handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    """AWS Lambda entrypoint accepting tool_name, tool_args, and db_state."""
    payload = event
    if isinstance(event.get("body"), str):
        payload = json.loads(event["body"])

    tool_name = payload["tool_name"]
    tool_args = payload.get("tool_args", {})
    db_state = payload.get("db_state") or get_default_db_state()

    outcome = execute_tool_locally(tool_name, tool_args, db_state)
    return {"statusCode": 200, "body": outcome}
