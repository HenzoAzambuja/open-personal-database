export function confirmNoteDeletion(title: string): boolean {
  return window.confirm(`Excluir a nota "${title}"? Essa ação não pode ser desfeita.`);
}
