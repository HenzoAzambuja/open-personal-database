import { Database, ShieldCheck, WifiOff } from "lucide-react";

export function AboutSettings() {
  return (
    <section className="settings-section" aria-labelledby="about-heading">
      <div className="settings-section-heading"><h3 id="about-heading">Sobre</h3><p>Open Personal Database v2</p></div>
      <div className="about-feature-list">
        <div><Database size={17} /><span><strong>Dados locais</strong><small>Notas e relações persistidas em SQLite no dispositivo.</small></span></div>
        <div><ShieldCheck size={17} /><span><strong>Armazenamento gerenciado</strong><small>Anexos e backups de segurança ficam em diretórios controlados pelo aplicativo.</small></span></div>
        <div><WifiOff size={17} /><span><strong>Funcionamento offline</strong><small>O aplicativo não depende de serviços externos para suas funções principais.</small></span></div>
      </div>
    </section>
  );
}
