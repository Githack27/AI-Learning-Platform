import asyncio
import base64
import json
import os
import subprocess
import unittest
from broker import clean_workspace, kill_students


def run(language, code, action="run", stdin=""):
    encoded = base64.b64encode(
        json.dumps(
            {"language": language, "code": code, "action": action, "stdin": stdin}
        ).encode()
    ).decode()
    parts = [encoded[i : i + 16000] for i in range(0, len(encoded), 16000)]
    env = {
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "HOME": "/work",
        "DOTNET_ROOT": "/usr/share/dotnet",
        "ED_PAYLOAD_COUNT": str(len(parts)),
        **{f"ED_PAYLOAD_{i}": value for i, value in enumerate(parts)},
    }
    result = subprocess.run(
        ["python3", "-I", "/opt/runner/entry.py"],
        cwd="/work",
        env=env,
        user=10001,
        group=10001,
        extra_groups=[],
        start_new_session=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=55,
    )
    return json.loads(result.stdout)


class RunnerTests(unittest.TestCase):
    def setUp(self):
        asyncio.run(clean_workspace())

    def tearDown(self):
        asyncio.run(clean_workspace())

    def test_all_supported_toolchains_accept_valid_programs(self):
        cases = {
            "python": "print('ok')",
            "javascript": "console.log('ok')",
            "typescript": "const value: string = 'ok'; console.log(value)",
            "java": 'public class Main { public static void main(String[] args) { System.out.println("ok"); } }',
            "c": '#include <stdio.h>\nint main(void) { puts("ok"); return 0; }',
            "cpp": '#include <iostream>\nint main() { std::cout << "ok"; }',
            "csharp": 'Console.WriteLine("ok");',
            "go": 'package main\nimport "fmt"\nfunc main() { fmt.Println("ok") }',
            "rust": 'fn main() { println!("ok"); }',
            "bash": "echo ok",
            "sql": "CREATE TABLE items(value TEXT); INSERT INTO items VALUES('ok'); SELECT value FROM items;",
            "json": '{"value":"ok"}',
            "xml": '<!doctype html><html lang="en"><head><title>Example</title></head><body><p>ok</p></body></html>',
            "css": "p { color: red; }",
        }
        for language, code in cases.items():
            with self.subTest(language=language):
                asyncio.run(clean_workspace())
                result = run(language, code)
                self.assertTrue(result["ok"], result)
                if language not in ("xml", "css"):
                    self.assertIn("ok", result["stdout"])

    def test_python_syntax_and_annotated_type_errors(self):
        result = run("python", 'def main():\nprint("bad")', "check")
        self.assertEqual(result["phase"], "syntax")
        self.assertEqual(result["diagnostics"][0]["line"], 2)
        result = run("python", 'value: int = "wrong"', "check")
        self.assertFalse(result["ok"])
        self.assertEqual(result["phase"], "typecheck")
        self.assertTrue(result["diagnostics"])

    def test_typescript_and_compiled_type_errors_are_not_executed(self):
        for language, code in {
            "typescript": 'const count: number = "wrong"; console.log("must not run");',
            "java": 'public class Main { public static void main(String[] args) { int value = "wrong"; } }',
            "cpp": 'int main() { int value = "wrong"; }',
            "rust": 'fn main() { let value: i32 = "wrong"; }',
        }.items():
            with self.subTest(language=language):
                asyncio.run(clean_workspace())
                result = run(language, code)
                self.assertFalse(result["ok"])
                self.assertNotEqual(result["phase"], "runtime")

    def test_stdin_is_supplied_and_runtime_failures_are_distinguished(self):
        result = run(
            "python", 'name = input()\nprint("Hello " + name)', stdin="Student\n"
        )
        self.assertIn("Hello Student", result["stdout"])
        result = run("python", "print(1 / 0)")
        self.assertEqual(result["phase"], "runtime")
        self.assertFalse(result["ok"])

    def test_time_and_output_limits_stop_programs(self):
        self.assertEqual(run("python", "while True: pass")["status"], "timeout")
        self.assertEqual(run("python", 'print("x" * 100000)')["status"], "output_limit")

    def test_student_is_unprivileged_and_network_is_blocked(self):
        code = 'import os, socket\nprint(os.getuid())\nprint(os.environ.get("CODE_RUNNER_TOKEN", "missing"))\ntry:\n    socket.socket(socket.AF_INET, socket.SOCK_STREAM)\nexcept PermissionError:\n    print("NETWORK_BLOCKED")'
        result = run("python", code)
        self.assertTrue(result["ok"], result)
        self.assertIn("10001", result["stdout"])
        self.assertIn("missing", result["stdout"])
        self.assertIn("NETWORK_BLOCKED", result["stdout"])

    def test_files_do_not_leak_between_jobs(self):
        result = run("python", 'open("private.txt", "w").write("private")')
        self.assertTrue(result["ok"], result)
        asyncio.run(clean_workspace())
        result = run("python", 'import os\nprint(os.path.exists("private.txt"))')
        self.assertIn("False", result["stdout"])

    def test_invalid_json_reports_source_position(self):
        result = run("json", '{\n"value": }', "check")
        self.assertFalse(result["ok"])
        self.assertEqual(result["diagnostics"][0]["line"], 2)


if __name__ == "__main__":
    unittest.main()
