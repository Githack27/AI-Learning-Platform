"""Subprocess CLI entrypoint for bounded offline assessment PDF processing."""
import json
import resource
import sys

from .service import MAX_BYTES, extract_scan, render_paper

resource.setrlimit(resource.RLIMIT_AS, (560 * 1024 * 1024, 560 * 1024 * 1024))
resource.setrlimit(resource.RLIMIT_CPU, (180, 180))
resource.setrlimit(resource.RLIMIT_FSIZE, (32 * 1024 * 1024, 32 * 1024 * 1024))
raw = sys.stdin.buffer.read(MAX_BYTES + 1)
if len(raw) > MAX_BYTES:
    sys.exit(1)
try:
    if sys.argv[1] == 'paper':
        sys.stdout.buffer.write(render_paper(json.loads(raw)))
    elif sys.argv[1] == 'ocr':
        sys.stdout.write(json.dumps(extract_scan(raw)))
    else:
        sys.exit(1)
except Exception:
    # No answers, PDF bytes, keys, or raw parser diagnostics in logs.
    sys.exit(1)
