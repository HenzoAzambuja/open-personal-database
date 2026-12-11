import { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { Download, FileArchive, LoaderCircle, ShieldCheck, Upload } from "lucide-react";
import { backupService } from "../../services/backupService";
import type { BackupInfo, BackupOperationResult } from "../../types/models";

interface BackupSettingsProps {
  onPrepareOperation: () => Promise<void>;
  onRestored: () => Promise<void>;
}

const backupFilter = [{ name: "Open Personal Database", extensions: ["opd"] }];

function readableDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function readableSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

function filename(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function formatOperation(result: BackupOperationResult, action: "export" | "restore"): string {
  const date = readableDate(result.completed_at);
  if (action === "export") {
    return `Backup exportado em ${date}: ${result.backup_path}`;
  }
  return `Restauração concluída em ${date}. Backup de segurança: ${result.safety_backup_path ?? "não informado"}`;
}

export function BackupSettings({ onPrepareOperation, onRestored }: BackupSettingsProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [preview, setPreview] = useState<BackupInfo | null>(null);

  const exportBackup = async () => {
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const outputPath = await save({
        defaultPath: "open-personal-database-backup.opd",
        filters: backupFilter,
      });
      if (!outputPath) return;
      await onPrepareOperation();
      const result = await backupService.create(outputPath);
      setStatus(formatOperation(result, "export"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const inspectBackup = async () => {
    setError(null);
    setStatus(null);
    setPreview(null);
    setSelectedPath(null);
    setBusy(true);
    try {
      const inputPath = await open({
        multiple: false,
        directory: false,
        filters: backupFilter,
      });
      if (typeof inputPath !== "string") return;
      const result = await backupService.inspect(inputPath);
      setPreview(result);
      setSelectedPath(inputPath);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const restoreBackup = async () => {
    if (!selectedPath) return;
    const confirmed = window.confirm(
      "A restauração substituirá as notas, pastas, projetos, tarefas, tags e anexos atuais. Um backup de segurança será criado antes da troca. Deseja continuar?",
    );
    if (!confirmed) return;
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      await onPrepareOperation();
      const result = await backupService.restore(selectedPath);
      setStatus(formatOperation(result, "restore"));
      setPreview(null);
      setSelectedPath(null);
      await onRestored();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-backup" aria-labelledby="backup-settings-title">
      <div className="settings-section-heading">
        <span className="eyebrow">CONFIGURAÇÕES</span>
        <h2 id="backup-settings-title">Backup</h2>
        <p>Exporte seus dados locais ou valide um arquivo antes de restaurá-lo.</p>
      </div>

      <div className="settings-card">
        <div className="settings-card-icon"><Download size={18} /></div>
        <div className="settings-card-copy">
          <h3>Exportar backup</h3>
          <p>Inclui o banco SQLite e todos os arquivos de anexos gerenciados pelo aplicativo.</p>
        </div>
        <button className="settings-primary-button" disabled={busy} onClick={() => void exportBackup()}>
          {busy ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
          Exportar backup
        </button>
      </div>

      <div className="settings-card">
        <div className="settings-card-icon"><Upload size={18} /></div>
        <div className="settings-card-copy">
          <h3>Importar e restaurar</h3>
          <p>O arquivo é validado antes da restauração. Os dados atuais são preservados em um backup de segurança.</p>
        </div>
        <button className="settings-secondary-button" disabled={busy} onClick={() => void inspectBackup()}>
          {busy ? <LoaderCircle size={15} className="spin" /> : <FileArchive size={15} />}
          Importar backup
        </button>
      </div>

      {preview && selectedPath && (
        <div className="backup-preview" aria-live="polite">
          <div className="backup-preview-heading">
            <div><FileArchive size={16} /><strong>{filename(selectedPath)}</strong></div>
            <span>Arquivo validado</span>
          </div>
          <dl>
            <div><dt>Criado em</dt><dd>{readableDate(preview.created_at)}</dd></div>
            <div><dt>Versão do formato</dt><dd>{preview.format_version}</dd></div>
            <div><dt>Versão do aplicativo</dt><dd>{preview.application_version}</dd></div>
            <div><dt>Versão do banco</dt><dd>{preview.database_schema_version}</dd></div>
            <div><dt>Anexos</dt><dd>{preview.attachment_count}</dd></div>
            <div><dt>Tamanho</dt><dd>{readableSize(preview.archive_size_bytes)}</dd></div>
          </dl>
          <button className="settings-primary-button" disabled={busy} onClick={() => void restoreBackup()}>
            {busy ? <LoaderCircle size={15} className="spin" /> : <ShieldCheck size={15} />}
            Restaurar este backup
          </button>
        </div>
      )}

      {error && <p className="backup-feedback backup-feedback-error" role="alert">{error}</p>}
      {status && <p className="backup-feedback backup-feedback-success" role="status">{status}</p>}
    </section>
  );
}
