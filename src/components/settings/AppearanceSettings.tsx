import type { ThemePreference } from "../../types/preferences";

interface AppearanceSettingsProps {
  theme: ThemePreference;
  onChange: (theme: ThemePreference) => void;
}

export function AppearanceSettings({ theme, onChange }: AppearanceSettingsProps) {
  return (
    <section className="settings-section" aria-labelledby="appearance-heading">
      <div className="settings-section-heading">
        <h3 id="appearance-heading">Aparência</h3>
        <p>Escolha como o OPD-v2 apresenta suas áreas de trabalho.</p>
      </div>
      <label className="settings-field">
        <span>Tema da aplicação</span>
        <select aria-label="Tema da aplicação" value={theme} onChange={(event) => onChange(event.target.value as ThemePreference)}>
          <option value="system">Sistema</option>
          <option value="light">Claro</option>
          <option value="dark">Escuro</option>
        </select>
        <small>O modo Sistema acompanha a preferência atual do sistema operacional.</small>
      </label>
    </section>
  );
}
