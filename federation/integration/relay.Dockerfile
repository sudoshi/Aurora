# Federation relay image for the smoke test: the same base, requirements and code
# as docker/Dockerfile.federation, readable by an unprivileged user.
FROM python:3.13-slim

WORKDIR /app
COPY federation/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY federation/ .
RUN chmod -R a+rX /app
