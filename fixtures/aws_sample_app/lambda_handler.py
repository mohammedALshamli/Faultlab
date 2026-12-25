"""Minimal FaultLab AWS sample Lambda handler deployed against local AWS emulators."""

from __future__ import annotations

import json


def handler(event: dict[str, object], context: object = None) -> dict[str, object]:
    _ = context
    order_id = str(event.get("order_id", "ord-001"))
    amount_usd = float(str(event.get("amount_usd", "0.0")))
    return {
        "statusCode": 200,
        "body": json.dumps(
            {
                "status": "processed_in_local_emulator",
                "order_id": order_id,
                "amount_usd": amount_usd,
                "evidence_kind": "SIMULATED",
            }
        ),
    }
