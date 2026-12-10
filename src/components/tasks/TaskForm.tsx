import { useEffect, useRef, useState } from "react";
import { FolderKanban, Trash2, X } from "lucide-react";
import type { Task, TaskInput, TaskPriority, TaskStatus } from "../../types/models";

interface TaskFormProps {
  isOpen: boolean;
  task: Task | null;
  projectName?: string;
  onClose: () => void;
  onSave: (input: TaskInput) => Promise<void>;
  onDelete?: (task: Task) => Promise<boolean>;
  onOpenProject?: (projectId: string) => void;
}

export function TaskForm({
  isOpen,
  task,
  projectName,
  onClose,
  onSave,
  onDelete,
  onOpenProject,
}: TaskFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setStatus(task?.status ?? "todo");
    setPriority(task?.priority ?? "medium");
    setDueDate(task?.due_date ?? "");
    setFormError(null);
    requestAnimationFrame(() => titleInputRef.current?.focus());
  }, [isOpen, task]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError("Informe o título da tarefa.");
      titleInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      await onSave({
        title: trimmedTitle,
        description: description.trim() || null,
        status,
        priority,
        due_date: dueDate.trim() || null,
      });
      onClose();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!task || !onDelete) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      const deleted = await onDelete(task);
      if (deleted) onClose();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="note-link-backdrop" onClick={() => !isSubmitting && onClose()}>
      <section
        className="task-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-form-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="task-modal-header">
          <div>
            <span className="eyebrow">{task ? "EDITAR TAREFA" : "NOVA TAREFA"}</span>
            <h3 id="task-form-title">{task ? task.title : "Criar tarefa"}</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Fechar janela de tarefa"
            disabled={isSubmitting}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {(projectName || task?.project_name) && (
          <div className="task-modal-project">
            <span>Projeto:</span>
            {task && onOpenProject ? (
              <button
                type="button"
                className="task-project-link"
                onClick={() => {
                  onClose();
                  onOpenProject(task.project_id);
                }}
              >
                <FolderKanban size={13} aria-hidden="true" />
                <span>{task.project_name}</span>
              </button>
            ) : (
              <strong>{projectName ?? task?.project_name}</strong>
            )}
          </div>
        )}

        <form className="task-form" onSubmit={(event) => void submit(event)}>
          {formError && (
            <p className="task-form-error" role="alert">
              {formError}
            </p>
          )}

          <label className="form-field">
            <span>Título *</span>
            <input
              ref={titleInputRef}
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Ex.: Definir estrutura das migrations"
              disabled={isSubmitting}
            />
          </label>

          <label className="form-field">
            <span>Descrição</span>
            <textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Detalhes opcionais sobre a tarefa..."
              disabled={isSubmitting}
            />
          </label>

          <div className="task-form-grid">
            <label className="form-field">
              <span>Status</span>
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value as TaskStatus)}
                disabled={isSubmitting}
              >
                <option value="todo">Pendente</option>
                <option value="in_progress">Em andamento</option>
                <option value="done">Concluída</option>
              </select>
            </label>

            <label className="form-field">
              <span>Prioridade</span>
              <select
                value={priority}
                onChange={(event) => setPriority(event.target.value as TaskPriority)}
                disabled={isSubmitting}
              >
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
              </select>
            </label>

            <label className="form-field">
              <span>Prazo</span>
              <div className="due-date-control">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  disabled={isSubmitting}
                />
                {dueDate && (
                  <button
                    type="button"
                    className="subtle-button"
                    onClick={() => setDueDate("")}
                    disabled={isSubmitting}
                  >
                    Remover
                  </button>
                )}
              </div>
            </label>
          </div>

          <div className="task-form-actions">
            {task && onDelete && (
              <button
                type="button"
                className="danger-button"
                disabled={isSubmitting}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={14} />
                Excluir tarefa
              </button>
            )}
            <div className="task-form-submit-group">
              <button
                type="button"
                className="settings-secondary-button"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="settings-primary-button"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Salvando..." : task ? "Salvar alterações" : "Criar tarefa"}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
