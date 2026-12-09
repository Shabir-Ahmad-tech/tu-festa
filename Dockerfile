FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py LICENSE-*.txt ./
COPY static ./static
COPY data ./data
USER 65534:65534
EXPOSE 8765
# PORT is set by hosts such as Render/Railway; proxy headers give each visitor their own rate limit.
CMD ["sh","-c","exec python -m uvicorn main:app --host 0.0.0.0 --port ${PORT:-8765} --proxy-headers --forwarded-allow-ips='*' --no-access-log"]
