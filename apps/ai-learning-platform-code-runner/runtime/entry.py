import os
import runpy
import sys

if os.getuid() != 10001 or os.getgid() != 10001:
    sys.exit(126)
sys.path.insert(0, "/opt/runner")
from security import restrict_student

restrict_student()
runpy.run_path("/opt/runner/runner.py", run_name="__main__")
