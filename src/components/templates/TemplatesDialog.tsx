import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  BookOpen, Copy, FileText, FlaskConical, FolderKanban, GraduationCap,
  LayoutTemplate, LoaderCircle, Pencil, Plus, Search, Trash2, Users, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { MarkdownPreview } from "../editor/MarkdownPreview";
import type { Folder, Note, NoteTemplate, NoteTemplateInput, Project } from "../../types/models";

const TEMPLATE_ICONS: Record<string, LucideIcon> = {
  FileText, GraduationCap, Users, FolderKanban, BookOpen, FlaskConical, LayoutTemplate,
};
const ICON_NAMES = Object.keys(TEMPLATE_ICONS);
type DialogMode = "select" | "manage" | "form";

interface TemplatesDialogProps {
  initialMode: "select" | "manage" | "create";
  initialTemplateId: string | null;
  templates: NoteTemplate[];
  notes: Note[];
  folders: Folder[];
  projects: Project[];
  isLoading: boolean;
  loadError: string | null;
  onClose: () => void;
  onCreate: (input: NoteTemplateInput) => Promise<NoteTemplate>;
  onUpdate: (id: string, input: NoteTemplateInput) => Promise<NoteTemplate>;
  onDelete: (id: string) => Promise<void>;
  onUse: (template: NoteTemplate, folderId: string | null, projectId: string | null) => Promise<void>;
}

const emptyInput: NoteTemplateInput = {
  name: "Novo template", description: "", category: "Pessoal", icon: "FileText", content: "",
};

