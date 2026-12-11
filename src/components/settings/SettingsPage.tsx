import { useState } from "react";
import { Database, Keyboard, Moon, RotateCcw, SlidersHorizontal, Sparkles } from "lucide-react";
import type { UserPreferences } from "../../types/preferences";
import { AboutSettings } from "./AboutSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { EditorSettings } from "./EditorSettings";
import { ShortcutSettings } from "./ShortcutSettings";
import { StorageSettings } from "./StorageSettings";

type SettingsCategory = "appearance" | "shortcuts" | "editor" | "storage" | "about";

interface SettingsPageProps {
  preferences: UserPreferences;
  onSavePreferences: (preferences: UserPreferences) => void;
  onResetPreferences: () => void;
  onPrepareOperation: () => Promise<void>;
  onRestored: () => Promise<void>;
}

const categories: { id: SettingsCategory; label: string; icon: typeof Moon }[] = [
  { id: "appearance", label: "Aparência", icon: Moon },
  { id: "shortcuts", label: "Atalhos", icon: Keyboard },
  { id: "editor", label: "Editor", icon: SlidersHorizontal },
  { id: "storage", label: "Armazenamento", icon: Database },
  { id: "about", label: "Sobre", icon: Sparkles },
];

export function SettingsPage(props: SettingsPageProps) {
  const [category, setCategory] = useState<SettingsCategory>("appearance");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const save = (next: UserPreferences, message = "Preferência salva.") => {
    setSaveError(null);
    try {
      props.onSavePreferences(next);
      setSaveMessage(message);
    } catch (reason) {
      setSaveMessage(null);
      setSaveError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const restoreDefaults = () => {
    setSaveError(null);
    try {
      props.onResetPreferences();
      setSaveMessage("Configurações padrão restauradas.");
    } catch (reason) {
      setSaveMessage(null);
      setSaveError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const heading = categories.find((item) => item.id === category)?.label ?? "Aparência";

  return (
    <section className="settings-page" aria-labelledby="settings-page-title">
      <div className="settings-page-heading">
        <div><span className="eyebrow">CONFIGURAÇÕES</span><h2 id="settings-page-title">{heading}</h2></div>
        <div className="settings-persistence">
          {saveError ? <span className="settings-feedback-error" role="alert">Falha ao salvar: {saveError}</span> : saveMessage && <span role="status">{saveMessage}</span>}
          <button type="button" className="settings-secondary-button" onClick={restoreDefaults}><RotateCcw size={14} /> Restaurar padrões</button>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="settings-navigation" aria-label="Categorias de configurações">
          {categories.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={category === id ? "settings-nav-active" : ""} aria-current={category === id ? "page" : undefined} onClick={() => setCategory(id)}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-content">
          {category === "appearance" && <AppearanceSettings theme={props.preferences.theme} onChange={(theme) => save({ ...props.preferences, theme })} />}
          {category === "shortcuts" && <ShortcutSettings shortcuts={props.preferences.shortcuts} onChange={(shortcuts) => save({ ...props.preferences, shortcuts })} />}
          {category === "editor" && <EditorSettings preferences={props.preferences.editor} onChange={(editor) => save({ ...props.preferences, editor })} />}
          {category === "storage" && <StorageSettings onPrepareOperation={props.onPrepareOperation} onRestored={props.onRestored} />}
          {category === "about" && <AboutSettings />}
        </div>
      </div>
    </section>
  );
}
