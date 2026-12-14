import {
  FilePlus2,
  FileText,
  LayoutTemplate,
  Folder,
  FolderKanban,
  Heart,
  House,
  LayoutDashboard,
  ListTodo,
  Moon,
  Search,
  Settings,
  Sun,
  Tag as TagIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Collection } from "../layout/Sidebar";
import {
  formatDateLabel,
  projectStatusLabels,
  taskPriorityLabels,
  taskStatusLabels,
} from "../../lib/taskMetrics";
import type {
  Folder as FolderModel,
  Note,
  Project,
  ProjectStatus,
  SearchResult,
  Tag,
  NoteTemplate,
  TaskPriority,
  TaskStatus,
} from "../../types/models";

export type CommandCategoryId =
  | "action"
  | "navigation"
  | "note"
  | "project"
  | "task"
  | "folder"
  | "tag"
  | "template";

export interface CommandCategory {
  id: CommandCategoryId;
  label: string;
}

export const COMMAND_CATEGORIES: readonly CommandCategory[] = [
  { id: "action", label: "Ações" },
  { id: "navigation", label: "Navegação" },
  { id: "note", label: "Notas" },
  { id: "project", label: "Projetos" },
  { id: "task", label: "Tarefas" },
  { id: "folder", label: "Pastas" },
  { id: "tag", label: "Tags" },
  { id: "template", label: "Templates" },
];

export interface CommandItem {
  id: string;
  category: CommandCategoryId;
  title: string;
  description?: string;
  icon: LucideIcon;
  keywords?: string[];
  shortcut?: string;
  execute: () => void;
}

export interface CommandRegistryContext {
  theme: "light" | "dark";
  canCreateTask: boolean;
  usage: Record<string, number>;
  recentNotes: Note[];
  projects: Project[];
  folders: FolderModel[];
  tags: Tag[];
  onCreateNote: () => void;
  onCreateProject: () => void;
  onCreateTask: () => void;
  onNavigate: (collection: Collection) => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onSearchNotes: () => void;
  onOpenNote: (id: string) => void;
  onOpenSearchResult: (result: SearchResult) => void;
  templates: NoteTemplate[];
  onUseTemplate: (template?: NoteTemplate) => void;
  onManageTemplates: () => void;
  onNewTemplate: () => void;
}

const EMPTY_STATE_NOTE_LIMIT = 5;
const EMPTY_STATE_PROJECT_LIMIT = 3;
const EMPTY_STATE_FOLDER_LIMIT = 3;
const EMPTY_STATE_TAG_LIMIT = 3;
export const MAX_SEARCH_RESULTS = 20;
export const MAX_STATIC_MATCHES = 6;

const ENTITY_ICONS: Record<SearchResult["entityType"], LucideIcon> = {
  note: FileText,
  project: FolderKanban,
  task: ListTodo,
  folder: Folder,
  tag: TagIcon,
};

function projectStatusLabel(status: string | null): string | null {
  if (!status) return null;
  return projectStatusLabels[status as ProjectStatus] ?? status;
}

function taskStatusLabel(status: string | null): string | null {
  if (!status) return null;
  return taskStatusLabels[status as TaskStatus] ?? status;
}

function taskPriorityLabel(priority: string | null): string | null {
  if (!priority) return null;
  return taskPriorityLabels[priority as TaskPriority] ?? priority;
}

function compactDescription(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(" · ");
}

function searchResultDescription(result: SearchResult): string {
  switch (result.entityType) {
    case "note":
      return compactDescription([
        result.folderName ? `Pasta: ${result.folderName}` : null,
        result.snippet,
      ]) || "Nota";
    case "project":
      return compactDescription(["Projeto", projectStatusLabel(result.status)]) || "Projeto";
    case "task":
      return compactDescription([
        result.projectName,
        taskStatusLabel(result.status),
        taskPriorityLabel(result.priority),
        result.dueDate ? `Prazo: ${formatDateLabel(result.dueDate)}` : null,
      ]) || "Tarefa";
    case "folder":
      return "Pasta";
    case "tag":
      return "Tag";
  }
}

