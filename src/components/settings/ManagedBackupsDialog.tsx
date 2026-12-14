import { useEffect, useState } from "react";
import { LoaderCircle, Trash2, X } from "lucide-react";
import { backupService, type ManagedBackup } from "../../services/backupService";

interface ManagedBackupsDialogProps {
  onClose: () => void;
  onRefreshStorage: () => Promise<boolean>;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let size = bytes / 1024;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function ManagedBackupsDialog({ onClose, onRefreshStorage }: ManagedBackupsDialogProps) {
  const [backups, setBackups] = useState<ManagedBackup[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const loadBackups = async (): Promise<void> => {
    try {
      setBackups(await backupService.listManaged());
    } catch (reason) {
      setError(`Falha ao listar backups: ${errorMessage(reason)}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadBackups(); }, []);

  const refreshAfterDelete = async (): Promise<void> => {
    const results = await Promise.allSettled([loadBackups(), onRefreshStorage()]);
    const failedRefresh = results.find((result) => result.status === "rejected");
    if (failedRefresh?.status === "rejected") {
      setError(`A exclusão foi concluída, mas não foi possível atualizar os dados: ${errorMessage(failedRefresh.reason)}`);
    } else if (results[1].status === "fulfilled" && !results[1].value) {
      setError("A exclusão foi concluída, mas não foi possível atualizar as métricas de armazenamento.");
    }
  };

  const deleteOne = async (backup: ManagedBackup): Promise<void> => {
    if (!window.confirm(`Excluir o backup "${backup.fileName}"? Essa ação não pode ser desfeita.`)) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await backupService.deleteManaged(backup.fileName);
      setStatus(`Backup "${backup.fileName}" excluído.`);
      await refreshAfterDelete();
    } catch (reason) {
      setError(`Falha ao excluir "${backup.fileName}": ${errorMessage(reason)}`);
    } finally {
      setBusy(false);
    }
  };

  const deleteAll = async (): Promise<void> => {
    if (!window.confirm(`Excluir todos os ${backups.length} backups gerenciados? Essa ação não pode ser desfeita.`)) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const result = await backupService.deleteAllManaged();
      setStatus(`${result.deletedCount} backup(s) excluído(s).`);
      if (result.failures.length > 0) {
        setError(`Não foi possível excluir ${result.failures.length} arquivo(s): ${result.failures.map((failure) => `${failure.fileName}: ${failure.error}`).join("; ")}`);
      }
      await refreshAfterDelete();
    } catch (reason) {
      setError(`Falha ao excluir backups: ${errorMessage(reason)}`);
      await refreshAfterDelete();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="note-link-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="task-modal managed-backups-dialog" role="dialog" aria-modal="true" aria-labelledby="managed-backups-title">
        <div className="task-modal-header">
          <div>
            <span className="eyebrow">ARMAZENAMENTO GERENCIADO</span>
            <h3 id="managed-backups-title">Backups de segurança</h3>
          </div>
          <button type="button" className="icon-button" aria-label="Fechar backups gerenciados" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error && <p className="settings-feedback settings-feedback-error" role="alert">{error}</p>}
        {status && <p className="settings-feedback settings-feedback-success" role="status">{status}</p>}
        {loading ? (
          <div className="settings-loading" role="status"><LoaderCircle size={16} className="spin" /> Consultando backups…</div>
        ) : backups.length === 0 && !error ? (
          <p className="managed-backups-empty">Não há backups de segurança gerenciados.</p>
        ) : backups.length > 0 ? (
          <ul className="managed-backups-list">
            {backups.map((backup) => (
              <li key={backup.fileName}>
                <div>
                  <strong title={backup.fileName}>{backup.fileName}</strong>
                  <small>{formatSize(backup.sizeBytes)}{backup.createdAt ? ` · ${new Date(backup.createdAt).toLocaleString()}` : " · Data indisponível"}</small>
                </div>
                <button type="button" className="settings-icon-action" aria-label={`Excluir backup ${backup.fileName}`} disabled={busy} onClick={() => void deleteOne(backup)}>
                  {busy ? <LoaderCircle size={14} className="spin" /> : <Trash2 size={14} />}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="managed-backups-actions">
          <button type="button" className="settings-secondary-button" disabled={busy} onClick={onClose}>Fechar</button>
          <button type="button" className="settings-danger-button" disabled={loading || busy || backups.length === 0} onClick={() => void deleteAll()}>
            {busy ? <LoaderCircle size={14} className="spin" /> : <Trash2 size={14} />}
            Excluir todos
          </button>
        </div>
      </section>
    </div>
  );
}
