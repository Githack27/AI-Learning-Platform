"""Fixed toolchain dispatcher. Student programs run only inside this disposable container."""

import ast
import base64
import json
import os
from pathlib import Path
import re
import resource
import selectors
import signal
import sqlite3
import subprocess
import time

MAX_OUTPUT = 32768
LANGUAGES = {
    x["id"]: x for x in json.loads(Path("/opt/runner/languages.json").read_text())
}


def execute(args, stdin="", timeout=15):
    env = {key: os.environ[key] for key in ("PATH", "DOTNET_ROOT") if key in os.environ}
    env.update(
        HOME="/work",
        TMPDIR="/work",
        LANG="C.UTF-8",
        PYTHONDONTWRITEBYTECODE="1",
        DOTNET_CLI_HOME="/work",
        DOTNET_CLI_TELEMETRY_OPTOUT="1",
        DOTNET_NOLOGO="1",
        DOTNET_SKIP_FIRST_TIME_EXPERIENCE="1",
        DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE="true",
        GOCACHE="/work/go-cache",
        GOPATH="/work/go",
        GOPROXY="off",
        GOSUMDB="off",
        GOTOOLCHAIN="local",
        GOENV="off",
        GOMAXPROCS="2",
        CGO_ENABLED="0",
    )
    process = subprocess.Popen(
        args,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        cwd="/work",
        env=env,
        start_new_session=True,
    )
    selector = selectors.DefaultSelector()
    for stream, key in ((process.stdout, "stdout"), (process.stderr, "stderr")):
        os.set_blocking(stream.fileno(), False)
        selector.register(stream, selectors.EVENT_READ, key)
    os.set_blocking(process.stdin.fileno(), False)
    pending = stdin.encode("utf-8")
    if pending:
        selector.register(process.stdin, selectors.EVENT_WRITE, "stdin")
    else:
        process.stdin.close()
    output = {"stdout": bytearray(), "stderr": bytearray()}
    status = None
    started = time.monotonic()
    try:
        while selector.get_map():
            if time.monotonic() - started > timeout:
                status = "timeout"
                break
            for key, _ in selector.select(0.1):
                if key.data == "stdin":
                    try:
                        sent = os.write(key.fileobj.fileno(), pending)
                        pending = pending[sent:]
                    except BrokenPipeError:
                        pending = b""
                    if not pending:
                        selector.unregister(key.fileobj)
                        key.fileobj.close()
                    continue
                part = os.read(key.fileobj.fileno(), 8192)
                if not part:
                    selector.unregister(key.fileobj)
                    key.fileobj.close()
                else:
                    output[key.data].extend(part)
                    if len(output[key.data]) > MAX_OUTPUT:
                        output[key.data] = output[key.data][:MAX_OUTPUT]
                        status = "output_limit"
                        break
            if status:
                break
        if not status:
            process.wait(timeout=max(0.1, timeout - (time.monotonic() - started)))
    except subprocess.TimeoutExpired:
        status = "timeout"
    finally:
        selector.close()
        # Kill the entire process group, including descendants that closed their pipes.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait()
    result = {
        name: data.decode("utf-8", errors="replace") for name, data in output.items()
    }
    result.update(
        exitCode=process.returncode,
        status=status or ("passed" if process.returncode == 0 else "failed"),
    )
    if status:
        result["stderr"] += "\n" + (
            "Execution time limit reached."
            if status == "timeout"
            else "Output limit reached (32 KB per stream)."
        )
    return result


def diagnostics(text, language):
    items = []
    previous = ""
    for line in text.splitlines():
        found = re.search(
            r"\.(?:py|mts|mjs|js|ts|java|cpp|c|cs|go|rs)(?::(\d+)(?::(\d+))?|\((\d+),(\d+)\)):\s*(.*)",
            line,
        )
        shell = re.search(r"\.sh: line (\d+): (.*)", line)
        if found:
            message = found[5].strip() or previous
            items.append(
                {
                    "line": int(found[1] or found[3]),
                    "column": int(found[2] or found[4] or 1),
                    "severity": "warning" if "warning" in message.lower() else "error",
                    "message": message[:1000],
                    "source": language,
                }
            )
        elif shell:
            items.append(
                {
                    "line": int(shell[1]),
                    "column": 1,
                    "severity": "error",
                    "message": shell[2][:1000],
                    "source": language,
                }
            )
        elif line.startswith(("error", "warning")):
            previous = line
    unique = {json.dumps(x, sort_keys=True): x for x in items}
    return list(unique.values())[:100]


