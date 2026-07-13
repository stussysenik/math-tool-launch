FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py cas.py ./

RUN useradd --create-home --uid 10001 verifier && chown -R verifier /app
USER verifier

EXPOSE 8100

# No /health endpoint by design — an empty batch is the cheapest honest liveness probe.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request as u; \
    u.urlopen(u.Request('http://127.0.0.1:8100/verify', data=b'{\"claims\":[]}', \
    headers={'content-type': 'application/json'}), timeout=4)"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8100"]
