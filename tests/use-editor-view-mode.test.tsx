import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEditorViewMode } from "../src/hooks/useEditorViewMode";
import type { EditorFocusBehavior, EditorViewMode } from "../src/types/preferences";

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
  vi.clearAllMocks();
});

interface HarnessProps {
  defaultViewMode: EditorViewMode;
  focusBehavior: EditorFocusBehavior;
  noteId: string | undefined;
}

function ViewModeHarness(props: HarnessProps) {
  const viewMode = useEditorViewMode(props);
  return (
    <>
      <output aria-label="Modo">{viewMode.mode}</output>
      <output aria-label="Tela cheia">{viewMode.isPreviewFullscreen ? "sim" : "não"}</output>
      <button onClick={() => viewMode.setMode("edit")}>Editar</button>
      <button onClick={() => viewMode.setMode("split")}>Dividir</button>
      <button onClick={() => viewMode.setMode("preview")}>Visualizar</button>
      <button
        ref={viewMode.fullscreenButtonRef}
        onClick={() => viewMode.setIsPreviewFullscreen(true)}
      >
        Abrir tela cheia
      </button>
      {viewMode.isPreviewFullscreen && (
        <button
          ref={viewMode.closeFullscreenButtonRef}
          onClick={() => viewMode.setIsPreviewFullscreen(false)}
        >
          Fechar tela cheia
        </button>
      )}
    </>
  );
}

describe("useEditorViewMode", () => {
  it("applies the default mode and resets it on note and preference changes", async () => {
    const { rerender } = render(
      <ViewModeHarness defaultViewMode="split" focusBehavior="none" noteId="a" />,
    );
    await waitFor(() => expect(screen.getByLabelText("Modo").textContent).toBe("split"));

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    await waitFor(() => expect(screen.getByLabelText("Modo").textContent).toBe("edit"));

    rerender(<ViewModeHarness defaultViewMode="split" focusBehavior="none" noteId="b" />);
    await waitFor(() => expect(screen.getByLabelText("Modo").textContent).toBe("split"));

    fireEvent.click(screen.getByRole("button", { name: "Visualizar" }));
    await waitFor(() => expect(screen.getByLabelText("Modo").textContent).toBe("preview"));

    rerender(<ViewModeHarness defaultViewMode="split" focusBehavior="title" noteId="b" />);
    await waitFor(() => expect(screen.getByLabelText("Modo").textContent).toBe("split"));
  });

  it("locks body scroll in fullscreen, closes on Escape and restores focus", async () => {
    render(<ViewModeHarness defaultViewMode="preview" focusBehavior="none" noteId="a" />);

    fireEvent.click(screen.getByRole("button", { name: "Abrir tela cheia" }));

    await waitFor(() => expect(screen.getByLabelText("Tela cheia").textContent).toBe("sim"));
    expect(document.body.style.overflow).toBe("hidden");
    const closeButton = screen.getByRole("button", { name: "Fechar tela cheia" });
    await waitFor(() => expect(document.activeElement).toBe(closeButton));

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.getByLabelText("Tela cheia").textContent).toBe("não"));
    expect(document.body.style.overflow).toBe("");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Abrir tela cheia" })),
    );
  });

  it("restores body overflow and removes the Escape listener on unmount", async () => {
    const { unmount } = render(
      <ViewModeHarness defaultViewMode="preview" focusBehavior="none" noteId="a" />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Abrir tela cheia" }));
    await waitFor(() => expect(document.body.style.overflow).toBe("hidden"));

    unmount();
    expect(document.body.style.overflow).toBe("");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.body.style.overflow).toBe("");
  });
});