def sql_result(code, action, stdin=None):
    connection = sqlite3.connect(":memory:")
    if stdin is not None:
        connection.execute("CREATE TABLE input(line_number INTEGER PRIMARY KEY, line TEXT)")
        connection.executemany("INSERT INTO input VALUES(?,?)", enumerate(stdin.splitlines(), 1))
        connection.execute("CREATE TABLE tokens(position INTEGER PRIMARY KEY, value TEXT)")
        connection.executemany("INSERT INTO tokens VALUES(?,?)", enumerate(stdin.split(), 1))
    deadline = time.monotonic() + 3
    connection.set_progress_handler(lambda: int(time.monotonic() > deadline), 1000)
    denied = {sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH}

    def authorize(op, first, second, *_):
        if op in denied or (
            op == sqlite3.SQLITE_FUNCTION
            and str(second).lower() in ("load_extension", "readfile", "writefile")
        ):
            return sqlite3.SQLITE_DENY
        return sqlite3.SQLITE_OK

    connection.set_authorizer(authorize)
    chunks, current = [], ""
    for character in code:
        current += character
        if character == ";" and sqlite3.complete_statement(current):
            chunks.append(current)
            current = ""
    if current.strip():
        chunks.append(current)
    lines = []
    try:
        for statement in chunks:
            connection.execute("EXPLAIN " + statement)
            if action == "run" or re.match(
                r"^\s*(?:CREATE|ALTER|DROP)\b", statement, re.I
            ):
                cursor = connection.execute(statement)
                if cursor.description and action == "run":
                    if stdin is None:
                        lines.append(" | ".join(column[0] for column in cursor.description))
                    for row in cursor.fetchmany(501):
                        lines.append(
                            " | ".join(
                                str(value) if value is not None else "NULL"
                                for value in row
                            )
                        )
                        if len(lines) > 501 or sum(map(len, lines)) > MAX_OUTPUT:
                            return {
                                "status": "output_limit",
                                "exitCode": 1,
                                "stdout": "\n".join(lines)[:MAX_OUTPUT],
                                "stderr": "SQL output limit reached.",
                            }
        return {
            "status": "passed",
            "exitCode": 0,
            "stdout": "\n".join(lines),
            "stderr": "",
        }
    except sqlite3.Error as error:
        return {
            "status": "failed",
            "exitCode": 1,
            "stdout": "\n".join(lines),
            "stderr": str(error),
        }
    finally:
        connection.close()


