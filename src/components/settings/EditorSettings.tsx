import type { EditorPreferences, EditorViewMode, EditorThemePreference, EditorFocusBehavior } from "../../types/preferences";

interface EditorSettingsProps {
  preferences: EditorPreferences;
  onChange: (preferences: EditorPreferences) => void;
}

export function EditorSettings({ preferences, onChange }: EditorSettingsProps) {
  const update = <K extends keyof EditorPreferences>(key: K, value: EditorPreferences[K]) => {
    onChange({ ...preferences, [key]: value });
  };

  return (
    <section className="settings-section" aria-labelledby="editor-settings-heading">
      <div className="settings-section-heading">
        <h3 id="editor-settings-heading">Editor Markdown</h3>
        <p>As mudanças visuais são aplicadas imediatamente e não alteram o conteúdo da nota.</p>
      </div>
      <div className="settings-form-grid">
        <label className="settings-field">
          <span>Tamanho da fonte ({preferences.fontSize} px)</span>
          <input aria-label="Tamanho da fonte" type="range" min="10" max="24" step="1" value={preferences.fontSize} onChange={(event) => update("fontSize", Number(event.target.value))} />
        </label>
        <label className="settings-field">
          <span>Espaçamento entre linhas ({preferences.lineHeight.toFixed(1)})</span>
          <input aria-label="Espaçamento entre linhas" type="range" min="1.2" max="2.4" step="0.1" value={preferences.lineHeight} onChange={(event) => update("lineHeight", Number(event.target.value))} />
        </label>
        <label className="settings-field">
          <span>Largura de leitura ({preferences.readingWidth} px)</span>
          <input aria-label="Largura de leitura" type="range" min="480" max="1200" step="20" value={preferences.readingWidth} onChange={(event) => update("readingWidth", Number(event.target.value))} />
        </label>
        <label className="settings-field">
          <span>Tema do editor</span>
          <select aria-label="Tema do editor" value={preferences.theme} onChange={(event) => update("theme", event.target.value as EditorThemePreference)}>
            <option value="auto">Automático (tema da aplicação)</option>
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
          </select>
        </label>
        <label className="settings-field">
          <span>Modo inicial ao abrir uma nota</span>
          <select aria-label="Modo inicial ao abrir uma nota" value={preferences.defaultViewMode} onChange={(event) => update("defaultViewMode", event.target.value as EditorViewMode)}>
            <option value="edit">Editar</option>
            <option value="preview">Preview</option>
            <option value="split">Dividido</option>
          </select>
        </label>
        <label className="settings-field">
          <span>Foco ao abrir uma nota</span>
          <select aria-label="Foco ao abrir uma nota" value={preferences.focusBehavior} onChange={(event) => update("focusBehavior", event.target.value as EditorFocusBehavior)}>
            <option value="none">Manter foco atual</option>
            <option value="title">Título</option>
            <option value="content">Conteúdo</option>
          </select>
        </label>
      </div>
      <div className="settings-checkbox-list">
        <label><input type="checkbox" checked={preferences.wordWrap} onChange={(event) => update("wordWrap", event.target.checked)} /> Quebra automática de linha</label>
        <label><input type="checkbox" checked={preferences.showTableOfContents} onChange={(event) => update("showTableOfContents", event.target.checked)} /> Exibir sumário no modo Preview/Split</label>
        <label><input type="checkbox" checked={preferences.showStatistics} onChange={(event) => update("showStatistics", event.target.checked)} /> Exibir estatísticas de palavras e caracteres</label>
      </div>
      <p className="settings-note">O salvamento automático permanece ativo (650 ms); Ctrl/Command+S continua disponível.</p>
    </section>
  );
}
