import { useCallback, useEffect, useState } from "react";
import { openPath } from "@tauri-apps/plugin-opener";
import { Database, FolderOpen, HardDrive, LoaderCircle, Paperclip, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { BackupSettings } from "./BackupSettings";
import { ManagedBackupsDialog } from "./ManagedBackupsDialog";
import { storageService } from "../../services/storageService";
import type { StorageInfo } from "../../types/preferences";

interface StorageSettingsProps {
  onPrepareOperation: () => Promise<void>;
  onRestored: () => Promise<void>;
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

export function StorageSettings({ onPrepareOperation, onRestored }: StorageSettingsProps) {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [manageBackupsOpen, setManageBackupsOpen] = useState(false);

  const refresh = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError(null);
    try {
      setInfo(await storageService.getInfo());
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const openDirectory = async (path: string) => {
    setOpenError(null);
    try {
      await openPath(path);
    } catch (reason) {
      setOpenError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <section className="settings-section" aria-labelledby="storage-heading">
      <div className="settings-section-heading settings-section-heading-actions">
        <div><h3 id="storage-heading">Armazenamento</h3><p>Informações calculadas pelo backend local.</p></div>
        <button className="settings-icon-action" type="button" onClick={() => void refresh()} disabled={loading} aria-label="Atualizar informações de armazenamento">
          {loading ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
        </button>
      </div>

      {loading && <div className="settings-loading" role="status"><LoaderCircle size={16} className="spin" /> Consultando armazenamento local…</div>}
      {error && <p className="settings-feedback settings-feedback-error" role="alert">Falha ao consultar armazenamento: {error}</p>}
      {openError && <p className="settings-feedback settings-feedback-error" role="alert">Falha ao abrir diretório: {openError}</p>}

      {info && !loading && (
        <>
          <div className="storage-summary-grid">
            <article className="storage-summary-card"><Database size={17} /><span>Banco de dados</span><strong>{formatSize(info.databaseSizeBytes)}</strong></article>
            <article className="storage-summary-card"><Paperclip size={17} /><span>Anexos</span><strong>{formatSize(info.attachmentSizeBytes)}</strong><small>{info.attachmentCount} arquivo(s) · {info.attachmentRecordCount} registro(s)</small></article>
            <article className="storage-summary-card storage-backup-summary"><HardDrive size={17} /><span>Backups de segurança</span><strong>{formatSize(info.backups.sizeBytes)}</strong><small>{info.backups.count} arquivo(s) gerenciado(s)</small><button type="button" className="settings-icon-action storage-backup-manage" aria-label="Gerenciar backups de segurança" title="Gerenciar backups" onClick={() => setManageBackupsOpen(true)}><Trash2 size={14} /></button></article>
            <article className="storage-summary-card storage-summary-total"><HardDrive size={17} /><span>Total gerenciado</span><strong>{formatSize(info.totalSizeBytes)}</strong></article>
          </div>
          <div className="storage-path-list">
            <div className="storage-path-row"><div><strong>Dados do aplicativo</strong><code>{info.dataDirectory}</code></div><button type="button" className="settings-secondary-button" onClick={() => void openDirectory(info.dataDirectory)}><FolderOpen size={14} /> Abrir pasta</button></div>
            <div className="storage-path-row"><div><strong>Banco SQLite</strong><code>{info.databasePath}</code></div></div>
            <div className="storage-path-row"><div><strong>Anexos</strong><code>{info.attachmentDirectory}</code></div><button type="button" className="settings-secondary-button" onClick={() => void openDirectory(info.attachmentDirectory)}><FolderOpen size={14} /> Abrir pasta</button></div>
          </div>
          <p className="settings-note">O banco e os anexos permanecem nos diretórios gerenciados do aplicativo. Backups exportados para outras pastas não são catalogados.</p>
          {info.warnings.map((warning, index) => <p className="storage-warning" role="status" key={`${warning}-${index}`}><TriangleAlert size={14} />{warning}</p>)}
        </>
      )}

      <div className="settings-subsection"><h4>Backup e restauração</h4><BackupSettings onPrepareOperation={onPrepareOperation} onRestored={onRestored} /></div>
      {manageBackupsOpen && <ManagedBackupsDialog onClose={() => setManageBackupsOpen(false)} onRefreshStorage={refresh} />}
    </section>
  );
}
