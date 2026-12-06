FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PRIOR_AUTH_DB_PATH=/app/data/prior_auth_checkpoints.db

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY data/ ./data/
COPY backend/ ./backend/
COPY benchmarks/ ./benchmarks/
COPY tests/ ./tests/

# Generate verified 50-case trajectory benchmark results at image build time
RUN python3 benchmarks/run_eval.py

EXPOSE 8000

CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
