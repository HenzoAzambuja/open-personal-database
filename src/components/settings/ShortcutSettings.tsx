import { useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { areShortcutsConflicting, formatShortcut, isValidShortcut, normalizeShortcutKey } from "../../lib/shortcuts";
import { DEFAULT_PREFERENCES } from "../../lib/preferences";
import type { ShortcutActionId, ShortcutPreferences } from "../../types/preferences";

interface ShortcutSettingsProps {
  shortcuts: ShortcutPreferences;
  onChange: (shortcuts: ShortcutPreferences) => void;
}

function platformIsMac(): boolean {
  return /Mac|iPhone|iPad/i.test(`${navigator.platform} ${navigator.userAgent}`);
}

export function ShortcutSettings({ shortcuts, onChange }: ShortcutSettingsProps) {
  const [capturing, setCapturing] = useState<ShortcutActionId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isMac = platformIsMac();

  const resetShortcut = (id: ShortcutActionId) => {
    const combination = DEFAULT_PREFERENCES.shortcuts[id];
    const otherId: ShortcutActionId = id === "focusSearch" ? "saveNote" : "focusSearch";
    if (areShortcutsConflicting(combination, shortcuts[otherId])) {
      setError("O atalho original conflita com a outra ação. Restaure todos os atalhos padrão para aplicar ambos.");
      return;
    }
    const next = { ...shortcuts, [id]: combination };
    onChange(next);
    setError(null);
  };

  const capture = (id: ShortcutActionId, event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setCapturing(null);
      setError(null);
      return;
    }
    if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) return;

    event.preventDefault();
    event.stopPropagation();
    const key = normalizeShortcutKey(event.key);
    if (!key) {
      setError("Essa tecla não é suportada. Use uma letra, número ou tecla especial indicada.");
      return;
    }

    const modifiers: string[] = [];
    const usesPrimary = isMac ? event.metaKey : event.ctrlKey;
    if (usesPrimary) modifiers.push("mod");
    else if (event.ctrlKey) modifiers.push("ctrl");
    if (event.altKey) modifiers.push("alt");
    if (event.shiftKey) modifiers.push("shift");
    if (event.metaKey && !usesPrimary) modifiers.push("meta");
    const combination = [...modifiers, key].join("+");

    if (!isValidShortcut(combination)) {
      setError("A combinação precisa conter um modificador e não pode ser reservada pelo sistema ou navegador.");
      return;
    }
    const conflictingId = (Object.keys(shortcuts) as ShortcutActionId[]).find((otherId) =>
      otherId !== id && areShortcutsConflicting(combination, shortcuts[otherId]),
    );
    if (conflictingId) {
      setError(`Conflito com “${conflictingId === "focusSearch" ? "Focar busca global" : "Salvar nota atual"}”.`);
      return;
    }

    onChange({ ...shortcuts, [id]: combination });
    setCapturing(null);
    setError(null);
  };

  return (
    <section className="settings-section" aria-labelledby="shortcuts-heading">
      <div className="settings-section-heading">
        <h3 id="shortcuts-heading">Atalhos</h3>
        <p>As combinações padrão mantêm Ctrl/Command+K para busca e Ctrl/Command+S para salvar.</p>
      </div>
      <div className="shortcut-list">
        <div className="shortcut-row">
          <div className="shortcut-copy"><strong>Focar busca global</strong><span>Move o foco para a busca de notas, projetos e tarefas.</span></div>
          <button
            type="button"
            className={`shortcut-capture ${capturing === "focusSearch" ? "is-capturing" : ""}`}
            data-shortcut-capture
            aria-label="Personalizar atalho para Focar busca global"
            onClick={() => { setCapturing("focusSearch"); setError(null); }}
            onKeyDown={(event) => capturing === "focusSearch" && capture("focusSearch", event)}
          >
            {capturing === "focusSearch" ? "Pressione as teclas… (Esc cancela)" : formatShortcut(shortcuts.focusSearch, isMac)}
          </button>
          <button type="button" className="shortcut-reset" onClick={() => resetShortcut("focusSearch")} disabled={shortcuts.focusSearch === DEFAULT_PREFERENCES.shortcuts.focusSearch}>Restaurar</button>
        </div>
        <div className="shortcut-row">
          <div className="shortcut-copy"><strong>Salvar nota atual</strong><span>Salva a nota aberta, inclusive durante a edição do conteúdo.</span></div>
          <button
            type="button"
            className={`shortcut-capture ${capturing === "saveNote" ? "is-capturing" : ""}`}
            data-shortcut-capture
            aria-label="Personalizar atalho para Salvar nota atual"
            onClick={() => { setCapturing("saveNote"); setError(null); }}
            onKeyDown={(event) => capturing === "saveNote" && capture("saveNote", event)}
          >
            {capturing === "saveNote" ? "Pressione as teclas… (Esc cancela)" : formatShortcut(shortcuts.saveNote, isMac)}
          </button>
          <button type="button" className="shortcut-reset" onClick={() => resetShortcut("saveNote")} disabled={shortcuts.saveNote === DEFAULT_PREFERENCES.shortcuts.saveNote}>Restaurar</button>
        </div>
      </div>
      {error && <p className="settings-feedback settings-feedback-error" role="alert">{error}</p>}
      <button
        type="button"
        className="settings-secondary-button"
        onClick={() => { onChange({ ...DEFAULT_PREFERENCES.shortcuts }); setError(null); setCapturing(null); }}
        disabled={shortcuts.focusSearch === DEFAULT_PREFERENCES.shortcuts.focusSearch && shortcuts.saveNote === DEFAULT_PREFERENCES.shortcuts.saveNote}
      >
        Restaurar todos os atalhos
      </button>
    </section>
  );
}
