# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim AS tools
WORKDIR /opt/tools
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS runtime
ENV DEBIAN_FRONTEND=noninteractive DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1 DOTNET_NOLOGO=1 DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE=true
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libseccomp2 mypy gcc g++ openjdk-21-jdk-headless golang-go rustc sqlite3 bash && rm -rf /var/lib/apt/lists/*
COPY --from=tools /usr/local/bin/node /usr/local/bin/node
COPY --from=tools /opt/tools /opt/tools
COPY runtime /opt/runner
RUN groupadd --gid 10001 student && useradd --uid 10001 --gid student --no-create-home student
USER 10001:10001
WORKDIR /work
CMD ["python3", "/opt/runner/runner.py"]

FROM runtime AS broker
USER root
WORKDIR /app
COPY requirements.txt ./
RUN python3 -m venv /opt/broker && /opt/broker/bin/pip install --no-input -r requirements.txt
COPY broker.py logging.json ./
COPY runtime/languages.json ./
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
EXPOSE 8000
CMD ["/opt/broker/bin/python", "-m", "uvicorn", "broker:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--limit-concurrency", "16", "--no-access-log", "--log-config", "logging.json"]

FROM broker AS test
COPY tests /app/tests
CMD ["/opt/broker/bin/python", "-m", "unittest", "discover", "-s", "tests", "-v"]
