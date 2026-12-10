interface TableOfContentsProps {
  headings: string[];
  onNavigate: (index: number) => void;
}

export function TableOfContents({ headings, onNavigate }: TableOfContentsProps) {
  if (!headings.length) return null;
  return (
    <nav className="table-of-contents" aria-label="Sumário">
      <span className="toc-label">Nesta nota</span>
      {headings.map((heading, index) => (
        <button key={`${heading}-${index}`} onClick={() => onNavigate(index)}>{heading}</button>
      ))}
    </nav>
  );
}
