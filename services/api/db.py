"""SQLite persistence (ADR-0003). Studies, immutable versions, immutable run snapshots, jobs, raw
artifacts, ingestion runs, annotations and an append-only audit log.

Immutability is enforced in code (no UPDATE statements touch study_versions, runs or raw_artifacts)
and by triggers that reject UPDATE/DELETE on those tables.
"""
from __future__ import annotations

import contextlib
import datetime as dt
import hashlib
import json
import os
import secrets
import sqlite3
import threading
from pathlib import Path
from typing import Any

SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS studies (
  study_id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, product_system_type TEXT NOT NULL,
  geography TEXT, reference_year INTEGER, method_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'DRAFT',
  archived INTEGER NOT NULL DEFAULT 0, synthetic INTEGER NOT NULL DEFAULT 0, seed_hash TEXT, current_version_id TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS study_versions (
  version_id TEXT PRIMARY KEY, study_id TEXT NOT NULL REFERENCES studies(study_id), version_no INTEGER NOT NULL,
  parent_version_id TEXT, payload TEXT NOT NULL, content_hash TEXT NOT NULL, note TEXT, created_by TEXT,
  created_at TEXT NOT NULL, UNIQUE(study_id, version_no));
CREATE TABLE IF NOT EXISTS runs (
  run_id TEXT PRIMARY KEY, study_id TEXT NOT NULL, version_id TEXT NOT NULL, scenario_id TEXT NOT NULL, kind TEXT NOT NULL,
  input_hash TEXT NOT NULL, engine_version TEXT NOT NULL, method_id TEXT NOT NULL, settings TEXT, result TEXT NOT NULL,
  headline REAL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS runs_lookup ON runs(study_id, version_id, scenario_id, kind, input_hash);
CREATE TABLE IF NOT EXISTS jobs (
  job_id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL, progress REAL NOT NULL DEFAULT 0, run_id TEXT, error TEXT,
  params TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS raw_artifacts (
  artifact_id TEXT PRIMARY KEY, filename TEXT NOT NULL, content_type TEXT, sha256 TEXT NOT NULL, size INTEGER NOT NULL,
  content BLOB NOT NULL, received_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ingestion_runs (
  ingestion_id TEXT PRIMARY KEY, study_id TEXT NOT NULL, artifact_id TEXT NOT NULL, status TEXT NOT NULL, report TEXT NOT NULL,
  base_version_id TEXT, promoted_version_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS annotations (
  annotation_id TEXT PRIMARY KEY, study_id TEXT NOT NULL, version_id TEXT, target_type TEXT NOT NULL, target_id TEXT,
  author TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN', created_at TEXT NOT NULL, resolved_at TEXT);
CREATE TABLE IF NOT EXISTS audit_log (
  event_id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT, action TEXT NOT NULL, entity TEXT NOT NULL,
  entity_id TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS user_sources (source_id TEXT PRIMARY KEY, record TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_templates (template_id TEXT PRIMARY KEY, record TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_vehicles (vehicle_id TEXT PRIMARY KEY, record TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL, archived_at TEXT);
CREATE TRIGGER IF NOT EXISTS versions_immutable_u BEFORE UPDATE ON study_versions BEGIN SELECT RAISE(ABORT, 'study_versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS versions_immutable_d BEFORE DELETE ON study_versions BEGIN SELECT RAISE(ABORT, 'study_versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS runs_immutable_u BEFORE UPDATE ON runs BEGIN SELECT RAISE(ABORT, 'runs are immutable'); END;
CREATE TRIGGER IF NOT EXISTS runs_immutable_d BEFORE DELETE ON runs BEGIN SELECT RAISE(ABORT, 'runs are immutable'); END;
CREATE TRIGGER IF NOT EXISTS raw_immutable_u BEFORE UPDATE ON raw_artifacts BEGIN SELECT RAISE(ABORT, 'raw artifacts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS raw_immutable_d BEFORE DELETE ON raw_artifacts BEGIN SELECT RAISE(ABORT, 'raw artifacts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS audit_append_only_u BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_append_only_d BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
"""


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(5).upper()}"


def stable_id(prefix: str, *parts: Any) -> str:
    """An ID derived from what it identifies, in the same format as new_id.

    Seeded rows use it, so every freshly seeded database gives the case studies, their versions and their pre-computed runs
    the same IDs. Stateless deployments (each serverless copy of the API seeds its own database) then agree on every ID a
    browser may send, whichever copy answers.
    """
    digest = hashlib.sha256(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()
    return f"{prefix}-{digest[:10].upper()}"


def default_db_path() -> Path:
    env = os.environ.get("HV_DB_PATH")
    if env:
        return Path(env)
    return Path(__file__).resolve().parents[2] / "var" / "haritvahan.sqlite3"


class Database:
    def __init__(self, path: Path | str | None = None):
        self.path = Path(path) if path else default_db_path()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._seeding = False
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False, isolation_level=None)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.executescript(SCHEMA)

    @contextlib.contextmanager
    def seeding(self):
        """Runs and jobs created inside this block get stable IDs (see stable_id); used only while seeding the case studies."""
        previous, self._seeding = self._seeding, True
        try:
            yield self
        finally:
            self._seeding = previous

    # ------------------------------------------------------------------ helpers
    def execute(self, sql: str, args: tuple = ()) -> sqlite3.Cursor:
        with self._lock:
            return self._conn.execute(sql, args)

    def query(self, sql: str, args: tuple = ()) -> list[dict]:
        with self._lock:
            return [dict(r) for r in self._conn.execute(sql, args).fetchall()]

    def one(self, sql: str, args: tuple = ()) -> dict | None:
        rows = self.query(sql, args)
        return rows[0] if rows else None

    def transaction(self):
        db = self

        class _Tx:
            def __enter__(self_inner):
                db._lock.acquire()
                db._conn.execute("BEGIN IMMEDIATE")
                return db

            def __exit__(self_inner, exc_type, exc, tb):
                try:
                    db._conn.execute("ROLLBACK" if exc_type else "COMMIT")
                finally:
                    db._lock.release()
                return False

        return _Tx()

    def audit(self, action: str, entity: str, entity_id: str | None, detail: Any = None, actor: str = "workbench") -> None:
        self.execute("INSERT INTO audit_log(at, actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
                     (now(), actor, action, entity, entity_id, json.dumps(detail, default=str) if detail is not None else None))

    # ------------------------------------------------------------------ studies
    def create_study(self, *, study_id: str | None, title: str, description: str, product_system_type: str, geography: str,
                     reference_year: int, method_id: str, synthetic: bool, payload: dict, content_hash: str, note: str,
                     status: str = "DRAFT", seed: bool = False) -> tuple[str, str]:
        sid = study_id or new_id("ST")
        vid = stable_id("SV", sid, content_hash) if seed else new_id("SV")
        ts = now()
        with self.transaction():
            self._conn.execute(
                "INSERT INTO studies(study_id,title,description,product_system_type,geography,reference_year,method_id,status,archived,synthetic,seed_hash,current_version_id,created_at,updated_at)"
                " VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,?)",
                (sid, title, description, product_system_type, geography, reference_year, method_id, status, int(synthetic),
                 content_hash if seed else None, vid, ts, ts))
            self._conn.execute(
                "INSERT INTO study_versions(version_id,study_id,version_no,parent_version_id,payload,content_hash,note,created_by,created_at)"
                " VALUES (?,?,?,?,?,?,?,?,?)", (vid, sid, 1, None, json.dumps(payload), content_hash, note, "workbench", ts))
            self._conn.execute("INSERT INTO audit_log(at, actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
                               (ts, "workbench", "CREATE", "study", sid, json.dumps({"version_id": vid, "title": title})))
        return sid, vid

    def add_version(self, study_id: str, base_version_id: str, payload: dict, content_hash: str, note: str, actor: str = "workbench") -> dict:
        with self.transaction():
            st = self._conn.execute("SELECT current_version_id FROM studies WHERE study_id=?", (study_id,)).fetchone()
            if st is None:
                raise KeyError(study_id)
            if st["current_version_id"] != base_version_id:
                raise ConflictError(f"Base version {base_version_id} is not the current version ({st['current_version_id']}); reload and retry.")
            n = self._conn.execute("SELECT MAX(version_no) AS n FROM study_versions WHERE study_id=?", (study_id,)).fetchone()["n"] or 0
            vid = new_id("SV")
            ts = now()
            self._conn.execute(
                "INSERT INTO study_versions(version_id,study_id,version_no,parent_version_id,payload,content_hash,note,created_by,created_at)"
                " VALUES (?,?,?,?,?,?,?,?,?)", (vid, study_id, n + 1, base_version_id, json.dumps(payload), content_hash, note, actor, ts))
            self._conn.execute("UPDATE studies SET current_version_id=?, updated_at=? WHERE study_id=?", (vid, ts, study_id))
            self._conn.execute("INSERT INTO audit_log(at, actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
                               (ts, actor, "NEW_VERSION", "study", study_id, json.dumps({"version_id": vid, "version_no": n + 1, "note": note})))
        return self.version(vid)

    def study(self, study_id: str) -> dict | None:
        return self.one("SELECT * FROM studies WHERE study_id=?", (study_id,))

    def studies(self, include_archived: bool = False) -> list[dict]:
        if include_archived:
            return self.query("SELECT * FROM studies ORDER BY created_at")
        return self.query("SELECT * FROM studies WHERE archived=0 ORDER BY created_at")

    def update_study_meta(self, study_id: str, fields: dict) -> None:
        allowed = {"title", "description", "status", "archived"}
        sets = {k: v for k, v in fields.items() if k in allowed}
        if not sets:
            return
        cols = ", ".join(f"{k}=?" for k in sets) + ", updated_at=?"
        self.execute(f"UPDATE studies SET {cols} WHERE study_id=?", (*sets.values(), now(), study_id))
        self.audit("UPDATE_META", "study", study_id, sets)

    def version(self, version_id: str) -> dict | None:
        row = self.one("SELECT * FROM study_versions WHERE version_id=?", (version_id,))
        if row:
            row["payload"] = json.loads(row["payload"])
        return row

    def versions(self, study_id: str) -> list[dict]:
        return self.query("SELECT version_id, study_id, version_no, parent_version_id, content_hash, note, created_by, created_at "
                          "FROM study_versions WHERE study_id=? ORDER BY version_no", (study_id,))

    # ------------------------------------------------------------------ runs
    def find_run(self, study_id: str, version_id: str, scenario_id: str, kind: str, input_hash: str, settings: dict | None = None) -> dict | None:
        rows = self.query("SELECT * FROM runs WHERE study_id=? AND version_id=? AND scenario_id=? AND kind=? AND input_hash=? ORDER BY created_at DESC, rowid DESC",
                          (study_id, version_id, scenario_id, kind, input_hash))
        for r in rows:
            if settings is None or json.loads(r["settings"] or "null") == settings:
                r["result"] = json.loads(r["result"])
                r["settings"] = json.loads(r["settings"] or "null")
                return r
        return None

    def insert_run(self, *, study_id: str, version_id: str, scenario_id: str, kind: str, input_hash: str, engine_version: str,
                   method_id: str, settings: dict | None, result: dict, headline: float | None) -> str:
        rid = (stable_id("RUN", study_id, version_id, scenario_id, kind, input_hash, settings) if self._seeding else new_id("RUN"))
        self.execute("INSERT INTO runs(run_id,study_id,version_id,scenario_id,kind,input_hash,engine_version,method_id,settings,result,headline,created_at)"
                     " VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                     (rid, study_id, version_id, scenario_id, kind, input_hash, engine_version, method_id,
                      json.dumps(settings) if settings is not None else None, json.dumps(result, default=str), headline, now()))
        return rid

    def run(self, run_id: str) -> dict | None:
        r = self.one("SELECT * FROM runs WHERE run_id=?", (run_id,))
        if r:
            r["result"] = json.loads(r["result"])
            r["settings"] = json.loads(r["settings"] or "null")
        return r

    def runs(self, study_id: str, kind: str | None = None, scenario_id: str | None = None, limit: int = 200) -> list[dict]:
        sql = "SELECT run_id, study_id, version_id, scenario_id, kind, input_hash, engine_version, method_id, settings, headline, created_at FROM runs WHERE study_id=?"
        args: list = [study_id]
        if kind:
            sql += " AND kind=?"
            args.append(kind)
        if scenario_id:
            sql += " AND scenario_id=?"
            args.append(scenario_id)
        sql += " ORDER BY created_at DESC, rowid DESC LIMIT ?"
        args.append(limit)
        rows = self.query(sql, tuple(args))
        for r in rows:
            r["settings"] = json.loads(r["settings"] or "null")
        return rows

    # ------------------------------------------------------------------ jobs
    def create_job(self, kind: str, params: dict) -> str:
        jid = stable_id("JOB", kind, params) if self._seeding else new_id("JOB")
        ts = now()
        self.execute("INSERT INTO jobs(job_id,kind,status,progress,params,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
                     (jid, kind, "QUEUED", 0.0, json.dumps(params), ts, ts))
        return jid

    def update_job(self, job_id: str, **fields) -> None:
        cols = ", ".join(f"{k}=?" for k in fields) + ", updated_at=?"
        self.execute(f"UPDATE jobs SET {cols} WHERE job_id=?", (*fields.values(), now(), job_id))

    def job(self, job_id: str) -> dict | None:
        j = self.one("SELECT * FROM jobs WHERE job_id=?", (job_id,))
        if j:
            j["params"] = json.loads(j["params"] or "null")
        return j

    # ------------------------------------------------------------------ ingestion
    def insert_artifact(self, filename: str, content_type: str | None, sha: str, data: bytes) -> str:
        existing = self.one("SELECT artifact_id FROM raw_artifacts WHERE sha256=? AND filename=?", (sha, filename))
        if existing:
            return existing["artifact_id"]
        aid = new_id("RAW")
        self.execute("INSERT INTO raw_artifacts(artifact_id,filename,content_type,sha256,size,content,received_at) VALUES (?,?,?,?,?,?,?)",
                     (aid, filename, content_type, sha, len(data), data, now()))
        return aid

    def insert_ingestion(self, study_id: str, artifact_id: str, status: str, report: dict, base_version_id: str | None,
                         promoted_version_id: str | None) -> str:
        iid = new_id("ING")
        self.execute("INSERT INTO ingestion_runs(ingestion_id,study_id,artifact_id,status,report,base_version_id,promoted_version_id,created_at)"
                     " VALUES (?,?,?,?,?,?,?,?)", (iid, study_id, artifact_id, status, json.dumps(report), base_version_id, promoted_version_id, now()))
        return iid

    def ingestions(self, study_id: str) -> list[dict]:
        rows = self.query("SELECT i.*, a.filename, a.sha256, a.size FROM ingestion_runs i JOIN raw_artifacts a ON a.artifact_id=i.artifact_id "
                          "WHERE i.study_id=? ORDER BY i.created_at DESC, i.rowid DESC", (study_id,))
        for r in rows:
            r["report"] = json.loads(r["report"])
        return rows

    # ------------------------------------------------------------------ annotations
    def add_annotation(self, study_id: str, version_id: str | None, target_type: str, target_id: str | None, author: str, body: str) -> str:
        aid = new_id("ANN")
        self.execute("INSERT INTO annotations(annotation_id,study_id,version_id,target_type,target_id,author,body,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
                     (aid, study_id, version_id, target_type, target_id, author, body, "OPEN", now()))
        self.audit("ANNOTATE", "study", study_id, {"annotation_id": aid, "target": f"{target_type}:{target_id}"}, actor=author)
        return aid

    def annotations(self, study_id: str) -> list[dict]:
        return self.query("SELECT * FROM annotations WHERE study_id=? ORDER BY created_at, rowid", (study_id,))

    def set_annotation_status(self, annotation_id: str, status: str, actor: str) -> dict | None:
        a = self.one("SELECT * FROM annotations WHERE annotation_id=?", (annotation_id,))
        if not a:
            return None
        self.execute("UPDATE annotations SET status=?, resolved_at=? WHERE annotation_id=?",
                     (status, now() if status == "RESOLVED" else None, annotation_id))
        self.audit("ANNOTATION_STATUS", "study", a["study_id"], {"annotation_id": annotation_id, "status": status}, actor=actor)
        return self.one("SELECT * FROM annotations WHERE annotation_id=?", (annotation_id,))

    def audit_events(self, study_id: str | None = None, limit: int = 200) -> list[dict]:
        if study_id:
            return self.query("SELECT * FROM audit_log WHERE entity_id=? ORDER BY event_id DESC LIMIT ?", (study_id, limit))
        return self.query("SELECT * FROM audit_log ORDER BY event_id DESC LIMIT ?", (limit,))

    # ------------------------------------------------------------------ user sources / templates
    def add_user_source(self, source_id: str, record: dict) -> None:
        self.execute("INSERT INTO user_sources(source_id, record, created_at) VALUES (?,?,?)", (source_id, json.dumps(record), now()))
        self.audit("ADD_SOURCE", "source", source_id, {"title": record.get("title")})

    def user_sources(self) -> list[dict]:
        return [json.loads(r["record"]) for r in self.query("SELECT record FROM user_sources ORDER BY created_at")]

    def add_user_template(self, template_id: str, record: dict) -> None:
        self.execute("INSERT INTO user_templates(template_id, record, created_at) VALUES (?,?,?)", (template_id, json.dumps(record), now()))
        self.audit("ADD_TEMPLATE", "template", template_id, {"name": record.get("name")})

    def user_templates(self) -> list[dict]:
        return [json.loads(r["record"]) for r in self.query("SELECT record FROM user_templates ORDER BY created_at")]

    # ------------------------------------------------------------------ cars added in the workbench (ADR-0015)
    def add_user_vehicle(self, vehicle_id: str, record: dict, sources: list[dict]) -> None:
        """Store an added car and the new sources its figures cite, in one transaction."""
        ts = now()
        with self.transaction():
            for s in sources:
                self._conn.execute("INSERT INTO user_sources(source_id, record, created_at) VALUES (?,?,?)", (s["source_id"], json.dumps(s), ts))
                self._conn.execute("INSERT INTO audit_log(at, actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
                                   (ts, "workbench", "ADD_SOURCE", "source", s["source_id"], json.dumps({"title": s.get("title"), "for_vehicle": vehicle_id})))
            self._conn.execute("INSERT INTO user_vehicles(vehicle_id, record, status, created_at) VALUES (?,?,?,?)",
                               (vehicle_id, json.dumps(record), "ACTIVE", ts))
            self._conn.execute("INSERT INTO audit_log(at, actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
                               (ts, "workbench", "ADD_VEHICLE", "vehicle", vehicle_id,
                                json.dumps({"name": record.get("name"), "sources": [s["source_id"] for s in sources]})))

    def user_vehicles(self, include_archived: bool = False) -> list[dict]:
        sql = "SELECT * FROM user_vehicles" + ("" if include_archived else " WHERE status='ACTIVE'") + " ORDER BY created_at, rowid"
        out = []
        for r in self.query(sql):
            rec = json.loads(r["record"])
            out.append({**rec, "vehicle_id": r["vehicle_id"], "status": r["status"], "created_at": r["created_at"], "archived_at": r["archived_at"]})
        return out

    def archive_user_vehicle(self, vehicle_id: str) -> bool:
        cur = self.execute("UPDATE user_vehicles SET status='ARCHIVED', archived_at=? WHERE vehicle_id=? AND status='ACTIVE'", (now(), vehicle_id))
        if cur.rowcount:
            self.audit("ARCHIVE_VEHICLE", "vehicle", vehicle_id, {})
        return bool(cur.rowcount)


class ConflictError(RuntimeError):
    pass
