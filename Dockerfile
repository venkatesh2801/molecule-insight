# One image that runs the whole app: the React page and the Flask API with the four trained models.
#
#   docker build -t molecule-insight .
#   docker run --rm -p 7860:7860 molecule-insight   then open http://localhost:7860

# --- 1. build the web page ---
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# The server sends the .gz copies to browsers that accept gzip (RDKit's WebAssembly file shrinks from 7.5 MB to 2.4 MB).
RUN npm run build \
 && find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.wasm' -o -name '*.html' -o -name '*.json' -o -name '*.svg' \) -exec gzip -9 -k {} +

# --- 2. the server ---
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    OMP_NUM_THREADS=2 MKL_NUM_THREADS=2 PORT=7860
# Most container hosts expect a non-root user; Hugging Face, for one, runs containers as user 1000.
RUN useradd --create-home --uid 1000 app
WORKDIR /app
COPY requirements.txt ./
# The CPU build of PyTorch is far smaller than the default one, which carries CUDA libraries nothing here uses.
RUN pip install torch --index-url https://download.pytorch.org/whl/cpu \
 && pip install -r requirements.txt gunicorn
COPY --chown=app:app main/app.py main/app.py
COPY --chown=app:app main/scripts/ main/scripts/
COPY --chown=app:app main/models/ main/models/
COPY --from=web --chown=app:app /web/dist/ frontend/dist/
USER app
# Fail the build, not the first visitor, if a model file is missing or does not load.
RUN python -c "import sys; sys.path.insert(0, 'main'); import app; assert app.MODEL_PREDICTOR is not None, app.MODEL_LOAD_ERROR"
EXPOSE 7860
CMD ["sh", "-c", "exec gunicorn --bind 0.0.0.0:${PORT} --workers 1 --threads 4 --timeout 120 --access-logfile - main.app:app"]