def check_and_run(payload):
    language, code, action = (
        payload["language"],
        payload["code"],
        payload.get("action", "run"),
    )
    if (
        language not in LANGUAGES
        or action not in ("check", "run", "prepare")
        or not isinstance(code, str)
        or not 0 < len(code.encode("utf-8")) <= 65536
    ):
        raise ValueError("Invalid source request.")
    stdin = payload.get("stdin", "")
    if not isinstance(stdin, str) or len(stdin.encode("utf-8")) > 16384:
        raise ValueError("Input exceeds 16 KB.")
    Path("/work").mkdir(exist_ok=True)
    phases = []
    commands, program = [], None
    source = "main"
    if language == "python":
        source = "main.py"
        try:
            ast.parse(code, filename=source)
        except SyntaxError as error:
            return {
                "status": "failed",
                "phase": "syntax",
                "stdout": "",
                "stderr": error.msg,
                "exitCode": 1,
                "diagnostics": [
                    {
                        "line": error.lineno or 1,
                        "column": error.offset or 1,
                        "severity": "error",
                        "message": error.msg,
                        "source": "python",
                    }
                ],
            }
        commands = [
            (
                "typecheck",
                [
                    "mypy",
                    "--config-file=/dev/null",
                    "--no-incremental",
                    "--cache-dir=/work/mypy",
                    "--follow-imports=skip",
                    "--ignore-missing-imports",
                    "--check-untyped-defs",
                    "--show-column-numbers",
                    "--no-error-summary",
                    source,
                ],
                15,
            )
        ]
        program = ["python3", "-I", "-u", source]
    elif language in ("javascript", "typescript"):
        source = "main.mjs" if language == "javascript" else "main.mts"
        typescript = Path("/opt/tools/node_modules/typescript")
        cli = (
            typescript
            / json.loads((typescript / "package.json").read_text())["bin"]["tsc"]
        )
        command = [
            "node",
            str(cli),
            "--pretty",
            "false",
            "--skipLibCheck",
            "--target",
            "ES2022",
            "--module",
            "NodeNext",
            "--lib",
            "ES2022,DOM",
            "--types",
            "node",
            "--typeRoots",
            "/opt/tools/node_modules/@types",
        ]
        if language == "javascript":
            command += ["--allowJs", "--checkJs", "--noEmit"]
        else:
            command += ["--strict", "--noEmitOnError", "--outDir", "/work/build"]
            if action == "check":
                command += ["--noEmit"]
        commands = [("typecheck", command + [source], 20)]
        program = [
            "node",
            "--max-old-space-size=256",
            source if language == "javascript" else "/work/build/main.mjs",
        ]
    elif language in ("c", "cpp"):
        source = "main.c" if language == "c" else "main.cpp"
        compiler = "gcc" if language == "c" else "g++"
        command = [
            compiler,
            "-std=c17" if language == "c" else "-std=c++20",
            "-Wall",
            "-Wextra",
            "-fdiagnostics-color=never",
            source,
        ]
        command += (
            ["-fsyntax-only"] if action == "check" else ["-O0", "-o", "/work/program"]
        )
        commands = [("compile", command, 25)]
        program = ["/work/program"]
    elif language == "java":
        clean = re.sub(r"/\*.*?\*/|//[^\n]*", "", code, flags=re.S)
        found = re.search(
            r"\b(?:public\s+)?(?:(?:final|abstract)\s+)*(?:class|record|enum)\s+([A-Za-z_$][\w$]*)",
            clean,
        )
        name = found[1] if found else "Main"
        package = re.search(r"^\s*package\s+([\w.]+)\s*;", clean, re.M)
        source = name + ".java"
        commands = [
            (
                "compile",
                [
                    "javac",
                    "-J-Xmx384m",
                    "-J-XX:ActiveProcessorCount=2",
                    "-Xlint",
                    "-d",
                    "/work/build",
                    source,
                ],
                25,
            )
        ]
        program = [
            "java",
            "-Xmx384m",
            "-XX:ActiveProcessorCount=2",
            "-XX:+UseSerialGC",
            "-cp",
            "/work/build",
            (package[1] + "." if package else "") + name,
        ]
    elif language == "csharp":
        source = "Program.cs"
        Path("/work/Main.csproj").write_text(
            '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable></PropertyGroup></Project>'
        )
        Path("/work/NuGet.Config").write_text(
            "<configuration><packageSources><clear/></packageSources></configuration>"
        )
        commands = [
            (
                "compile",
                [
                    "dotnet",
                    "build",
                    "Main.csproj",
                    "--nologo",
                    "--disable-build-servers",
                    "-v:q",
                    "-p:UseSharedCompilation=false",
                    "-o",
                    "/work/build",
                ],
                30,
            )
        ]
        program = ["dotnet", "/work/build/Main.dll"]
    elif language == "go":
        source = "main.go"
        commands = [
            ("compile", ["go", "build", "-p=1", "-o", "/work/program", source], 35)
        ]
        program = ["/work/program"]
    elif language == "rust":
        source = "main.rs"
        command = ["rustc", "--edition=2021", "--color=never", source]
        command += (
            ["--crate-type=lib", "--emit=metadata", "-o", "/work/check.rmeta"]
            if action == "check"
            else ["-C", "debuginfo=0", "-o", "/work/program"]
        )
        commands = [("compile", command, 25)]
        program = ["/work/program"]
    elif language == "bash":
        source = "main.sh"
        commands = [("syntax", ["bash", "--noprofile", "--norc", "-n", source], 5)]
        program = ["bash", "--noprofile", "--norc", source]
    elif language == "json":
        try:
            data = json.loads(code)
            return {
                "status": "passed",
                "phase": "validate",
                "stdout": json.dumps(data, indent=2, ensure_ascii=False)[:MAX_OUTPUT]
                if action == "run"
                else "",
                "stderr": "",
                "exitCode": 0,
                "diagnostics": [],
            }
        except json.JSONDecodeError as error:
            return {
                "status": "failed",
                "phase": "syntax",
                "stdout": "",
                "stderr": error.msg,
                "exitCode": 1,
                "diagnostics": [
                    {
                        "line": error.lineno,
                        "column": error.colno,
                        "severity": "error",
                        "message": error.msg,
                        "source": "json",
                    }
                ],
            }
    elif language == "sql":
        if action == "prepare":
            return {"status": "passed"}
        return {
            **sql_result(code, action),
            "phase": "validate" if action == "check" else "runtime",
            "diagnostics": [],
        }
    else:
        source = "main.html" if language == "xml" else "main.css"
        Path("/work/" + source).write_text(code)
        checked = execute(
            ["node", "/opt/runner/check-web.mjs", language, source], timeout=10
        )
        try:
            items = json.loads(checked["stdout"])
        except (ValueError, TypeError):
            raise RuntimeError("Web validation engine failed.")
        return {
            **checked,
            "stdout": "",
            "phase": "validate",
            "diagnostics": items,
            "stderr": "\n".join(
                d["message"] for d in items if d["severity"] == "error"
            ),
        }
    Path("/work/" + source).write_text(code, encoding="utf-8")
    warnings = []
    for phase, command, timeout in commands:
        checked = execute(command, timeout=timeout)
        items = diagnostics(checked["stdout"] + "\n" + checked["stderr"], language)
        if checked["status"] != "passed":
            return {**checked, "phase": phase, "diagnostics": items}
        warnings.extend(d for d in items if d["severity"] == "warning")
        phases.append(phase)
    if action == "prepare":
        return {"status": "passed", "program": program}
    if action == "check":
        return {
            "status": "passed",
            "phase": phases[-1],
            "stdout": "",
            "stderr": "",
            "exitCode": 0,
            "diagnostics": warnings,
        }
    return {
        **execute(program, stdin, timeout=5),
        "phase": "runtime",
        "diagnostics": warnings,
    }


