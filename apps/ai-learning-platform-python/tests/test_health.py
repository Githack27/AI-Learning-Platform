import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

from app.main import app


class HealthTests(unittest.TestCase):
    def test_liveness_has_no_external_dependency(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/health").status_code, 200)

    def test_readiness_checks_all_dependencies_without_inference(self):
        response = httpx.Response(200, request=httpx.Request("GET", "http://test/health"))
        with TestClient(app) as client:
            with patch.object(app.state.redis, "ping", new=AsyncMock(return_value=True)), patch.object(app.state.http, "get", new=AsyncMock(return_value=response)) as get:
                result = client.get("/ready")
                self.assertEqual(result.status_code, 200)
                self.assertTrue(all(result.json()["dependencies"].values()))
                self.assertEqual(get.await_count, 2)

    def test_readiness_fails_closed_and_does_not_leak_connection_errors(self):
        with TestClient(app) as client:
            with patch.object(app.state.redis, "ping", new=AsyncMock(side_effect=RuntimeError("private connection credentials"))), patch.object(app.state.http, "get", new=AsyncMock(side_effect=httpx.ConnectError("down"))):
                response = client.get("/ready")
                self.assertEqual(response.status_code, 503)
                self.assertEqual(response.json()["status"], "unavailable")
                self.assertNotIn("credentials", response.text)


if __name__ == "__main__":
    unittest.main()
