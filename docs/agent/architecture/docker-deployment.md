# Docker Deployment

The image is a single-container deployment: Next.js standalone frontend on port 3000,
FastAPI backend internal on 8000 (proxied at `/api`), SQLite under `/app/backend/data`.

## Contract

- `docker/start.sh` is **the container entrypoint only**. It expects the image layout
  (`/app/backend`, `/app/frontend/server.js`); running it from a host checkout exits
  immediately with instructions.
- The container runs as the non-root `appuser` (**uid/gid 1000**). Every file it needs
  to write must be owned by that uid.
- `/app/backend/data` is the only writable state: `resume_matcher.db` plus its
  `-wal`/`-shm` sidecars, `config.json`, `.secret_key`, `uploads/`. Declared as a
  `VOLUME`, backed by the `resume-data` named volume in `docker/docker-compose.yml`.

## Build and run

```bash
docker compose up -d --build          # compose v2
docker-compose up -d --build          # compose v1
docker logs -f resume-matcher
```

Manual equivalent:

```bash
docker build -t resume-matcher .
docker run -d --name resume-matcher -p 3000:3000 \
  -v resume-data:/app/backend/data resume-matcher
```

A healthy startup logs `Using Python interpreter: /usr/local/bin/python`,
`Data directory is writable`, `Backend is ready` and `Frontend is running`.

## Data volume permissions

SQLite runs in WAL mode, which needs write access to the **database file and its
directory**. If the volume was created by an earlier image that ran as root, or is a
bind mount owned by root, reads keep working (the dashboard lists resumes) and only
**writes fail** — the first visible symptom is an upload or save erroring with
`attempt to write a readonly database`.

Confirm inside the running container:

```bash
docker exec resume-matcher sh -c 'id; ls -ln /app/backend/data; \
  touch /app/backend/data/.w && echo WRITABLE || echo NOT_WRITABLE'
```

Fix ownership, then restart:

```bash
docker compose run --rm --no-deps --user root --entrypoint chown \
  resume-matcher -R 1000:1000 /app/backend/data
docker compose restart resume-matcher
```

For `docker run` deployments, chown the volume with any image that has `chown`:

```bash
docker run --rm -u root -v resume-data:/data python:3.13-slim-bookworm chown -R 1000:1000 /data
```

**SELinux hosts (CentOS/RHEL):** a bind mount needs the private label, e.g.
`-v /srv/resume-data:/app/backend/data:Z`, or use a named volume (Docker labels those
correctly by itself).

`start.sh` probes writability before starting the backend and exits with this
remediation instead of letting uploads fail later.

## Startup preflights

| Check | Message when it fails |
|-------|-----------------------|
| Container layout (`/app/backend`, `/app/frontend/server.js`) | `docker/start.sh is the container entrypoint...` |
| Interpreter (`PYTHON_BIN`, default `/usr/local/bin/python`) | `Python interpreter not found` / `Backend dependencies are missing` |
| Data volume writable | `Data directory is not writable` / `Data file is not writable` |
| Playwright browsers | warning only — PDF export degrades |

## Legacy schema in the data volume

`sqlite3.IntegrityError: NOT NULL constraint failed: resumes.<column>` on upload means
the SQLite database in the volume was created by a **different build** of the app
(observed with `resumes.is_default_master`, which the current models do not write).
`Base.metadata.create_all` only creates missing tables/columns, so an extra required
column makes every insert fail with a bare 500 while reads keep working.

`init_models_sync` now reconciles this at startup: any table column that is
`NOT NULL`, has no default and is absent from the current models is dropped
(`ALTER TABLE ... DROP COLUMN`, SQLite >= 3.35). Nullable extras are untouched and
existing rows are preserved. Restart the container with the updated image to apply it.

To repair a running deployment without rebuilding, back up and drop the column in place:

```bash
docker exec -i resume-matcher /usr/local/bin/python - <<'PY'
import sqlite3
path = "/app/backend/data/resume_matcher.db"
src = sqlite3.connect(path)
src.backup(sqlite3.connect(path + ".bak"))  # online backup, WAL-safe
if any(row[1] == "is_default_master" for row in src.execute("PRAGMA table_info(resumes)")):
    src.execute('ALTER TABLE resumes DROP COLUMN "is_default_master"')
    src.commit()
print([row[1] for row in src.execute("PRAGMA table_info(resumes)")])
PY
```

## Scanned / outline-only PDFs (OCR)

Symptom: upload returns **422** and the log prints
`PDF text layer is empty; install the optional 'ocr' extra to recognise scanned or
outline-only PDFs automatically`. The PDF has no text layer at all — a scan, or text
converted to vector outlines by a design tool — so there is nothing to parse. This is
independent of permissions and of the legacy-schema issue above.

The offline OCR fallback (pypdfium2 + `rapidocr-onnxruntime`, bundled Chinese/English
PP-OCR models, no network or API key at runtime) needs the optional `ocr` extra:

- **compose**: enabled by default via `build.args.INSTALL_OCR=${INSTALL_OCR:-true}`;
  set `INSTALL_OCR=false` in `.env` to keep the image lean.
- **plain `docker build`**: pass `--build-arg INSTALL_OCR=true`.

The OCR branch also installs `libgl1` and `libglib2.0-0`: rapidocr depends on
`opencv-python`, whose `cv2` module loads `libGL.so.1` and `libgthread-2.0.so.0`
even when it is only decoding bitmaps. (`onnxruntime` needs no extra system
package — it imports cleanly on the slim base.)

The OCR branch passes `--ignore-requires-python` because the image runs Python 3.13
while `rapidocr-onnxruntime==1.4.4` declares `Requires-Python: >=3.6,<3.13` (its last
release predates Python 3.13). Without the flag, `pip install ".[ocr]"` fails during
the build with `No matching distribution found for rapidocr-onnxruntime==1.4.4` and
pip only offers versions <=1.2.3. The wheel is pure Python (`py3-none-any`) and works
on 3.13; the default non-OCR install stays strict.

`start.sh` logs `Offline OCR available (scanned PDF support)` when the extra is present,
and an informational line otherwise.

Verify in the container:

```bash
docker exec resume-matcher /usr/local/bin/python -c \
  "import importlib.util as u; print({m: bool(u.find_spec(m)) for m in ('pypdfium2','rapidocr_onnxruntime','cv2')})"
docker exec resume-matcher /usr/local/bin/python -c \
  "from rapidocr_onnxruntime import RapidOCR; print('engine import ok')"
```

Ad-hoc, without rebuilding (lost when the container is recreated):

```bash
docker exec -u root resume-matcher /usr/local/bin/python -m pip install \
  --ignore-requires-python "pypdfium2==5.14.0" "rapidocr-onnxruntime==1.4.4"
docker restart resume-matcher
```

If `import cv2` then fails with `libGL.so.1` or `libgthread-2.0.so.0` missing, also
`apt-get update && apt-get install -y libgl1 libglib2.0-0` in the container (or
rebuild with `INSTALL_OCR=true`, which includes both).

## Diagnosing request failures

The UI shows a generic message for any non-2xx upload response
(`use-file-upload.ts`); the real status and body are logged to the browser console
(`Upload failed ... Status: ... Server response: ...`) and to the container log.
Match the request time in `docker logs resume-matcher` before assuming a file problem.
