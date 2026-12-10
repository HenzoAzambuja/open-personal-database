interface EditorStatsProps {
  content: string;
}

export function EditorStats({ content }: EditorStatsProps) {
  const text = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_~`]/g, " ")
    .trim();
  const words = text ? text.split(/\s+/).length : 0;
  return <div className="editor-stats"><span>{words} palavras</span><span>{content.length} caracteres</span></div>;
}
