"""SQLite engine/session plumbing for the SQLAlchemy data layer.

Every ``Database`` instance owns its own engines (one async for the document
tables, one sync for the encrypted ``api_keys`` table read on the synchronous
LLM hot path) built from these factories. Keeping construction here lets tests
spin up fully isolated engines against a temp-file database.
"""

import logging
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.models import Base

logger = logging.getLogger(__name__)

__all__ = ["Base", "make_async_engine", "make_sync_engine", "init_models_sync"]


def _apply_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
    """Set per-connection SQLite PRAGMAs.

    WAL improves concurrent read/write between the async (doc tables) and sync
    (api_keys) engines pointed at the same file; ``busy_timeout`` rides out the
    brief lock contention that creates; ``foreign_keys`` enforces relational
    integrity (off by default in SQLite).
    """
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=5000")
    finally:
        cursor.close()


def _url(path: Path, *, driver: str) -> str:
    """Build a SQLite URL. Absolute paths yield the required four slashes."""
    return f"sqlite+{driver}:///{path}" if driver else f"sqlite:///{path}"


def make_async_engine(path: Path) -> AsyncEngine:
    """Create the async engine (``aiosqlite``) for the document tables."""
    engine = create_async_engine(_url(path, driver="aiosqlite"), future=True)
    event.listen(engine.sync_engine, "connect", _apply_sqlite_pragmas)
    return engine


def make_sync_engine(path: Path) -> Engine:
    """Create the sync engine used for the encrypted api_keys table.

    Key reads happen synchronously (``get_llm_config`` → ``load_config_file`` →
    ``resolve_api_key``), so a sync engine avoids threading async through
    ``llm.py``. It points at the same file as the async engine.
    """
    engine = create_engine(_url(path, driver=""), future=True)
    event.listen(engine, "connect", _apply_sqlite_pragmas)
    return engine


def _quote_identifier(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _drop_indexes_referencing(conn: Connection, table_name: str, column_name: str) -> None:
    """Drop explicit indexes on a legacy column so it can be removed.

    SQLite refuses ``DROP COLUMN`` while an index still references it. Indexes
    created by the other build to support that column are derivable state, so
    they are dropped first. Constraint-backed (``origin`` ``u``/``pk``) indexes
    cannot be dropped this way; leaving them in place makes the ``DROP COLUMN``
    fail loudly instead of silently keeping a broken schema.
    """
    listed = conn.exec_driver_sql(f"PRAGMA index_list({_quote_identifier(table_name)})").mappings().all()
    for index_row in listed:
        if index_row["origin"] != "c":
            continue
        index_name = index_row["name"]
        indexed_columns = conn.exec_driver_sql(f"PRAGMA index_info({_quote_identifier(index_name)})").mappings().all()
        if column_name not in {row["name"] for row in indexed_columns}:
            continue
        logger.warning("Dropping legacy index %s (references %s.%s)", index_name, table_name, column_name)
        conn.exec_driver_sql(f"DROP INDEX {_quote_identifier(index_name)}")


def _drop_legacy_required_columns(conn: Connection) -> None:
    """Drop NOT NULL columns that the current models never populate.

    A data volume created by another build can carry required columns this
    codebase does not write (``resumes.is_default_master`` is the observed
    case). SQLite then rejects every insert with "NOT NULL constraint failed"
    and uploads surface as a bare 500. Nullable extra columns are harmless and
    are deliberately left in place, so no other data is touched.
    """
    for table in Base.metadata.sorted_tables:
        model_columns = {column.name for column in table.columns}
        rows = conn.exec_driver_sql(f"PRAGMA table_info({_quote_identifier(table.name)})").mappings().all()
        for row in rows:
            name = row["name"]
            if name in model_columns or row["notnull"] != 1 or row["dflt_value"] is not None:
                continue
            logger.warning(
                "Dropping incompatible legacy column %s.%s (NOT NULL without default, "
                "not written by the current models)",
                table.name,
                name,
            )
            _drop_indexes_referencing(conn, table.name, name)
            conn.exec_driver_sql(
                f"ALTER TABLE {_quote_identifier(table.name)} DROP COLUMN {_quote_identifier(name)}"
            )


def init_models_sync(engine: Engine) -> None:
    """Create all tables (idempotent) using a sync engine connection."""
    Base.metadata.create_all(engine)

    # ``create_all`` does not ALTER existing SQLite tables. Keep this additive
    # migration idempotent so older local databases can load resumes safely.
    with engine.begin() as conn:
        _drop_legacy_required_columns(conn)
        columns = conn.exec_driver_sql("PRAGMA table_info(resumes)").mappings().all()
        existing_columns = {column["name"] for column in columns}
        if columns and "interview_prep" not in existing_columns:
            conn.exec_driver_sql("ALTER TABLE resumes ADD COLUMN interview_prep TEXT")
        if columns and "processing_token" not in existing_columns:
            conn.exec_driver_sql("ALTER TABLE resumes ADD COLUMN processing_token TEXT")

        preview_columns = conn.exec_driver_sql("PRAGMA table_info(tailoring_previews)").mappings().all()
        if preview_columns and "improvements" not in {column["name"] for column in preview_columns}:
            conn.exec_driver_sql("ALTER TABLE tailoring_previews ADD COLUMN improvements JSON")
        conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_preview_compatibility ON tailoring_previews (source_id, job_id, payload_hash, created_at)")
