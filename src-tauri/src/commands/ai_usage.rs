//! Historique d'utilisation du Coach IA (D-132) : tokens, demandes et coût estimé, cumulés par
//! jour dans la table `ai_usage`. Rien ne quitte le PC ; le calcul est fait côté interface
//! (`src/lib/ai/usage.ts`), ici on range et on relit.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::{self, DbState};
use crate::error::AppError;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AiUsageRow {
    pub day: String,
    pub provider: String,
    pub model: String,
    pub kind: String,
    pub calls: i64,
    pub failed: i64,
    pub tokens_in: i64,
    pub tokens_out: i64,
    pub estimated: i64,
    pub usd: f64,
    pub unpriced: i64,
}

fn db_err(e: rusqlite::Error) -> AppError {
    AppError::Database(format!("ai_usage: {e}"))
}

/// Cumul fait par SQLite : deux fenêtres de l'app peuvent compter en même temps.
fn add(conn: &Connection, r: &AiUsageRow) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO ai_usage (day, provider, model, kind, calls, failed, tokens_in, tokens_out, estimated, usd, unpriced)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(day, provider, model, kind) DO UPDATE SET
             calls = calls + excluded.calls,
             failed = failed + excluded.failed,
             tokens_in = tokens_in + excluded.tokens_in,
             tokens_out = tokens_out + excluded.tokens_out,
             estimated = estimated + excluded.estimated,
             usd = usd + excluded.usd,
             unpriced = unpriced + excluded.unpriced",
        params![r.day, r.provider, r.model, r.kind, r.calls, r.failed, r.tokens_in, r.tokens_out, r.estimated, r.usd, r.unpriced],
    )
    .map_err(db_err)?;
    Ok(())
}

fn list(conn: &Connection) -> Result<Vec<AiUsageRow>, AppError> {
    let mut stmt = conn
        .prepare(
            "SELECT day, provider, model, kind, calls, failed, tokens_in, tokens_out, estimated, usd, unpriced
             FROM ai_usage ORDER BY day DESC, calls DESC",
        )
        .map_err(db_err)?;
    let rows = stmt
        .query_map([], |r| {
            Ok(AiUsageRow {
                day: r.get(0)?,
                provider: r.get(1)?,
                model: r.get(2)?,
                kind: r.get(3)?,
                calls: r.get(4)?,
                failed: r.get(5)?,
                tokens_in: r.get(6)?,
                tokens_out: r.get(7)?,
                estimated: r.get(8)?,
                usd: r.get(9)?,
                unpriced: r.get(10)?,
            })
        })
        .map_err(db_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_err)?;
    Ok(rows)
}

#[tauri::command]
pub fn ai_usage_add(row: AiUsageRow, db: State<'_, DbState>) -> Result<(), AppError> {
    let conn = db::get_conn(&db)?;
    add(&conn, &row)
}

/// Tout l'historique, du plus récent au plus ancien.
#[tauri::command]
pub fn ai_usage_list(db: State<'_, DbState>) -> Result<Vec<AiUsageRow>, AppError> {
    let conn = db::get_conn(&db)?;
    list(&conn)
}

#[tauri::command]
pub fn ai_usage_clear(db: State<'_, DbState>) -> Result<(), AppError> {
    let conn = db::get_conn(&db)?;
    conn.execute("DELETE FROM ai_usage", []).map_err(db_err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(day: &str, model: &str) -> AiUsageRow {
        AiUsageRow {
            day: day.into(), provider: "groq".into(), model: model.into(), kind: "radio".into(),
            calls: 1, failed: 0, tokens_in: 1000, tokens_out: 50, estimated: 0, usd: 0.25, unpriced: 0,
        }
    }

    #[test]
    fn same_day_and_model_add_up_and_survive_a_reindex() {
        let conn = db::open_test_db();
        add(&conn, &row("2026-12-30", "a")).unwrap();
        add(&conn, &AiUsageRow { failed: 1, calls: 0, tokens_in: 0, tokens_out: 0, usd: 0.0, ..row("2026-12-30", "a") }).unwrap();
        add(&conn, &row("2026-12-30", "a")).unwrap();
        add(&conn, &row("2026-12-31", "a")).unwrap();
        add(&conn, &row("2026-12-30", "b")).unwrap();
        let db = db::state_from(conn);
        db::reset_index(&db).unwrap();
        let rows = list(&db::get_conn(&db).unwrap()).unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].day, "2026-12-31", "le plus récent d'abord");
        assert_eq!(
            rows[1],
            AiUsageRow { calls: 2, failed: 1, tokens_in: 2000, tokens_out: 100, usd: 0.5, ..row("2026-12-30", "a") }
        );
    }
}
