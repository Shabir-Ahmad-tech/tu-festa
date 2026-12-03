FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py *.js *.css *.html training.tsv phishing-feed.json LICENSE-*.txt ./
USER 65534:65534
EXPOSE 8765
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8765","--no-access-log"]
