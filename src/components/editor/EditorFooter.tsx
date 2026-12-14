import { EditorStats } from "./EditorStats";

interface EditorFooterProps {
  content: string;
  showStatistics: boolean;
  isSaving: boolean;
  isDirty: boolean;
}

export function EditorFooter({ content, showStatistics, isSaving, isDirty }: EditorFooterProps) {
  return (
    <footer className="editor-footer">
      {showStatistics && <EditorStats content={content} />}
      <span>{isSaving ? "Salvando..." : isDirty ? "Salvamento automático pendente" : "Atualizado"}</span>
    </footer>
  );
}
