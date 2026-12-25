use faultlab_contracts::{IntakeRunRecord, TimelineEvent};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRecord {
    pub token: String,
    pub target: String,
    pub estimated_monthly_usd: f64,
    pub approved: bool,
    pub plan_json: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairedDeviceRecord {
    pub device_id: String,
    pub pairing_token: String,
    pub hostname: Option<String>,
    pub status: String,
    pub assessment_json: Option<String>,
    pub created_at: String,
    pub paired_at: Option<String>,
}

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(path: &str) -> Result<Self, rusqlite::Error> {
        let conn = if path == ":memory:" {
            Connection::open_in_memory()?
        } else {
            if let Some(parent) = Path::new(path).parent() {
                if !parent.as_os_str().is_empty() {
                    let _ = std::fs::create_dir_all(parent);
                }
            }
            Connection::open(path)?
        };

        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             CREATE TABLE IF NOT EXISTS intake_runs (
                 id TEXT PRIMARY KEY,
                 repo_url TEXT NOT NULL,
                 branch TEXT NOT NULL,
                 commit_sha TEXT,
                 status TEXT NOT NULL,
                 payload_json TEXT NOT NULL,
                 created_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS timeline_events (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 run_id TEXT NOT NULL,
                 seq INTEGER NOT NULL,
                 timestamp TEXT NOT NULL,
                 stage TEXT NOT NULL,
                 node_id TEXT NOT NULL,
                 payload_json TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_timeline_run ON timeline_events(run_id, seq);
             CREATE TABLE IF NOT EXISTS approval_tokens (
                 token TEXT PRIMARY KEY,
                 target TEXT NOT NULL,
                 estimated_monthly_usd REAL NOT NULL,
                 approved INTEGER NOT NULL DEFAULT 0,
                 plan_json TEXT NOT NULL,
                 created_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS paired_devices (
                 device_id TEXT PRIMARY KEY,
                 pairing_token TEXT NOT NULL,
                 hostname TEXT,
                 status TEXT NOT NULL,
                 assessment_json TEXT,
                 created_at TEXT NOT NULL,
                 paired_at TEXT
             );",
        )?;

        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub fn next_run_seq(&self) -> u64 {
        let conn = self.conn.lock().expect("lock db");
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM intake_runs", [], |row| row.get(0))
            .unwrap_or(0);
        (count.max(0) as u64) + 1
    }

    pub fn save_intake_run(&self, run: &IntakeRunRecord) -> Result<(), String> {
        let payload = serde_json::to_string(run).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().expect("lock db");
        conn.execute(
            "INSERT OR REPLACE INTO intake_runs
             (id, repo_url, branch, commit_sha, status, payload_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                run.id,
                run.repo_url,
                run.branch,
                run.commit_sha,
                run.status,
                payload,
                run.created_at,
            ],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "DELETE FROM timeline_events WHERE run_id = ?1",
            params![run.id],
        )
        .map_err(|e| e.to_string())?;

        for evt in &run.timeline {
            let evt_json = serde_json::to_string(evt).map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT INTO timeline_events (run_id, seq, timestamp, stage, node_id, payload_json)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    run.id,
                    evt.seq as i64,
                    evt.timestamp,
                    evt.stage,
                    evt.node_id,
                    evt_json
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn list_intake_runs(&self) -> Result<Vec<IntakeRunRecord>, String> {
        let conn = self.conn.lock().expect("lock db");
        let mut stmt = conn
            .prepare("SELECT payload_json FROM intake_runs ORDER BY rowid DESC LIMIT 100")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;

        let mut runs = Vec::new();
        for raw in rows.flatten() {
            if let Ok(rec) = serde_json::from_str::<IntakeRunRecord>(&raw) {
                runs.push(rec);
            }
        }
        Ok(runs)
    }

    pub fn get_intake_run(&self, run_id: &str) -> Result<Option<IntakeRunRecord>, String> {
        let conn = self.conn.lock().expect("lock db");
        let raw: Option<String> = conn
            .query_row(
                "SELECT payload_json FROM intake_runs WHERE id = ?1",
                params![run_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match raw {
            Some(json) => serde_json::from_str::<IntakeRunRecord>(&json)
                .map(Some)
                .map_err(|e| e.to_string()),
            None => Ok(None),
        }
    }

    pub fn get_timeline(&self, run_id: &str) -> Result<Vec<TimelineEvent>, String> {
        let conn = self.conn.lock().expect("lock db");
        let mut stmt = conn
            .prepare("SELECT payload_json FROM timeline_events WHERE run_id = ?1 ORDER BY seq ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![run_id], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;

        let mut events = Vec::new();
        for raw in rows.flatten() {
            if let Ok(evt) = serde_json::from_str::<TimelineEvent>(&raw) {
                events.push(evt);
            }
        }
        Ok(events)
    }

    pub fn save_approval(&self, record: &ApprovalRecord) -> Result<(), String> {
        let conn = self.conn.lock().expect("lock db");
        conn.execute(
            "INSERT OR REPLACE INTO approval_tokens
             (token, target, estimated_monthly_usd, approved, plan_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                record.token,
                record.target,
                record.estimated_monthly_usd,
                if record.approved { 1 } else { 0 },
                record.plan_json,
                record.created_at,
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_approval(&self, token: &str) -> Result<Option<ApprovalRecord>, String> {
        let conn = self.conn.lock().expect("lock db");
        conn.query_row(
            "SELECT token, target, estimated_monthly_usd, approved, plan_json, created_at
             FROM approval_tokens WHERE token = ?1",
            params![token],
            |row| {
                let approved_int: i64 = row.get(3)?;
                Ok(ApprovalRecord {
                    token: row.get(0)?,
                    target: row.get(1)?,
                    estimated_monthly_usd: row.get(2)?,
                    approved: approved_int != 0,
                    plan_json: row.get(4)?,
                    created_at: row.get(5)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn save_device(&self, record: &PairedDeviceRecord) -> Result<(), String> {
        let conn = self.conn.lock().expect("lock db");
        conn.execute(
            "INSERT OR REPLACE INTO paired_devices
             (device_id, pairing_token, hostname, status, assessment_json, created_at, paired_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                record.device_id,
                record.pairing_token,
                record.hostname,
                record.status,
                record.assessment_json,
                record.created_at,
                record.paired_at,
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_device_by_token(&self, token: &str) -> Result<Option<PairedDeviceRecord>, String> {
        let conn = self.conn.lock().expect("lock db");
        conn.query_row(
            "SELECT device_id, pairing_token, hostname, status, assessment_json, created_at, paired_at
             FROM paired_devices WHERE pairing_token = ?1",
            params![token],
            |row| {
                Ok(PairedDeviceRecord {
                    device_id: row.get(0)?,
                    pairing_token: row.get(1)?,
                    hostname: row.get(2)?,
                    status: row.get(3)?,
                    assessment_json: row.get(4)?,
                    created_at: row.get(5)?,
                    paired_at: row.get(6)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn list_devices(&self) -> Result<Vec<PairedDeviceRecord>, String> {
        let conn = self.conn.lock().expect("lock db");
        let mut stmt = conn
            .prepare(
                "SELECT device_id, pairing_token, hostname, status, assessment_json, created_at, paired_at
                 FROM paired_devices ORDER BY rowid DESC LIMIT 50",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(PairedDeviceRecord {
                    device_id: row.get(0)?,
                    pairing_token: row.get(1)?,
                    hostname: row.get(2)?,
                    status: row.get(3)?,
                    assessment_json: row.get(4)?,
                    created_at: row.get(5)?,
                    paired_at: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        Ok(rows.flatten().collect())
    }
}
