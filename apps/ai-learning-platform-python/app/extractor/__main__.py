"""Subprocess CLI entrypoint for bounded offline document extraction."""
import argparse
import json
import resource
import sys

from .service import MAX_BYTES, extract, extract_bytes

try:
    resource.setrlimit(resource.RLIMIT_AS, (680 * 1024 * 1024, 680 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CPU, (55, 55))
    parser = argparse.ArgumentParser()
    parser.add_argument('--mime')
    args = parser.parse_args()
    if args.mime:
        raw = sys.stdin.buffer.read(MAX_BYTES + 1)
        print(json.dumps(extract_bytes(raw, args.mime)))
    else:
        payload = json.loads(sys.stdin.buffer.read(29 * 1024 * 1024))
        print(json.dumps(extract(payload)))
except Exception:
    print(json.dumps({'error': 'Document could not be safely extracted. Check the format, encryption and size limits.'}))
    sys.exit(1)
