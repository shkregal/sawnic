FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY server/requirements.txt .
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements.txt
COPY server/remote.py .
COPY LICENSE NOTICE /usr/share/doc/sawnic-connect/
USER 10001:10001
EXPOSE 8548
# Device sessions live in one process. Reserve threads for controllers.
CMD ["gunicorn", "--no-control-socket", "--bind", "0.0.0.0:8548", "--workers", "1", "--threads", "40", "--timeout", "20", "--worker-tmp-dir", "/tmp", "remote:from_env()"]
