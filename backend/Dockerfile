FROM python:3.11-slim AS builder

WORKDIR /app

# Install uv
RUN pip install --no-cache-dir uv==0.7.3

# Interdire à uv de télécharger un Python managé — utilise le Python système 3.11
ENV UV_PYTHON_DOWNLOADS=never

# Copy dependency files first (layer caching)
COPY pyproject.toml ./
# uv.lock optionnel en Story 1.1 (créé après uv sync)
COPY uv.lock* ./

# Install dependencies
RUN uv sync --no-dev

# Install Playwright chromium browser (stored in /app/.playwright-browsers for portability)
ENV PLAYWRIGHT_BROWSERS_PATH=/app/.playwright-browsers
RUN .venv/bin/playwright install chromium --with-deps

# ---------------------------------------------------------------
FROM python:3.11-slim AS runtime

WORKDIR /app

# System deps: curl (healthcheck) + Chromium runtime libraries (Playwright) + libGL (Docling PDF)
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 \
    libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 \
    libxfixes3 libxrandr2 libgbm1 libasound2 \
    libx11-6 libxcb1 libxext6 \
    fonts-liberation libpango-1.0-0 libpangocairo-1.0-0 \
    libgl1 libglib2.0-0 && \
    rm -rf /var/lib/apt/lists/*

# Copy virtual environment from builder
COPY --from=builder /app/.venv /app/.venv

# Copy Playwright browsers from builder
COPY --from=builder /app/.playwright-browsers /app/.playwright-browsers

# Copy application code
COPY . .

# Non-root user (security best practice)
# Create required dirs before chown so appuser can write to them at runtime
RUN adduser --disabled-password --gecos '' --uid 1001 appuser && \
    mkdir -p /app/.cache/fastembed /app/data && \
    chown -R appuser:appuser /app
USER appuser

# Activate venv
ENV PATH="/app/.venv/bin:$PATH"
ENV PYTHONPATH="/app"

# Point Playwright to the pre-downloaded browsers
ENV PLAYWRIGHT_BROWSERS_PATH=/app/.playwright-browsers

# Point fastembed to a directory owned by appuser (avoids /tmp permission issues)
ENV FASTEMBED_CACHE_PATH=/app/.cache/fastembed

# Pre-download fastembed models so first indexation works without network delay
RUN python -c "\
from fastembed import TextEmbedding, SparseTextEmbedding; \
print('Downloading dense model...'); TextEmbedding(model_name='nomic-ai/nomic-embed-text-v1'); \
print('Downloading sparse model...'); SparseTextEmbedding(model_name='prithvida/Splade_PP_en_v1'); \
print('Models ready.')"

EXPOSE 8000

# uvicorn single-process (no --workers) — background asyncio tasks run in PID 1's event loop.
# --workers 1 creates a master+worker pair; if the worker crashes (e.g. onnxruntime OOM),
# the master exits cleanly (code 0), Docker restarts the container, killing active indexation.
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
