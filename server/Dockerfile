FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NAVIDROME_DB=/navidrome-data/navidrome.db

WORKDIR /app
COPY server/requirements.txt .
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements.txt
COPY server/charts.py .
COPY LICENSE NOTICE /usr/share/doc/sawnic-charts/

USER 10001:10001
EXPOSE 8547
CMD ["gunicorn", "--bind", "0.0.0.0:8547", "--workers", "1", "--threads", "4", "--timeout", "15", "--worker-tmp-dir", "/tmp", "charts:from_env()"]