export function TemplatesDialog(props: TemplatesDialogProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<DialogMode>(props.initialMode === "create" ? "form" : props.initialMode);
  const [selected, setSelected] = useState<NoteTemplate | null>(() => props.templates.find((template) => template.id === props.initialTemplateId) ?? null);
  const [editing, setEditing] = useState<NoteTemplate | null>(null);
  const [input, setInput] = useState<NoteTemplateInput>(emptyInput);
  const [sourceId, setSourceId] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");
  const [saving, setSaving] = useState(false);
  const [using, setUsing] = useState(false);
  const [folderId, setFolderId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const categories = useMemo(() => ["Todas", ...new Set(props.templates.map((item) => item.category))], [props.templates]);
  const visibleTemplates = props.templates.filter((template) =>
    (category === "Todas" || template.category === category)
      && `${template.name} ${template.description} ${template.category}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );

  useEffect(() => {
    const active = document.activeElement;
    previousFocusRef.current = active instanceof HTMLElement ? active : null;
    return () => {
      const target = previousFocusRef.current;
      if (target?.isConnected) target.focus();
    };
  }, []);

  useEffect(() => {
    const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
    );
    firstFocusable?.focus();
  }, [mode]);

  const openCreate = () => {
    setEditing(null);
    setInput(emptyInput);
    setSourceId("");
    setError(null);
    setMode("form");
  };
  const openEdit = (template: NoteTemplate) => {
    setEditing(template);
    setInput({ name: template.name, description: template.description, category: template.category, icon: template.icon, content: template.content });
    setError(null);
    setMode("form");
  };
  const duplicate = (template: NoteTemplate) => {
    setEditing(null);
    setInput({ name: `${template.name} (cópia)`, description: template.description, category: template.category, icon: template.icon, content: template.content });
    setError(null);
    setMode("form");
  };
  const save = async () => {
    if (!input.name.trim() || !input.category.trim()) { setError("Informe nome e categoria."); return; }
    setSaving(true);
    setError(null);
    try {
      await (editing ? props.onUpdate(editing.id, input) : props.onCreate(input));
      setMode("manage");
      setSelected(null);
    } catch (reason) { setError(`Falha ao salvar template: ${String(reason)}`); }
    finally { setSaving(false); }
  };
  const remove = async (template: NoteTemplate) => {
    if (template.is_builtin || !window.confirm(`Excluir o template “${template.name}”?`)) return;
    setError(null);
    try { await props.onDelete(template.id); if (selected?.id === template.id) setSelected(null); }
    catch (reason) { setError(`Falha ao excluir template: ${String(reason)}`); }
  };
  const useTemplate = async () => {
    if (!selected || using) return;
    setUsing(true);
    setError(null);
    try { await props.onUse(selected, folderId || null, projectId || null); }
    catch (reason) { setError(`Falha ao criar nota: ${String(reason)}`); setUsing(false); }
  };
  const sourceChanged = (id: string) => {
    setSourceId(id);
    const note = props.notes.find((item) => item.id === id);
    if (note) setInput((current) => ({ ...current, name: note.title || "Template sem título", content: note.content }));
  };

  const handleDialogKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      props.onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="templates-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onClose(); }}>
      <section ref={dialogRef} tabIndex={-1} className="templates-dialog" role="dialog" aria-modal="true" aria-labelledby="templates-title" onKeyDown={handleDialogKeyDown}>
        <header className="templates-header">
          <div><span className="templates-eyebrow">MODELOS MARKDOWN</span><h2 id="templates-title">{mode === "form" ? (editing ? "Editar template" : "Novo template") : mode === "manage" ? "Gerenciar templates" : "Usar template"}</h2></div>
          <button type="button" className="icon-button" aria-label="Fechar" onClick={props.onClose}><X size={17} /></button>
        </header>
        {mode === "form" ? (
          <div className="templates-form">
            {!editing && <label>Começar a partir de uma nota<select value={sourceId} onChange={(event) => sourceChanged(event.target.value)}><option value="">Template vazio</option>{props.notes.map((note) => <option key={note.id} value={note.id}>{note.title || "Sem título"}</option>)}</select></label>}
            <div className="templates-form-grid">
              <label>Nome<input maxLength={120} value={input.name} onChange={(event) => setInput({ ...input, name: event.target.value })} /></label>
              <label>Categoria<input maxLength={80} value={input.category} onChange={(event) => setInput({ ...input, category: event.target.value })} /></label>
              <label className="templates-form-wide">Descrição<input maxLength={500} value={input.description} onChange={(event) => setInput({ ...input, description: event.target.value })} /></label>
              <label>Ícone<select value={input.icon} onChange={(event) => setInput({ ...input, icon: event.target.value })}>{ICON_NAMES.map((name) => <option key={name}>{name}</option>)}</select></label>
            </div>
            <label>Conteúdo Markdown<textarea className="templates-content-input" value={input.content} onChange={(event) => setInput({ ...input, content: event.target.value })} spellCheck={false} /></label>
            {error && <p className="templates-error" role="alert">{error}</p>}
            <footer className="templates-actions"><button type="button" className="secondary-button" onClick={() => setMode(editing ? "manage" : "select")}>Cancelar</button><button type="button" className="primary-button" disabled={saving} onClick={() => void save()}>{saving ? "Salvando..." : "Salvar template"}</button></footer>
          </div>
        ) : mode === "manage" ? (
          <div className="templates-manager">
            <div className="templates-toolbar"><button type="button" className="primary-button" onClick={openCreate}><Plus size={14} /> Novo template</button><span>Modelos nativos são protegidos. Duplique para personalizar.</span></div>
            {props.isLoading ? <p className="templates-state"><LoaderCircle className="spin" size={15} /> Carregando templates...</p> : props.loadError ? <p role="alert" className="templates-error">{props.loadError}</p> : props.templates.map((template) => {
              const Icon = TEMPLATE_ICONS[template.icon] ?? LayoutTemplate;
              return <article className="template-manage-row" key={template.id}><Icon size={17} /><div><strong>{template.name}</strong><span>{template.category} · {template.is_builtin ? "Nativo" : "Personalizado"}</span></div><button type="button" aria-label={`Duplicar ${template.name}`} title="Duplicar" onClick={() => duplicate(template)}><Copy size={15} /></button>{!template.is_builtin && <><button type="button" aria-label={`Editar ${template.name}`} title="Editar" onClick={() => openEdit(template)}><Pencil size={15} /></button><button type="button" aria-label={`Excluir ${template.name}`} title="Excluir" onClick={() => void remove(template)}><Trash2 size={15} /></button></>}</article>;
            })}
            {error && <p role="alert" className="templates-error">{error}</p>}
          </div>
        ) : (
          <>
            <div className="templates-picker-tools"><label className="templates-search"><Search size={15} /><input aria-label="Buscar templates" placeholder="Buscar templates..." value={query} onChange={(event) => setQuery(event.target.value)} /></label><select aria-label="Filtrar categoria" value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select><select aria-label="Pasta de destino" value={folderId} onChange={(event) => setFolderId(event.target.value)}><option value="">Sem pasta</option>{props.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select><select aria-label="Projeto de destino" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Sem projeto</option>{props.projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select><button type="button" className="secondary-button" onClick={() => setMode("manage")}>Gerenciar</button></div>
            <div className="templates-picker-body">
              <div className="templates-list" aria-label="Templates disponíveis">
                {props.isLoading ? <p className="templates-state"><LoaderCircle className="spin" size={15} /> Carregando templates...</p> : props.loadError ? <p role="alert" className="templates-error">{props.loadError}</p> : visibleTemplates.length === 0 ? <p className="templates-state">Nenhum template encontrado.</p> : visibleTemplates.map((template) => {
                  const Icon = TEMPLATE_ICONS[template.icon] ?? LayoutTemplate;
                  return <button type="button" className={`template-choice${selected?.id === template.id ? " template-choice-active" : ""}`} key={template.id} onClick={() => setSelected(template)}><Icon size={17} /><span><strong>{template.name}</strong><small>{template.description}</small></span><em>{template.is_builtin ? "Nativo" : "Meu template"}</em></button>;
                })}
              </div>
              <div className="templates-preview"><div className="templates-preview-heading"><strong>{selected?.name ?? "Pré-visualização"}</strong>{selected && <span>{selected.category}</span>}</div>{selected ? <MarkdownPreview content={selected.content} notes={[]} linkResolutions={[]} onNavigateNote={() => undefined} onOpenAttachment={() => undefined} onToggleTask={() => undefined} onError={setError} /> : <p>Selecione um template para visualizar o Markdown.</p>}</div>
            </div>
            <footer className="templates-footer"><button type="button" className="secondary-button" onClick={() => setMode("form")}><Plus size={14} /> Criar template</button>{error && <span role="alert" className="templates-error">{error}</span>}<button type="button" className="primary-button" disabled={!selected || using} onClick={() => void useTemplate()}>{using ? "Criando nota..." : "Criar nota"}</button></footer>
          </>
        )}
      </section>
    </div>
  );
}
