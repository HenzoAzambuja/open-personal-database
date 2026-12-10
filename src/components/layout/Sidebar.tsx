import { useState } from "react";
import {
  ChevronDown, ChevronRight, FilePlus2, Folder, FolderPlus, Heart,
  Layers3, LayoutDashboard, MoreHorizontal, Plus, Tag as TagIcon, Trash2, FolderKanban,
  Files, Pencil,
} from "lucide-react";
import type { Folder as FolderModel, Note, Project, Tag } from "../../types/models";
import { RecentNotes } from "./RecentNotes";

export type Collection =
  | { type: "dashboard" }
  | { type: "all" }
  | { type: "favorites" }
  | { type: "folder"; id: string }
  | { type: "project"; id: string }
  | { type: "tag"; id: string };

interface SidebarProps {
  folders: FolderModel[];
  notes: Note[];
  projects: Project[];
  tags: Tag[];
  visibleNotes: Note[];
  recentNotes: Note[];
  recentNotesLoading: boolean;
  recentNotesError: string | null;
  selectedNoteId: string | null;
  collection: Collection;
  onSelectCollection: (collection: Collection) => void;
  onSelectNote: (id: string) => void;
  onCreateNote: (folderId?: string | null) => void;
  onCreateFolder: (parentId?: string | null) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onCreateProject: () => void;
  onEditProject: (project: Project) => void;
  onDeleteProject: (id: string) => void;
  onCreateTag: () => void;
  onRenameTag: (id: string, name: string) => void;
  onDeleteTag: (id: string) => void;
}

interface FolderBranchProps {
  folder: FolderModel;
  allFolders: FolderModel[];
  notes: Note[];
  collection: Collection;
  selectedNoteId: string | null;
  onSelectCollection: (collection: Collection) => void;
  onSelectNote: (id: string) => void;
  onCreateNote: (folderId?: string | null) => void;
  onCreateFolder: (parentId?: string | null) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
}