function hasId(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function noteCommand(note: Note, onOpenNote: (id: string) => void): CommandItem {
  return {
    id: `note:${note.id}`,
    category: "note",
    title: note.title || "Sem título",
    description: note.is_favorite ? "Nota favorita" : "Nota recente",
    icon: FileText,
    keywords: ["nota", note.title],
    execute: () => onOpenNote(note.id),
  };
}

function projectCommand(project: Project, onNavigate: (collection: Collection) => void): CommandItem {
  return {
    id: `project:${project.id}`,
    category: "project",
    title: project.name,
    description: compactDescription(["Projeto", projectStatusLabel(project.status)]),
    icon: FolderKanban,
    keywords: ["projeto", project.name],
    execute: () => onNavigate({ type: "project", id: project.id }),
  };
}

function folderCommand(folder: FolderModel, onNavigate: (collection: Collection) => void): CommandItem {
  return {
    id: `folder:${folder.id}`,
    category: "folder",
    title: folder.name,
    description: "Pasta",
    icon: Folder,
    keywords: ["pasta", folder.name],
    execute: () => onNavigate({ type: "folder", id: folder.id }),
  };
}

function tagCommand(tag: Tag, onNavigate: (collection: Collection) => void): CommandItem {
  return {
    id: `tag:${tag.id}`,
    category: "tag",
    title: tag.name,
    description: "Tag",
    icon: TagIcon,
    keywords: ["tag", tag.name],
    execute: () => onNavigate({ type: "tag", id: tag.id }),
  };
}

function searchResultCommand(
  result: SearchResult,
  onOpenSearchResult: (result: SearchResult) => void,
): CommandItem {
  return {
    id: `search:${result.entityType}:${result.entityId}`,
    category: result.entityType,
    title: result.title || "Sem título",
    description: searchResultDescription(result),
    icon: ENTITY_ICONS[result.entityType],
    keywords: [result.entityType, result.title],
    execute: () => onOpenSearchResult(result),
  };
}

export function buildQuickActions(context: CommandRegistryContext): CommandItem[] {
  const actions: CommandItem[] = [
    {
      id: "action:new-note",
      category: "action",
      title: "Nova nota",
      description: "Criar uma nota em branco",
      icon: FilePlus2,
      keywords: ["criar", "nota", "nova"],
      execute: context.onCreateNote,
    },
    {
      id: "action:new-project",
      category: "action",
      title: "Novo projeto",
      description: "Criar um projeto",
      icon: FolderKanban,
      keywords: ["criar", "projeto", "novo"],
      execute: context.onCreateProject,
    },
  ];

  if (context.canCreateTask) {
    actions.push({
      id: "action:new-task",
      category: "action",
      title: "Nova tarefa",
      description: "Criar uma tarefa no projeto aberto",
      icon: ListTodo,
      keywords: ["criar", "tarefa", "nova"],
      execute: context.onCreateTask,
    });
  }

  actions.push(
    {
      id: "action:use-template",
      category: "action",
      title: "Usar template",
      description: "Abrir seletor de templates",
      icon: LayoutTemplate,
      keywords: ["modelo", "template", "nota"],
      execute: () => context.onUseTemplate(),
    },
    {
      id: "action:manage-templates",
      category: "action",
      title: "Gerenciar templates",
      description: "Editar, duplicar ou excluir modelos personalizados",
      icon: LayoutTemplate,
      keywords: ["modelo", "template", "editar", "excluir"],
      execute: context.onManageTemplates,
    },
    {
      id: "action:new-template",
      category: "action",
      title: "Novo template",
      description: "Criar um modelo personalizado",
      icon: LayoutTemplate,
      keywords: ["modelo", "template", "criar"],
      execute: context.onNewTemplate,
    },
    {
      id: "action:create-note-with-template",
      category: "action",
      title: "Criar nota com template",
      description: "Localizar um modelo e criar uma nota",
      icon: FilePlus2,
      keywords: ["modelo", "template", "nota", "criar"],
      execute: () => context.onUseTemplate(),
    },
    {
      id: "action:open-dashboard",
      category: "action",
      title: "Abrir Dashboard",
      description: "Ver projetos e tarefas",
      icon: LayoutDashboard,
      keywords: ["dashboard", "projetos", "tarefas"],
      execute: () => context.onNavigate({ type: "dashboard" }),
    },
    {
      id: "action:open-home",
      category: "action",
      title: "Abrir Início",
      description: "Voltar para a Home",
      icon: House,
      keywords: ["inicio", "home", "pagina inicial"],
      execute: () => context.onNavigate({ type: "home" }),
    },
    {
      id: "action:open-settings",
      category: "action",
      title: "Abrir configurações",
      description: "Preferências, atalhos e backup",
      icon: Settings,
      keywords: ["configuracoes", "preferencias", "ajustes"],
      execute: context.onOpenSettings,
    },
    {
      id: "action:toggle-theme",
      category: "action",
      title: "Alternar tema",
      description: context.theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro",
      icon: context.theme === "dark" ? Sun : Moon,
      keywords: ["tema", "claro", "escuro", "aparencia"],
      execute: context.onToggleTheme,
    },
    {
      id: "action:search-notes",
      category: "action",
      title: "Buscar notas",
      description: "Usar a busca global de notas",
      icon: Search,
      keywords: ["buscar", "pesquisar", "notas"],
      execute: context.onSearchNotes,
    },
  );

  return actions;
}

export function sortCommandsByUsage(
  commands: CommandItem[],
  usage: Record<string, number>,
): CommandItem[] {
  return [...commands].sort((left, right) => (usage[right.id] ?? 0) - (usage[left.id] ?? 0));
}

export function buildNavigationCommands(context: CommandRegistryContext): CommandItem[] {
  return [
    {
      id: "navigation:home",
      category: "navigation",
      title: "Início",
      description: "Abrir a Home",
      icon: House,
      keywords: ["inicio", "home"],
      execute: () => context.onNavigate({ type: "home" }),
    },
    {
      id: "navigation:notes",
      category: "navigation",
      title: "Notas",
      description: "Ver todas as notas",
      icon: FileText,
      keywords: ["notas", "todas"],
      execute: () => context.onNavigate({ type: "all" }),
    },
    {
      id: "navigation:favorites",
      category: "navigation",
      title: "Favoritas",
      description: "Ver notas favoritas",
      icon: Heart,
      keywords: ["favoritas", "favoritos"],
      execute: () => context.onNavigate({ type: "favorites" }),
    },
    {
      id: "navigation:projects",
      category: "navigation",
      title: "Projetos",
      description: "Ver projetos no Dashboard",
      icon: FolderKanban,
      keywords: ["projetos", "dashboard"],
      execute: () => context.onNavigate({ type: "dashboard" }),
    },
    {
      id: "navigation:tasks",
      category: "navigation",
      title: "Tarefas",
      description: "Ver tarefas no Dashboard",
      icon: ListTodo,
      keywords: ["tarefas", "dashboard"],
      execute: () => context.onNavigate({ type: "dashboard" }),
    },
    {
      id: "navigation:dashboard",
      category: "navigation",
      title: "Dashboard",
      description: "Visão geral de projetos e tarefas",
      icon: LayoutDashboard,
      keywords: ["dashboard", "visao geral"],
      execute: () => context.onNavigate({ type: "dashboard" }),
    },
    {
      id: "navigation:settings",
      category: "navigation",
      title: "Configurações",
      description: "Preferências, atalhos e backup",
      icon: Settings,
      keywords: ["configuracoes", "preferencias", "ajustes"],
      execute: context.onOpenSettings,
    },
  ];
}

export function buildEmptyStateEntityCommands(context: CommandRegistryContext): CommandItem[] {
  const notes = context.recentNotes
    .filter((note) => hasId(note.id))
    .slice(0, EMPTY_STATE_NOTE_LIMIT)
    .map((note) => noteCommand(note, context.onOpenNote));
  const projects = [...context.projects]
    .filter((project) => hasId(project.id))
    .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
    .slice(0, EMPTY_STATE_PROJECT_LIMIT)
    .map((project) => projectCommand(project, context.onNavigate));
  const folders = [...context.folders]
    .filter((folder) => hasId(folder.id))
    .sort((left, right) => left.name.localeCompare(right.name))
    .slice(0, EMPTY_STATE_FOLDER_LIMIT)
    .map((folder) => folderCommand(folder, context.onNavigate));
  const tags = [...context.tags]
    .filter((tag) => hasId(tag.id))
    .sort((left, right) => left.name.localeCompare(right.name))
    .slice(0, EMPTY_STATE_TAG_LIMIT)
    .map((tag) => tagCommand(tag, context.onNavigate));

  return [...notes, ...projects, ...folders, ...tags];
}

export function buildSearchResultCommands(
  results: SearchResult[],
  onOpenSearchResult: (result: SearchResult) => void,
): CommandItem[] {
  return results
    .filter(
      (result) =>
        hasId(result.entityId) && (result.entityType !== "task" || hasId(result.projectId)),
    )
    .slice(0, MAX_SEARCH_RESULTS)
    .map((result) => searchResultCommand(result, onOpenSearchResult));
}

export function buildTemplateCommands(
  templates: NoteTemplate[],
  onUseTemplate: (template: NoteTemplate) => void,
): CommandItem[] {
  return templates.map((template) => ({
    id: `template:${template.id}`,
    category: "template",
    title: template.name,
    description: `${template.description} · ${template.is_builtin ? "Nativo" : "Personalizado"}`,
    icon: LayoutTemplate,
    keywords: ["template", "modelo", template.category, template.name],
    execute: () => onUseTemplate(template),
  }));
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterCommands(commands: CommandItem[], query: string): CommandItem[] {
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return commands;

  return commands.filter((command) => {
    const haystack = normalizeText(
      [command.title, command.description ?? "", ...(command.keywords ?? [])].join(" "),
    );
    return tokens.every((token) => haystack.includes(token));
  });
}

export interface CommandGroup {
  category: CommandCategory;
  items: CommandItem[];
}

export function groupCommands(commands: CommandItem[]): CommandGroup[] {
  return COMMAND_CATEGORIES.flatMap((category) => {
    const items = commands.filter((command) => command.category === category.id);
    return items.length > 0 ? [{ category, items }] : [];
  });
}
