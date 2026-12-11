use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    pub query: String,
    pub folder_id: Option<String>,
    pub favorite_only: Option<bool>,
    pub tag_id: Option<String>,
    pub updated_after: Option<String>,
    pub updated_before: Option<String>,
    pub project_status: Option<String>,
    pub project_id: Option<String>,
    pub task_status: Option<String>,
    pub task_priority: Option<String>,
    pub due_before: Option<String>,
    pub due_after: Option<String>,
    pub overdue_only: Option<bool>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub entity_type: String,
    pub entity_id: String,
    pub title: String,
    pub snippet: String,
    pub folder_id: Option<String>,
    pub folder_name: Option<String>,
    pub updated_at: Option<String>,
    pub is_favorite: Option<bool>,
    pub description: Option<String>,
    pub status: Option<String>,
    pub project_id: Option<String>,
    pub project_name: Option<String>,
    pub priority: Option<String>,
    pub due_date: Option<String>,
    pub is_overdue: Option<bool>,
    pub color: Option<String>,
    pub rank: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPage {
    pub items: Vec<SearchResult>,
    pub total: i64,
    pub limit: u32,
    pub offset: u32,
}
