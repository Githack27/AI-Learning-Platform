"""Consistent single-line UTC process logging for the internal Python backend."""
import logging
import time


class UTCFormatter(logging.Formatter):
    converter = time.gmtime

    def format(self, record):
        return super().format(record).replace("\r", "\\r").replace("\n", "\\n")
