use serde::{Deserialize, Serialize};

use crate::models::project::ProjectSummary;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub title: String,
    pub description: Option<String>,
    pub status: String,
    pub priority: String,
    pub due_date: Option<String>,
    pub is_overdue: bool,
    pub created_at: String,
    pub updated_at: String,
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardStats {
    pub total_projects: i64,
    pub active_projects: i64,
    pub completed_projects: i64,
    pub todo_tasks: i64,
    pub in_progress_tasks: i64,
    pub done_tasks: i64,
    pub overdue_tasks: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentActivity {
    pub kind: String,
    pub entity_id: String,
    pub title: String,
    pub project_id: String,
    pub project_name: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardData {
    pub stats: DashboardStats,
    pub active_projects: Vec<ProjectSummary>,
    pub todo_tasks: Vec<Task>,
    pub in_progress_tasks: Vec<Task>,
    pub overdue_tasks: Vec<Task>,
    pub recent_done_tasks: Vec<Task>,
    pub recent_activities: Vec<RecentActivity>,
}