function FolderBranch(props: FolderBranchProps) {
  const { folder, allFolders, notes, collection, selectedNoteId } = props;
  const [open, setOpen] = useState(true);
  const children = allFolders.filter((item) => item.parent_id === folder.id);
  const folderNotes = notes.filter((note) => note.folder_id === folder.id);
  const active = collection.type === "folder" && collection.id === folder.id;
  return (
    <div className="tree-branch">
      <div className={`tree-folder ${active ? "tree-active" : ""}`}>
        <button className="tree-main" onClick={() => { props.onSelectCollection({ type: "folder", id: folder.id }); setOpen(!open); }}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <Folder size={15} />
          <span>{folder.name}</span>
        </button>
        <div className="tree-actions">
          <button title="Nova nota nesta pasta" onClick={() => props.onCreateNote(folder.id)}><FilePlus2 size={13} /></button>
          <button title="Nova subpasta" onClick={() => props.onCreateFolder(folder.id)}><FolderPlus size={13} /></button>
          <button title="Renomear pasta" onClick={() => {
            const name = window.prompt("Novo nome da pasta:", folder.name)?.trim();
            if (name) props.onRenameFolder(folder.id, name);
          }}><Pencil size={13} /></button>
          <button title="Excluir pasta" onClick={() => {
            if (window.confirm(`Excluir a pasta "${folder.name}"? As notas serão preservadas.`)) props.onDeleteFolder(folder.id);
          }}><Trash2 size={13} /></button>
        </div>
      </div>
      {open && (
        <div className="tree-children">
          {folderNotes.map((note) => (
            <button key={note.id} className={`note-row ${selectedNoteId === note.id ? "note-active" : ""}`} onClick={() => props.onSelectNote(note.id)}>
              <span className="note-row-marker" />
              <span className="note-row-title">{note.title || "Sem título"}</span>
              {note.is_favorite && <Heart size={12} className="favorite-mark" fill="currentColor" />}
            </button>
          ))}
          {children.map((child) => (
            <FolderBranch key={child.id} {...props} folder={child} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Sidebar(props: SidebarProps) {
  const roots = props.folders.filter((folder) => !folder.parent_id || !props.folders.some((item) => item.id === folder.parent_id));
  const active = (type: Collection["type"]) => props.collection.type === type;
  return (
    <aside className="sidebar">
      <div className="sidebar-heading">
        <span>Biblioteca</span>
        <button title="Criar nota" onClick={() => props.onCreateNote(null)}><Plus size={16} /></button>
      </div>
      <nav className="primary-nav">
        <button className={active("dashboard") ? "nav-active" : ""} onClick={() => props.onSelectCollection({ type: "dashboard" })}>
          <LayoutDashboard size={16} /><span>Dashboard</span><small>{props.projects.length}</small>
        </button>
        <button className={active("all") ? "nav-active" : ""} onClick={() => props.onSelectCollection({ type: "all" })}>
          <Files size={16} /><span>Todas as notas</span><small>{props.notes.length}</small>
        </button>
        <button className={active("favorites") ? "nav-active" : ""} onClick={() => props.onSelectCollection({ type: "favorites" })}>
          <Heart size={16} /><span>Favoritas</span><small>{props.notes.filter((note) => note.is_favorite).length}</small>
        </button>
      </nav>
      <RecentNotes
        notes={props.recentNotes}
        isLoading={props.recentNotesLoading}
        error={props.recentNotesError}
        selectedNoteId={props.selectedNoteId}
        onSelectNote={props.onSelectNote}
      />
      {props.collection.type !== "all" && props.collection.type !== "dashboard" && (
        <section className="collection-note-list">
          <div className="section-heading"><span>Notas nesta visualização</span><small>{props.visibleNotes.length}</small></div>
          {props.visibleNotes.map((note) => (
            <button key={note.id} className={`note-row ${props.selectedNoteId === note.id ? "note-active" : ""}`} onClick={() => props.onSelectNote(note.id)}>
              <span className="note-row-marker" /><span className="note-row-title">{note.title || "Sem título"}</span>
              {note.is_favorite && <Heart size={12} className="favorite-mark" fill="currentColor" />}
            </button>
          ))}
          {!props.visibleNotes.length && <p className="sidebar-empty">Nenhuma nota nesta visualização.</p>}
        </section>
      )}
      <section className="sidebar-section">
        <div className="section-heading">
          <span>Pastas</span>
          <button title="Criar pasta" onClick={() => props.onCreateFolder(null)}><Plus size={14} /></button>
        </div>
        <div className="tree-list">
          {roots.length ? roots.map((folder) => (
            <FolderBranch
              key={folder.id}
              folder={folder}
              allFolders={props.folders}
              notes={props.notes}
              collection={props.collection}
              selectedNoteId={props.selectedNoteId}
              onSelectCollection={props.onSelectCollection}
              onSelectNote={props.onSelectNote}
              onCreateNote={props.onCreateNote}
              onCreateFolder={props.onCreateFolder}
              onRenameFolder={props.onRenameFolder}
              onDeleteFolder={props.onDeleteFolder}
            />
          )) : <p className="sidebar-empty">Nenhuma pasta criada.</p>}
          {props.notes.filter((note) => !note.folder_id).map((note) => (
            <button key={note.id} className={`note-row root-note ${props.selectedNoteId === note.id ? "note-active" : ""}`} onClick={() => props.onSelectNote(note.id)}>
              <span className="note-row-marker" /><span className="note-row-title">{note.title || "Sem título"}</span>
              {note.is_favorite && <Heart size={12} className="favorite-mark" fill="currentColor" />}
            </button>
          ))}
        </div>
      </section>
      <section className="sidebar-section">
        <div className="section-heading"><span>Projetos</span><button title="Criar projeto" onClick={props.onCreateProject}><Plus size={14} /></button></div>
        {props.projects.length ? props.projects.map((project) => (
          <div className={`collection-row ${props.collection.type === "project" && props.collection.id === project.id ? "collection-active" : ""}`} key={project.id}>
            <button className="collection-main" onClick={() => props.onSelectCollection({ type: "project", id: project.id })}>
              <FolderKanban size={15} /><span>{project.name}</span>
            </button>
            <button className="collection-delete" title="Editar projeto" onClick={() => props.onEditProject(project)}><Pencil size={13} /></button>
            <button className="collection-delete" title="Excluir projeto" onClick={() => {
              if (window.confirm(`Excluir o projeto "${project.name}"? As tarefas vinculadas também serão removidas, mas as notas serão preservadas.`)) props.onDeleteProject(project.id);
            }}><Trash2 size={13} /></button>
          </div>
        )) : <p className="sidebar-empty">Nenhum projeto criado.</p>}
      </section>
      <section className="sidebar-section tag-section">
        <div className="section-heading"><span>Tags</span><button title="Criar tag" onClick={props.onCreateTag}><Plus size={14} /></button></div>
        {props.tags.length ? props.tags.map((tag) => (
          <div className={`collection-row ${props.collection.type === "tag" && props.collection.id === tag.id ? "collection-active" : ""}`} key={tag.id}>
            <button className="collection-main" onClick={() => props.onSelectCollection({ type: "tag", id: tag.id })}>
              <TagIcon size={14} style={{ color: tag.color || undefined }} /><span>{tag.name}</span>
            </button>
            <div className="collection-tools">
              <button title="Renomear tag" onClick={() => {
                const name = window.prompt("Novo nome da tag:", tag.name)?.trim();
                if (name) props.onRenameTag(tag.id, name);
              }}><MoreHorizontal size={13} /></button>
              <button title="Excluir tag" onClick={() => {
                if (window.confirm(`Excluir a tag "${tag.name}"?`)) props.onDeleteTag(tag.id);
              }}><Trash2 size={13} /></button>
            </div>
          </div>
        )) : <p className="sidebar-empty">Nenhuma tag criada.</p>}
      </section>
      <div className="sidebar-footer"><Layers3 size={14} /><span>Armazenamento local SQLite</span></div>
    </aside>
  );
}
