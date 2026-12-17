import { useEffect, useRef, useState } from "react";
import type { EditorFocusBehavior, EditorViewMode } from "../types/preferences";

interface UseEditorViewModeOptions {
  defaultViewMode: EditorViewMode;
  focusBehavior: EditorFocusBehavior;
  noteId: string | undefined;
}

export function useEditorViewMode({
  defaultViewMode,
  focusBehavior,
  noteId,
}: UseEditorViewModeOptions) {
  const [mode, setMode] = useState<EditorViewMode>("edit");
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);
  const closeFullscreenButtonRef = useRef<HTMLButtonElement>(null);

  // focusBehavior is a dependency to preserve the previous mode reset timing.
  useEffect(() => {
    setMode(defaultViewMode);
  }, [noteId, defaultViewMode, focusBehavior]);

  useEffect(() => {
    if (!isPreviewFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setIsPreviewFullscreen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    closeFullscreenButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      requestAnimationFrame(() => fullscreenButtonRef.current?.focus());
    };
  }, [isPreviewFullscreen]);

  return {
    mode,
    setMode,
    isPreviewFullscreen,
    setIsPreviewFullscreen,
    fullscreenButtonRef,
    closeFullscreenButtonRef,
  };
}
