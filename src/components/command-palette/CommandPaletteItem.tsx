import type { CommandItem } from "./commandRegistry";

interface CommandPaletteItemProps {
  item: CommandItem;
  index: number;
  active: boolean;
  onSelect: (item: CommandItem) => void;
  onHover: (index: number) => void;
}

/**
 * FTS5 snippets and titles may contain literal `<mark>` tokens. They are
 * parsed here and rendered as React text nodes, so no HTML is injected.
 */
function HighlightedText({ text }: { text: string }) {
  const parts = text.split(/(<mark>|<\/mark>)/g);
  let marked = false;

  return (
    <>
      {parts.map((part, index) => {
        if (part === "<mark>") {
          marked = true;
          return null;
        }
        if (part === "</mark>") {
          marked = false;
          return null;
        }
        return marked ? <mark key={index}>{part}</mark> : <span key={index}>{part}</span>;
      })}
    </>
  );
}

export function CommandPaletteItem(props: CommandPaletteItemProps) {
  const Icon = props.item.icon;
  return (
    <div
      id={`command-palette-option-${props.index}`}
      role="option"
      aria-selected={props.active}
      tabIndex={-1}
      data-index={props.index}
      className={`command-palette-item${props.active ? " command-palette-item-active" : ""}`}
      onMouseEnter={() => props.onHover(props.index)}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => props.onSelect(props.item)}
    >
      <span
        className={`command-palette-item-icon command-palette-icon-${props.item.category}`}
        aria-hidden="true"
      >
        <Icon size={15} />
      </span>
      <span className="command-palette-item-copy">
        <span className="command-palette-item-title">
          <HighlightedText text={props.item.title} />
        </span>
        {props.item.description && (
          <span className="command-palette-item-description">
            <HighlightedText text={props.item.description} />
          </span>
        )}
      </span>
      {props.item.shortcut && (
        <kbd className="command-palette-item-shortcut">{props.item.shortcut}</kbd>
      )}
    </div>
  );
}
