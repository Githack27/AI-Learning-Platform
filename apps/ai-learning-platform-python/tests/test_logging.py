import logging
import unittest

from app.logging_config import UTCFormatter


class LoggingTests(unittest.TestCase):
    def test_process_prefix_and_multiline_message(self):
        formatter = UTCFormatter(
            "%(asctime)s: [ed-python]: %(levelname)s %(message)s",
            datefmt="%Y-%m-%dT%H:%M:%SZ",
        )
        record = logging.LogRecord("worker", logging.INFO, "", 1, "Ready\nsecond line", (), None)
        record.created = 0
        result = formatter.format(record)
        self.assertEqual(result, "1970-01-01T00:00:00Z: [ed-python]: INFO Ready\\nsecond line")
