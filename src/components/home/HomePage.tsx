import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  FilePlus2,
  FileText,
  FolderKanban,
  Heart,
  LayoutTemplate,
  LoaderCircle,
  Search,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { greetingForHour } from "../../lib/greeting";
import { formatRelativeTime } from "../../lib/relativeTime";
import {
  defaultTaskFilters,
  filterAndSortTasks,
  formatDateLabel,
  projectStatusLabels,
  taskPriorityLabels,
} from "../../lib/taskMetrics";
import type { DashboardData, Note, Project } from "../../types/models";

const RECENT_NOTES_LIMIT = 5;
const FAVORITES_LIMIT = 4;
const TASK_SUMMARY_LIMIT = 4;
const RECENT_PROJECTS_LIMIT = 3;

export interface HomePageProps {
  recentNotes: Note[];
  recentLoading: boolean;
  recentError: string | null;
  notes: Note[];
  notesLoading: boolean;
  notesError: string | null;
  projects: Project[];
  projectsLoading: boolean;
  projectsError: string | null;
  dashboardData: DashboardData | null;
  dashboardLoading: boolean;
  dashboardError: string | null;
  searchShortcutLabel: string;
  onFocusSearch: () => void;
  onCreateNote: () => void;
  onUseTemplate?: () => void;
  onSelectNote: (id: string) => void;
  onOpenAllNotes: () => void;
  onOpenFavorites: () => void;
  onOpenDashboard: () => void;
  onOpenProject: (id: string) => void;
  onCreateProject: () => void;
}

function byUpdatedAtDesc(left: { updated_at: string }, right: { updated_at: string }): number {
  return right.updated_at.localeCompare(left.updated_at);
}

function SectionHeading(props: {
  id: string;
  title: string;
  subtitle: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="home-section-heading">
      <div>
        <h3 id={props.id}>{props.title}</h3>
        <span>{props.subtitle}</span>
      </div>
      {props.action}
    </div>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <p className="home-state home-state-loading">
      <LoaderCircle size={14} className="spin" aria-hidden="true" />
      {label}
    </p>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <p className="home-state home-state-error" role="alert">
      <AlertTriangle size={14} aria-hidden="true" />
      {message}
    </p>
  );
}

