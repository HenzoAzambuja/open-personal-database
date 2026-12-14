import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "../src/components/settings/SettingsPage";
import { ShortcutSettings } from "../src/components/settings/ShortcutSettings";
import { EditorSettings } from "../src/components/settings/EditorSettings";
import { StorageSettings } from "../src/components/settings/StorageSettings";
import { usePreferences } from "../src/hooks/usePreferences";
import { DEFAULT_PREFERENCES } from "../src/lib/preferences";
import { useKeyboardShortcuts } from "../src/hooks/useKeyboardShortcuts";
import { preferencesStore } from "../src/services/preferencesService";
import type { StorageInfo } from "../src/types/preferences";

const { getInfoMock, openPathMock, listManagedMock, deleteManagedMock, deleteAllManagedMock } = vi.hoisted(() => ({
  getInfoMock: vi.fn(),
  openPathMock: vi.fn(),
  listManagedMock: vi.fn(),
  deleteManagedMock: vi.fn(),
  deleteAllManagedMock: vi.fn(),
}));

vi.mock("../src/services/storageService", () => ({
  storageService: { getInfo: getInfoMock },
}));

vi.mock("@tauri-apps/plugin-opener", () => ({ openPath: openPathMock }));
vi.mock("../src/services/backupService", () => ({
  backupService: {
    create: vi.fn(), inspect: vi.fn(), restore: vi.fn(),
    listManaged: listManagedMock, deleteManaged: deleteManagedMock, deleteAllManaged: deleteAllManagedMock,
  },
}));

const storageInfo: StorageInfo = {
  dataDirectory: "C:\\Users\\user\\AppData\\Roaming\\OPD",
  databasePath: "C:\\Users\\user\\AppData\\Roaming\\OPD\\opd.sqlite3",
  attachmentDirectory: "C:\\Users\\user\\AppData\\Roaming\\OPD\\attachments",
  databaseSizeBytes: 2048,
  attachmentSizeBytes: 4096,
  attachmentCount: 2,
  attachmentRecordCount: 2,
  totalSizeBytes: 8192,
  backups: { directoryPath: "C:\\Users\\user\\AppData\\Roaming\\OPD\\backups", count: 1, sizeBytes: 2048 },
  warnings: [],
};

afterEach(() => cleanup());

function createMediaQueryList(initialMatches: boolean) {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const media = {
    media: "(prefers-color-scheme: dark)",
    get matches() { return matches; },
    onchange: null,
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatch: (next: boolean) => {
      matches = next;
      listeners.forEach((listener) => listener({ matches, media: media.media } as MediaQueryListEvent));
    },
  } as unknown as MediaQueryList & { dispatch: (next: boolean) => void };
  return media;
}

function PreferencesHarness() {
  const state = usePreferences();
  return (
    <>
      <output aria-label="Tema efetivo">{state.resolvedTheme}</output>
      <SettingsPage
        preferences={state.preferences}
        onSavePreferences={state.savePreferences}
        onResetPreferences={state.resetPreferences}
        onPrepareOperation={async () => undefined}
        onRestored={async () => undefined}
      />
    </>
  );
}

function KeyboardHarness({ shortcuts, onSearch, onSave }: {
  shortcuts: typeof DEFAULT_PREFERENCES.shortcuts;
  onSearch: () => void;
  onSave: () => void;
}) {
  useKeyboardShortcuts(shortcuts, { focusSearch: onSearch, saveNote: onSave });
  return <input aria-label="Editor de texto" />;
}

