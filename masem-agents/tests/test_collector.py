import json
import unittest

from masem_agent.collector import parse_telemetry


class ParseTelemetryTests(unittest.TestCase):
    def test_normalizes_read_only_sensor_payload(self):
        payload = json.dumps(
            {
                "measuredAt": "2026-12-13T10:00:00Z",
                "voltageV": 230.2,
                "currentA": 1.25,
                "powerKw": 0.28775,
                "energyKwh": 12.5,
                "quality": "valid",
            }
        ).encode()

        result = parse_telemetry(
            "masem/v1/sites/north-campus/devices/GW-NORTH-019/telemetry",
            payload,
        )

        self.assertEqual(result["siteSlug"], "north-campus")
        self.assertEqual(result["deviceId"], "GW-NORTH-019")
        self.assertEqual(result["powerKw"], 0.28775)
        self.assertTrue(result["measuredAt"].endswith("+00:00"))

    def test_rejects_bad_topics_timestamps_values_and_oversized_payloads(self):
        valid = {
            "measuredAt": "2026-12-13T10:00:00Z",
            "powerKw": 0.1,
            "quality": "valid",
        }
        topic = "masem/v1/sites/north-campus/devices/GW-NORTH-019/telemetry"

        invalid_cases = [
            ("other/topic", valid, b""),
            (topic, {**valid, "measuredAt": "not-a-date"}, b""),
            (topic, {**valid, "measuredAt": "2026-12-13T10:00:00"}, b""),
            (topic, {**valid, "powerKw": -1}, b""),
            (topic, {**valid, "powerKw": float("nan")}, b""),
            (topic, {**valid, "powerKw": float("inf")}, b""),
            (topic, {**valid, "powerKw": 10000000}, b""),
            (topic, {**valid, "powerKw": True}, b""),
            (topic, {**valid, "quality": "invalid"}, b""),
            (topic, valid, b"x" * 8193),
            (topic, valid, b"[" * 1500 + b"0" + b"]" * 1500),
        ]
        for invalid_topic, body, raw in invalid_cases:
            with self.subTest(topic=invalid_topic, payload_length=len(raw)):
                payload = raw or json.dumps(body).encode()
                with self.assertRaises(ValueError):
                    parse_telemetry(invalid_topic, payload)


if __name__ == "__main__":
    unittest.main()
