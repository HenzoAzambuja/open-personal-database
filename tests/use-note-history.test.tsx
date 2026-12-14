import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Dispatch, SetStateAction } from "react";
import { useNoteHistory } from "../src/hooks/useNoteHistory";
import type { Collection } from "../src/components/layout/Sidebar";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type HookOptions = Parameters<typeof useNoteHistory>[0];

function createRun() {
  return vi.fn(async (action: () => Promise<unknown>) => {
    await action();
  });
}

function createSetCollection() {
  return vi.fn<(value: SetStateAction<Collection>) => void>();
}

function HistoryHarness(props: HookOptions) {
  const history = useNoteHistory(props);
  const renderHistory = (value: { ids: string[]; index: number }) =>
    `${value.ids.join(",")}:${value.index}`;
  return (
    <>
      <output aria-label="Histórico">{renderHistory(history.noteHistory)}</output>
      <output aria-label="Referência">{renderHistory(history.noteHistoryRef.current)}</output>
      <button
        onClick={() => {
          void history.navigateToNoteById("a").catch(() => undefined);
        }}
      >
        Ir para A
      </button>
      <button
        onClick={() => {
          void history.navigateToNoteById("b").catch(() => undefined);
        }}
      >
        Ir para B
      </button>
      <button onClick={() => history.moveInNoteHistory(-1)}>Voltar</button>
      <button onClick={() => history.moveInNoteHistory(1)}>Avançar</button>
    </>
  );
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("useNoteHistory", () => {
  it("serializes navigations through the queue and keeps the ref in sync", async () => {
    const gate = deferred();
    const selections: string[] = [];
    const selectNote = vi.fn(async (id: string) => {
      selections.push(id);
      if (id === "a") await gate.promise;
    });
    const setCollection = createSetCollection();
    render(
      <HistoryHarness selectNote={selectNote} run={createRun()} setCollection={setCollection} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ir para A" }));
    fireEvent.click(screen.getByRole("button", { name: "Ir para B" }));

    await waitFor(() => expect(selectNote).toHaveBeenCalledTimes(1));
    expect(selections).toEqual(["a"]);

    gate.resolve();

    await waitFor(() =>
      expect(screen.getByLabelText("Histórico").textContent).toBe("a,b:1"),
    );
    expect(selections).toEqual(["a", "b"]);
    expect(screen.getByLabelText("Referência").textContent).toBe("a,b:1");
    expect(setCollection).toHaveBeenCalledTimes(2);
    expect(setCollection).toHaveBeenLastCalledWith({ type: "all" });
  });

  it("continues the queue after a failed navigation", async () => {
    const selections: string[] = [];
    const selectNote = vi.fn(async (id: string) => {
      selections.push(id);
      if (id === "a") throw new Error("falha ao abrir");
    });
    const setCollection = createSetCollection();
    render(
      <HistoryHarness selectNote={selectNote} run={createRun()} setCollection={setCollection} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ir para A" }));
    fireEvent.click(screen.getByRole("button", { name: "Ir para B" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Histórico").textContent).toBe("b:0"),
    );
    expect(selections).toEqual(["a", "b"]);
    expect(setCollection).toHaveBeenCalledTimes(1);
    expect(setCollection).toHaveBeenCalledWith({ type: "all" });
  });

  it("moves back and forward without recording new visits and stops at the bounds", async () => {
    const selections: string[] = [];
    const selectNote = vi.fn(async (id: string) => {
      selections.push(id);
    });
    render(
      <HistoryHarness
        selectNote={selectNote}
        run={createRun()}
        setCollection={createSetCollection()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ir para A" }));
    await waitFor(() => expect(screen.getByLabelText("Histórico").textContent).toBe("a:0"));
    fireEvent.click(screen.getByRole("button", { name: "Ir para B" }));
    await waitFor(() => expect(screen.getByLabelText("Histórico").textContent).toBe("a,b:1"));

    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(screen.getByLabelText("Histórico").textContent).toBe("a,b:0"));

    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    fireEvent.click(screen.getByRole("button", { name: "Avançar" }));
    await waitFor(() => expect(screen.getByLabelText("Histórico").textContent).toBe("a,b:1"));

    expect(selections).toEqual(["a", "b", "a", "b"]);
  });
});