describe("settings interface", () => {
  let media: ReturnType<typeof createMediaQueryList>;

  beforeEach(() => {
    localStorage.clear();
    preferencesStore.reset();
    media = createMediaQueryList(false);
    Object.defineProperty(window, "matchMedia", { configurable: true, value: () => media });
    document.documentElement.dataset.theme = "light";
    getInfoMock.mockResolvedValue(storageInfo);
    listManagedMock.mockResolvedValue([{ fileName: "safety.opd", sizeBytes: 2048, createdAt: "2025-01-10T10:00:00Z" }]);
    deleteManagedMock.mockResolvedValue(undefined);
    deleteAllManagedMock.mockResolvedValue({ deletedCount: 1, failures: [] });
  });

  it("applies and persists theme changes, follows system changes, and navigates categories", async () => {
    render(<PreferencesHarness />);
    fireEvent.change(screen.getByLabelText("Tema da aplicação"), { target: { value: "dark" } });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(localStorage.getItem("opd.preferences.v1")).toContain('"theme":"dark"');

    fireEvent.change(screen.getByLabelText("Tema da aplicação"), { target: { value: "system" } });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"));
    media.dispatch(true);
    await waitFor(() => expect(screen.getByLabelText("Tema efetivo").textContent).toBe("dark"));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));

    fireEvent.click(screen.getByRole("button", { name: "Atalhos" }));
    expect(screen.getByRole("heading", { name: "Atalhos", level: 2 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Editor" }));
    expect(screen.getByRole("heading", { name: "Editor Markdown" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Armazenamento" }));
    expect(await screen.findByText("8.0 KiB")).toBeTruthy();
    expect(screen.getByText(storageInfo.databasePath)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /Abrir pasta/ })[0]);
    await waitFor(() => expect(openPathMock).toHaveBeenCalledWith(storageInfo.dataDirectory));
    fireEvent.click(screen.getByRole("button", { name: "Sobre" }));
    expect(screen.getByText("Funcionamento offline")).toBeTruthy();
  });

  it("restores and persists all defaults", async () => {
    localStorage.setItem("opd.preferences.v1", JSON.stringify({ ...DEFAULT_PREFERENCES, theme: "dark" }));
    preferencesStore.save({ ...DEFAULT_PREFERENCES, theme: "dark" });
    render(<PreferencesHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar padrões" }));
    await waitFor(() => expect((screen.getByLabelText("Tema da aplicação") as HTMLSelectElement).value).toBe("system"));
    expect(JSON.parse(localStorage.getItem("opd.preferences.v1") ?? "null")).toEqual(DEFAULT_PREFERENCES);
  });

  it("applies customized global shortcuts immediately and preserves save in text fields", () => {
    const onSearch = vi.fn();
    const onSave = vi.fn();
    const view = render(<KeyboardHarness shortcuts={DEFAULT_PREFERENCES.shortcuts} onSearch={onSearch} onSave={onSave} />);
    const input = screen.getByLabelText("Editor de texto");
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    expect(onSearch).toHaveBeenCalledOnce();

    const customized = { ...DEFAULT_PREFERENCES.shortcuts, focusSearch: "ctrl+shift+q" };
    view.rerender(<KeyboardHarness shortcuts={customized} onSearch={onSearch} onSave={onSave} />);
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    expect(onSearch).toHaveBeenCalledOnce();
    fireEvent.keyDown(input, { key: "q", ctrlKey: true, shiftKey: true });
    expect(onSearch).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(input, { key: "s", ctrlKey: true });
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("captures valid shortcuts, reports conflicts, and cancels with Escape", () => {
    const onChange = vi.fn();
    const defaults = { ...DEFAULT_PREFERENCES.shortcuts };
    render(<ShortcutSettings shortcuts={defaults} onChange={onChange} />);
    const capture = screen.getByRole("button", { name: "Personalizar atalho para Abrir paleta de comandos" });
    fireEvent.click(capture);
    fireEvent.keyDown(capture, { key: "x", ctrlKey: true });
    expect(onChange).toHaveBeenCalledWith({ ...defaults, focusSearch: "mod+x" });

    onChange.mockClear();
    const conflicting = { ...defaults, saveNote: "ctrl+x" };
    render(<ShortcutSettings shortcuts={conflicting} onChange={onChange} />);
    const conflictCapture = screen.getAllByRole("button", { name: "Personalizar atalho para Abrir paleta de comandos" }).at(-1)!;
    fireEvent.click(conflictCapture);
    fireEvent.keyDown(conflictCapture, { key: "x", ctrlKey: true });
    expect(screen.getByRole("alert").textContent).toContain("Conflito");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(conflictCapture, { key: "Escape" });
    expect(screen.queryByText(/Esc cancela/)).toBeNull();
  });

  it("rejects reserved combinations and reports storage loading failures", async () => {
    const onChange = vi.fn();
    render(<ShortcutSettings shortcuts={DEFAULT_PREFERENCES.shortcuts} onChange={onChange} />);
    const capture = screen.getByRole("button", { name: "Personalizar atalho para Abrir paleta de comandos" });
    fireEvent.click(capture);
    fireEvent.keyDown(capture, { key: "l", ctrlKey: true });
    expect(screen.getByRole("alert").textContent).toContain("reservada");
    expect(onChange).not.toHaveBeenCalled();

    cleanup();
    getInfoMock.mockRejectedValueOnce(new Error("permission denied"));
    render(<StorageSettings onPrepareOperation={async () => undefined} onRestored={async () => undefined} />);
    expect((await screen.findByRole("alert")).textContent).toContain("permission denied");
  });

  it("confirms individual backup deletion and refreshes the storage summary", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const updatedInfo = { ...storageInfo, totalSizeBytes: 6144, backups: { ...storageInfo.backups, count: 0, sizeBytes: 0 } };
    getInfoMock.mockResolvedValueOnce(storageInfo).mockResolvedValueOnce(updatedInfo);
    listManagedMock.mockResolvedValueOnce([{ fileName: "safety.opd", sizeBytes: 2048, createdAt: null }]).mockResolvedValueOnce([]);
    render(<StorageSettings onPrepareOperation={async () => undefined} onRestored={async () => undefined} />);

    fireEvent.click(await screen.findByRole("button", { name: "Gerenciar backups de segurança" }));
    expect(await screen.findByText("safety.opd")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Excluir backup safety.opd" }));

    await waitFor(() => expect(deleteManagedMock).toHaveBeenCalledWith("safety.opd"));
    expect(confirm).toHaveBeenCalledOnce();
    expect(await screen.findByText("0 arquivo(s) gerenciado(s)")).toBeTruthy();
    expect(screen.getByText("6.0 KiB")).toBeTruthy();
    expect(screen.getByText(/Backup "safety.opd" excluído/)).toBeTruthy();
  });

  it("confirms bulk backup deletion and reports partial failures", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    listManagedMock.mockResolvedValue([{ fileName: "safety.opd", sizeBytes: 2048, createdAt: null }]);
    deleteAllManagedMock.mockResolvedValue({
      deletedCount: 0,
      failures: [{ fileName: "safety.opd", error: "acesso negado" }],
    });
    render(<StorageSettings onPrepareOperation={async () => undefined} onRestored={async () => undefined} />);

    fireEvent.click(await screen.findByRole("button", { name: "Gerenciar backups de segurança" }));
    fireEvent.click(await screen.findByRole("button", { name: "Excluir todos" }));

    await waitFor(() => expect(deleteAllManagedMock).toHaveBeenCalledOnce());
    expect((await screen.findByRole("alert")).textContent).toContain("acesso negado");
  });

  it("shows the empty backup state and disables bulk deletion", async () => {
    getInfoMock.mockResolvedValue({
      ...storageInfo,
      totalSizeBytes: storageInfo.databaseSizeBytes + storageInfo.attachmentSizeBytes,
      backups: { ...storageInfo.backups, count: 0, sizeBytes: 0 },
    });
    listManagedMock.mockResolvedValue([]);
    render(<StorageSettings onPrepareOperation={async () => undefined} onRestored={async () => undefined} />);

    fireEvent.click(await screen.findByRole("button", { name: "Gerenciar backups de segurança" }));

    expect(await screen.findByText("Não há backups de segurança gerenciados.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Excluir todos" })).toHaveProperty("disabled", true);
  });

  it("updates editor preferences without mutating note content", () => {
    const onChange = vi.fn();
    render(<EditorSettings preferences={DEFAULT_PREFERENCES.editor} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/Tamanho da fonte/), { target: { value: "18" } });
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_PREFERENCES.editor, fontSize: 18 });
    fireEvent.click(screen.getByLabelText("Quebra automática de linha"));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_PREFERENCES.editor, wordWrap: false });
  });

  it("shows an error when preference persistence fails", () => {
    render(
      <SettingsPage
        preferences={DEFAULT_PREFERENCES}
        onSavePreferences={() => { throw new Error("storage is unavailable"); }}
        onResetPreferences={() => { throw new Error("storage is unavailable"); }}
        onPrepareOperation={async () => undefined}
        onRestored={async () => undefined}
      />,
    );
    fireEvent.change(screen.getByLabelText("Tema da aplicação"), { target: { value: "dark" } });
    expect(screen.getByRole("alert").textContent).toContain("storage is unavailable");
  });
});