function EmptyState(props: {
  icon: LucideIcon;
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  const Icon = props.icon;
  return (
    <div className="home-state">
      <Icon size={15} aria-hidden="true" />
      <p>{props.message}</p>
      <button type="button" className="home-state-action" onClick={props.onAction}>
        {props.actionLabel}
      </button>
    </div>
  );
}

function NoteRow(props: { note: Note; favorite?: boolean; onSelectNote: (id: string) => void }) {
  const title = props.note.title || "Sem título";
  return (
    <button
      type="button"
      className="home-note-row"
      onClick={() => props.onSelectNote(props.note.id)}
      aria-label={`Abrir nota ${title}`}
    >
      <span
        className={`home-note-icon${props.favorite ? " home-note-icon-favorite" : ""}`}
        aria-hidden="true"
      >
        {props.favorite ? <Heart size={14} fill="currentColor" /> : <FileText size={14} />}
      </span>
      <span className="home-note-copy">
        <strong>{title}</strong>
      </span>
      <time dateTime={props.note.updated_at}>{formatRelativeTime(props.note.updated_at)}</time>
      <ArrowUpRight size={14} className="home-note-open" aria-hidden="true" />
    </button>
  );
}

export function HomePage(props: HomePageProps) {
  const greeting = greetingForHour(new Date().getHours());
  const favorites = props.notes
    .filter((note) => note.is_favorite)
    .sort(byUpdatedAtDesc);
  const recentProjects = [...props.projects]
    .sort(byUpdatedAtDesc)
    .slice(0, RECENT_PROJECTS_LIMIT);
  const openTaskCount = props.dashboardData
    ? props.dashboardData.stats.todo_tasks + props.dashboardData.stats.in_progress_tasks
    : 0;
  const priorityTasks = props.dashboardData
    ? filterAndSortTasks(
        [...props.dashboardData.in_progress_tasks, ...props.dashboardData.todo_tasks],
        defaultTaskFilters,
      ).slice(0, TASK_SUMMARY_LIMIT)
    : [];

  return (
    <section className="home-page" aria-labelledby="home-title">
      <div className="home-inner">
        <header className="home-hero">
          <span className="eyebrow">INÍCIO</span>
          <h2 id="home-title">{greeting}</h2>
          <p>Seu espaço de conhecimento</p>
        </header>

        <button
          type="button"
          className="home-search"
          onClick={props.onFocusSearch}
          aria-label="Buscar notas, tarefas e projetos"
        >
          <Search size={17} aria-hidden="true" />
          <span>Buscar notas, tarefas, projetos...</span>
          <kbd>{props.searchShortcutLabel}</kbd>
        </button>

        <div className="home-quick-actions">
          <button type="button" className="home-action-card" onClick={props.onCreateNote}>
            <span className="home-action-icon" aria-hidden="true">
              <FilePlus2 size={18} />
            </span>
            <span className="home-action-copy">
              <strong>Nova nota</strong>
              <span>Começar do zero</span>
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="home-action-card"
            onClick={props.onUseTemplate}
            disabled={!props.onUseTemplate}
          >
            <span className="home-action-icon" aria-hidden="true">
              <LayoutTemplate size={18} />
            </span>
            <span className="home-action-copy">
              <strong>Usar template</strong>
              <span>Criar com modelo</span>
            </span>
            {props.onUseTemplate ? <ArrowUpRight size={15} aria-hidden="true" /> : <span className="home-action-badge">Em breve</span>}
          </button>
        </div>

        <section className="home-section" aria-labelledby="home-continue-heading">
          <SectionHeading
            id="home-continue-heading"
            title="Continuar trabalhando"
            subtitle="Notas abertas ou modificadas recentemente"
            action={
              <button type="button" className="home-link-button" onClick={props.onOpenAllNotes}>
                Ver todas <ArrowRight size={12} aria-hidden="true" />
              </button>
            }
          />
          {props.recentLoading && props.recentNotes.length === 0 ? (
            <LoadingState label="Carregando notas recentes..." />
          ) : props.recentError ? (
            <ErrorState message={props.recentError} />
          ) : props.recentNotes.length === 0 ? (
            <EmptyState
              icon={FilePlus2}
              message="Nenhuma nota aberta recentemente."
              actionLabel="Criar primeira nota"
              onAction={props.onCreateNote}
            />
          ) : (
            <div className="home-note-list">
              {props.recentNotes.slice(0, RECENT_NOTES_LIMIT).map((note) => (
                <NoteRow key={note.id} note={note} onSelectNote={props.onSelectNote} />
              ))}
            </div>
          )}
        </section>

        <div className="home-split-grid">
          <section className="home-section" aria-labelledby="home-favorites-heading">
            <SectionHeading
              id="home-favorites-heading"
              title="Favoritas"
              subtitle={`${favorites.length} ${
                favorites.length === 1 ? "nota favorita" : "notas favoritas"
              }`}
              action={
                <button type="button" className="home-link-button" onClick={props.onOpenFavorites}>
                  Ver favoritas <ArrowRight size={12} aria-hidden="true" />
                </button>
              }
            />
            {props.notesLoading && props.notes.length === 0 ? (
              <LoadingState label="Carregando notas..." />
            ) : props.notesError ? (
              <ErrorState message={props.notesError} />
            ) : favorites.length === 0 ? (
              <EmptyState
                icon={Heart}
                message="Nenhuma nota marcada como favorita."
                actionLabel="Explorar notas"
                onAction={props.onOpenAllNotes}
              />
            ) : (
              <div className="home-note-list">
                {favorites.slice(0, FAVORITES_LIMIT).map((note) => (
                  <NoteRow
                    key={note.id}
                    note={note}
                    favorite
                    onSelectNote={props.onSelectNote}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="home-section" aria-labelledby="home-tasks-heading">
            <SectionHeading
              id="home-tasks-heading"
              title="Tarefas pendentes"
              subtitle={
                props.dashboardData
                  ? `${openTaskCount} ${openTaskCount === 1 ? "tarefa em aberto" : "tarefas em aberto"}`
                  : "Resumo das tarefas em aberto"
              }
              action={
                <button type="button" className="home-link-button" onClick={props.onOpenDashboard}>
                  Abrir tarefas <ArrowRight size={12} aria-hidden="true" />
                </button>
              }
            />
            {props.dashboardLoading && !props.dashboardData ? (
              <LoadingState label="Carregando tarefas..." />
            ) : !props.dashboardData ? (
              <ErrorState message={props.dashboardError || "Não foi possível carregar as tarefas."} />
            ) : openTaskCount === 0 ? (
              <EmptyState
                icon={CalendarClock}
                message="Nenhuma tarefa em aberto."
                actionLabel="Ver dashboard"
                onAction={props.onOpenDashboard}
              />
            ) : (
              <div className="home-task-list">
                {priorityTasks.map((task) => (
                  <div key={task.id} className="home-task-row">
                    <div className="home-task-body">
                      <span className="home-task-title">{task.title}</span>
                      <span className="home-task-meta">
                        <span className={`priority-badge priority-${task.priority}`}>
                          {taskPriorityLabels[task.priority]}
                        </span>
                        {task.due_date && (
                          <span
                            className={`task-due-badge${task.is_overdue ? " task-due-overdue" : ""}`}
                          >
                            <CalendarClock size={11} aria-hidden="true" />
                            {task.is_overdue
                              ? `Atrasada · ${formatDateLabel(task.due_date)}`
                              : formatDateLabel(task.due_date)}
                          </span>
                        )}
                        <span className="home-task-project">{task.project_name}</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="home-section" aria-labelledby="home-projects-heading">
          <SectionHeading
            id="home-projects-heading"
            title="Projetos recentes"
            subtitle="Atualizados recentemente"
            action={
              <button type="button" className="home-link-button" onClick={props.onOpenDashboard}>
                Ver dashboard <ArrowRight size={12} aria-hidden="true" />
              </button>
            }
          />
          {props.projectsLoading && props.projects.length === 0 ? (
            <LoadingState label="Carregando projetos..." />
          ) : props.projectsError ? (
            <ErrorState message={props.projectsError} />
          ) : recentProjects.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              message="Nenhum projeto criado ainda."
              actionLabel="Criar projeto"
              onAction={props.onCreateProject}
            />
          ) : (
            <div className="home-project-list">
              {recentProjects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  className="home-project-row"
                  onClick={() => props.onOpenProject(project.id)}
                  aria-label={`Abrir projeto ${project.name}`}
                >
                  <span className="home-project-icon" aria-hidden="true">
                    <FolderKanban size={15} />
                  </span>
                  <span className="home-project-name">{project.name}</span>
                  <span className={`status-badge status-project-${project.status}`}>
                    {projectStatusLabels[project.status]}
                  </span>
                  <ArrowUpRight size={14} className="home-note-open" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
