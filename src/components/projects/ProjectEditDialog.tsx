import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import type { Project, ProjectStatus } from "../../types/models";

interface ProjectEditDialogProps {
  project: Project | null;
  onClose: () => void;
  onSave: (project: Project) => Promise<void>;
}

const statuses: Array<{ value: ProjectStatus; label: string }> = [
  { value: "active", label: "Ativo" },
  { value: "paused", label: "Pausado" },
  { value: "completed", label: "Concluído" },
  { value: "archived", label: "Arquivado" },
];

export function ProjectEditDialog({ project, onClose, onSave }: ProjectEditDialogProps) {
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? "active");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  useEffect(() => {
    if (!project) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setName(project.name);
    setDescription(project.description ?? "");
    setStatus(project.status);
    setError(null);
    requestAnimationFrame(() => nameInputRef.current?.focus());
    return () => {
      requestAnimationFrame(() => returnFocusRef.current?.focus());
    };
  }, [project]);

  if (!project) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === "Escape" && !isSaving) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])",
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

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("O nome do projeto não pode ficar vazio.");
      nameInputRef.current?.focus();
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSave({
        ...project,
        name: trimmedName,
        description: description.trim() || null,
        status,
      });
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="note-link-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSaving) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="task-modal project-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-edit-title"
        onKeyDown={handleKeyDown}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="task-modal-header">
          <div>
            <span className="eyebrow">EDITAR PROJETO</span>
            <h3 id="project-edit-title">{project.name}</h3>
          </div>
          <button type="button" className="icon-button" aria-label="Fechar edição do projeto" disabled={isSaving} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <form className="project-edit-form" onSubmit={(event) => void submit(event)}>
          {error && <p className="task-form-error" role="alert">{error}</p>}
          <label className="form-field">
            <span>Nome do projeto *</span>
            <input ref={nameInputRef} value={name} onChange={(event) => setName(event.target.value)} disabled={isSaving} />
          </label>
          <label className="form-field">
            <span>Status</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as ProjectStatus)} disabled={isSaving}>
              {statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="form-field">
            <span>Descrição</span>
            <textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} disabled={isSaving} />
          </label>
          <div className="project-edit-actions">
            <button type="button" className="settings-secondary-button" disabled={isSaving} onClick={onClose}>Cancelar</button>
            <button type="submit" className="settings-primary-button" disabled={isSaving}>
              {isSaving ? "Salvando..." : "Salvar projeto"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
