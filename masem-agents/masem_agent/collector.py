import json
import logging
import math
import os
import re
import uuid
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

LOGGER = logging.getLogger("masem.telemetry")
TOPIC_PATTERN = re.compile(
    r"^masem/v1/sites/([a-z0-9]+(?:-[a-z0-9]+)*)/devices/([A-Za-z0-9_-]{1,64})/telemetry$"
)
MAX_PAYLOAD_BYTES = 8192
MEASUREMENT_LIMITS = {
    "voltageV": 999999.99,
    "currentA": 99999.999,
    "powerKw": 9999999.999,
    "energyKwh": 999999999.999,
}


def parse_telemetry(topic: str, payload: bytes) -> dict:
    match = TOPIC_PATTERN.fullmatch(topic)
    if not match:
        raise ValueError("Unexpected MASEM telemetry topic.")
    if len(payload) > MAX_PAYLOAD_BYTES:
        raise ValueError("Telemetry payload exceeds the size limit.")

    try:
        body = json.loads(payload)
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as error:
        raise ValueError("Telemetry payload must be valid JSON.") from error
    if not isinstance(body, dict):
        raise ValueError("Telemetry payload must be a JSON object.")

    measured_at = body.get("measuredAt")
    if not isinstance(measured_at, str):
        raise ValueError("measuredAt must be an ISO-8601 timestamp.")
    try:
        timestamp = datetime.fromisoformat(measured_at.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError("measuredAt must be an ISO-8601 timestamp.") from error
    if timestamp.tzinfo is None:
        raise ValueError("measuredAt must include a timezone.")

    def measurement(name: str, required: bool = False):
        value = body.get(name)
        if value is None and not required:
            return None
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{name} must be a non-negative number.")
        if value > MEASUREMENT_LIMITS[name] or not math.isfinite(value) or value < 0:
            raise ValueError(f"{name} must be a non-negative number.")
        return float(value)

    quality = body.get("quality")
    if quality not in ("valid", "estimated"):
        raise ValueError("quality must be 'valid' or 'estimated'.")

    return {
        "siteSlug": match.group(1),
        "deviceId": match.group(2),
        "measuredAt": timestamp.isoformat(),
        "voltageV": measurement("voltageV"),
        "currentA": measurement("currentA"),
        "powerKw": measurement("powerKw", required=True),
        "energyKwh": measurement("energyKwh"),
        "quality": quality,
    }


def forward_reading(api_url: str, token: str, reading: dict) -> None:
    request = Request(
        f"{api_url.rstrip('/')}/api/telemetry",
        data=json.dumps(reading).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urlopen(request, timeout=5) as response:
        if response.status != 201:
            raise RuntimeError(f"Telemetry API returned HTTP {response.status}.")


def main() -> None:
    import paho.mqtt.client as mqtt

    broker_host = os.environ.get("MQTT_HOST", "").strip()
    ingest_token = os.environ.get("TELEMETRY_INGEST_TOKEN", "")
    api_url = os.environ.get("MASEM_API_URL", "http://127.0.0.1:8081")
    broker_port = int(os.environ.get("MQTT_PORT", "1883"))
    broker_username = os.environ.get("MQTT_USERNAME", "")
    broker_password = os.environ.get("MQTT_PASSWORD", "")
    tls_enabled = os.environ.get("MQTT_TLS", "false").lower() == "true"

    if not broker_host:
        raise SystemExit("MQTT_HOST is required.")
    if len(ingest_token) < 32:
        raise SystemExit("TELEMETRY_INGEST_TOKEN must contain at least 32 characters.")
    if os.environ.get("NODE_ENV") == "production" and (
        not broker_username or not broker_password or not tls_enabled
    ):
        raise SystemExit("Production MQTT requires broker credentials and TLS.")

    client = mqtt.Client(
        callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"masem-readonly-{uuid.uuid4().hex[:12]}",
    )
    if broker_username:
        client.username_pw_set(broker_username, broker_password)
    if tls_enabled:
        client.tls_set()

    def on_connect(connection, _userdata, _flags, reason_code, _properties):
        if reason_code != 0:
            LOGGER.error("MQTT connection was rejected: %s", reason_code)
            return
        result, _message_id = connection.subscribe(
            "masem/v1/sites/+/devices/+/telemetry", qos=1
        )
        if result != mqtt.MQTT_ERR_SUCCESS:
            LOGGER.error("Could not subscribe to the read-only telemetry topic.")
            return
        LOGGER.info("Connected to MQTT and subscribed to read-only telemetry.")

    def on_message(_client, _userdata, message):
        try:
            reading = parse_telemetry(message.topic, message.payload)
            forward_reading(api_url, ingest_token, reading)
            LOGGER.info(
                "Stored telemetry for site %s device %s.",
                reading["siteSlug"],
                reading["deviceId"],
            )
        except (ValueError, RuntimeError, HTTPError, URLError, TimeoutError) as error:
            LOGGER.error("Telemetry message was not stored: %s", error)

    client.on_connect = on_connect
    client.on_message = on_message
    LOGGER.info("Starting read-only MASEM telemetry collector.")
    client.connect(broker_host, broker_port, keepalive=60)
    client.loop_forever(retry_first_connection=True)


if __name__ == "__main__":
    logging.basicConfig(
        level=os.environ.get("LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    main()
