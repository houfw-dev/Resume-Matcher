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

## Diagnosing request failures

The UI shows a generic message for any non-2xx upload response
(`use-file-upload.ts`); the real status and body are logged to the browser console
(`Upload failed ... Status: ... Server response: ...`) and to the container log.
Match the request time in `docker logs resume-matcher` before assuming a file problem.
