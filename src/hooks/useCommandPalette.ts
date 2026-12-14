import { useCallback, useState } from "react";

export interface CommandPaletteController {
  isOpen: boolean;
  query: string;
  usage: Record<string, number>;
  setQuery: (value: string) => void;
  open: () => void;
  close: () => void;
  toggle: () => void;
  recordUsage: (id: string) => void;
}

/**
 * Owns the command palette lifecycle. Query state lives here so closing the
 * palette always clears the previous search, and usage counters stay in memory
 * for the current session only (no extra persistence layer).
 */
export function useCommandPalette(): CommandPaletteController {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [usage, setUsage] = useState<Record<string, number>>({});

  const open = useCallback(() => {
    setQuery("");
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    setQuery("");
  }, []);

  const toggle = useCallback(() => {
    if (isOpen) {
      close();
    } else {
      open();
    }
  }, [close, isOpen, open]);

  const recordUsage = useCallback((id: string) => {
    setUsage((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
  }, []);

  return { isOpen, query, usage, setQuery, open, close, toggle, recordUsage };
}