if __name__ == "__main__":
    start = time.monotonic()
    try:
        count = int(os.environ.get("ED_PAYLOAD_COUNT", "0"))
        if not 1 <= count <= 40:
            raise ValueError("No source payload.")
        encoded = "".join(
            os.environ.pop("ED_PAYLOAD_" + str(i), "") for i in range(count)
        )
        payload = json.loads(base64.b64decode(encoded, validate=True))
        if payload.get("action") == "case":
            if payload["language"] == "sql":
                result = sql_result(payload["code"], "run", stdin=payload["stdin"])
                usage = resource.RUSAGE_SELF
            else:
                result = execute(payload["program"], payload["stdin"], timeout=5)
                usage = resource.RUSAGE_CHILDREN
            result["peakKiB"] = resource.getrusage(usage).ru_maxrss
        else:
            result = check_and_run(payload)
        result.update(
            language=payload["language"],
            action=payload.get("action", "run"),
            typeChecking=LANGUAGES[payload["language"]]["typeChecking"],
        )
        result["ok"] = result["status"] == "passed"
        result["durationMs"] = round((time.monotonic() - start) * 1000)
        print(json.dumps(result, ensure_ascii=False))
    except Exception:
        print(
            json.dumps(
                {
                    "ok": False,
                    "status": "unavailable",
                    "phase": "internal",
                    "stdout": "",
                    "stderr": "The code toolchain could not complete this request.",
                    "diagnostics": [],
                }
            )
        )
