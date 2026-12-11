import { useEffect, useRef } from "react";
import { isEditableTarget, isShortcutCaptureTarget, matchesShortcut, SHORTCUT_DEFINITIONS } from "../lib/shortcuts";
import type { ShortcutActionId, ShortcutPreferences } from "../types/preferences";

export type ShortcutHandlers = Record<ShortcutActionId, () => void>;

export function useKeyboardShortcuts(shortcuts: ShortcutPreferences, handlers: ShortcutHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const isMac = /Mac|iPhone|iPad/i.test(`${navigator.platform} ${navigator.userAgent}`);
    const onKeyDown = (event: KeyboardEvent) => {
      if (isShortcutCaptureTarget(event.target)) return;
      const action = (Object.keys(shortcuts) as ShortcutActionId[]).find((id) =>
        matchesShortcut(event, shortcuts[id], isMac),
      );
      if (!action) return;
      const definition = SHORTCUT_DEFINITIONS.find((item) => item.id === action);
      if (isEditableTarget(event.target) && !definition?.allowInEditable) return;
      event.preventDefault();
      event.stopPropagation();
      handlersRef.current[action]();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcuts]);
}
