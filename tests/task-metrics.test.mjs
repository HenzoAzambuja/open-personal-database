import assert from "node:assert/strict";
import test from "node:test";
import {
  clampProgress,
  defaultTaskFilters,
  filterAndSortTasks,
  formatDateLabel,
  formatProgressPercent,
} from "../src/lib/taskMetrics.ts";

const sampleTasks = [
  {
    id: "t1",
    project_id: "p1",
    project_name: "Projeto A",
    title: "Baixa sem prazo",
    description: null,
    status: "todo",
    priority: "low",
    due_date: null,
    is_overdue: false,
    created_at: "2026-12-01 10:00:00",
    updated_at: "2026-12-01 10:00:00",
    completed_at: null,
  },
  {
    id: "t2",
    project_id: "p1",
    project_name: "Projeto A",
    title: "Alta com prazo próximo",
    description: null,
    status: "in_progress",
    priority: "high",
    due_date: "2026-12-12",
    is_overdue: false,
    created_at: "2026-12-01 10:00:00",
    updated_at: "2026-12-01 10:00:00",
    completed_at: null,
  },
  {
    id: "t3",
    project_id: "p1",
    project_name: "Projeto A",
    title: "Concluída com prazo antigo",
    description: null,
    status: "done",
    priority: "medium",
    due_date: "2026-12-05",
    is_overdue: false,
    created_at: "2026-12-01 10:00:00",
    updated_at: "2026-12-06 10:00:00",
    completed_at: "2026-12-06 10:00:00",
  },
];

test("clamps and formats project progress percentages cleanly", () => {
  assert.equal(clampProgress(-5), 0);
  assert.equal(clampProgress(120), 100);
  assert.equal(formatProgressPercent(0), "0%");
  assert.equal(formatProgressPercent(50), "50%");
  assert.equal(formatProgressPercent(33.333), "33.3%");
  assert.equal(formatProgressPercent(100), "100%");
});

test("formats ISO calendar due dates without timezone shifts", () => {
  assert.equal(formatDateLabel(null), "Sem prazo");
  assert.equal(formatDateLabel("2026-12-10"), "10/12/2026");
});

test("filters by status and priority and sorts by due date or priority", () => {
  assert.deepEqual(
    filterAndSortTasks(sampleTasks, defaultTaskFilters).map((task) => task.id),
    ["t2", "t1", "t3"],
  );

  assert.deepEqual(
    filterAndSortTasks(sampleTasks, {
      status: "todo",
      priority: "all",
      sortBy: "default",
    }).map((task) => task.id),
    ["t1"],
  );

  assert.deepEqual(
    filterAndSortTasks(sampleTasks, {
      status: "all",
      priority: "all",
      sortBy: "due_date",
    }).map((task) => task.id),
    ["t3", "t2", "t1"],
  );

  assert.deepEqual(
    filterAndSortTasks(sampleTasks, {
      status: "all",
      priority: "all",
      sortBy: "priority",
    }).map((task) => task.id),
    ["t2", "t3", "t1"],
  );
});
