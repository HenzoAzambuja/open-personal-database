import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AttachmentViewer } from "../src/components/editor/AttachmentViewer";
import { BackupSettings } from "../src/components/settings/BackupSettings";
import type { Attachment, BackupInfo, BackupOperationResult } from "../src/types/models";

const { saveMock, openMock, createMock, inspectMock, restoreMock, getAttachmentMock } = vi.hoisted(() => ({
  saveMock: vi.fn(), openMock: vi.fn(), createMock: vi.fn(), inspectMock: vi.fn(), restoreMock: vi.fn(), getAttachmentMock: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ save: saveMock, open: openMock }));
vi.mock("../src/services/backupService", () => ({ backupService: { create: createMock, inspect: inspectMock, restore: restoreMock } }));
vi.mock("../src/services/attachmentService", () => ({ attachmentService: { get: getAttachmentMock } }));
vi.mock("../src/components/editor/PdfViewer", () => ({ default: ({ bytes }: { bytes: Uint8Array }) => <output>PDF bytes: {bytes.length}</output> }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const backupInfo: BackupInfo = {
  format_version: 1, created_at: "2025-01-10T10:00:00Z", application_version: "0.1.0",
  database_schema_version: 7, attachment_count: 2, archive_size_bytes: 2048,
};
const operationResult: BackupOperationResult = {
  completed_at: "2025-01-10T10:00:00Z", attachment_count: 2, backup_path: "backup.opd", safety_backup_path: "safety.opd",
};

describe("BackupSettings", () => {
  it("exports backups, exposes the loading state, and reports success", async () => {
    let finishExport: (result: BackupOperationResult) => void = () => undefined;
    createMock.mockImplementation(() => new Promise<BackupOperationResult>((resolve) => { finishExport = resolve; }));
    saveMock.mockResolvedValue("backup.opd");
    render(<BackupSettings onPrepareOperation={vi.fn().mockResolvedValue(undefined)} onRestored={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Exportar backup" }));
    await waitFor(() => expect(createMock).toHaveBeenCalledWith("backup.opd"));
    expect(screen.getByRole("button", { name: "Exportar backup" })).toHaveProperty("disabled", true);
    finishExport(operationResult);
    expect((await screen.findByRole("status")).textContent).toContain("Backup exportado");
  });

  it("inspects a backup and reports restore failures", async () => {
    openMock.mockResolvedValue("backup.opd");
    inspectMock.mockResolvedValue(backupInfo);
    restoreMock.mockRejectedValue(new Error("Backup inválido"));
    vi.stubGlobal("confirm", vi.fn(() => true));
    render(<BackupSettings onPrepareOperation={vi.fn().mockResolvedValue(undefined)} onRestored={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Importar backup" }));
    expect(await screen.findByText("Arquivo validado")).toBeTruthy();
    expect(screen.getByText("2.0 KB")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Restaurar este backup" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Backup inválido");
  });

  it("restores a validated backup and refreshes application state", async () => {
    openMock.mockResolvedValue("backup.opd");
    inspectMock.mockResolvedValue(backupInfo);
    restoreMock.mockResolvedValue(operationResult);
    vi.stubGlobal("confirm", vi.fn(() => true));
    const onRestored = vi.fn().mockResolvedValue(undefined);
    render(<BackupSettings onPrepareOperation={vi.fn().mockResolvedValue(undefined)} onRestored={onRestored} />);
    fireEvent.click(screen.getByRole("button", { name: "Importar backup" }));
    fireEvent.click(await screen.findByRole("button", { name: "Restaurar este backup" }));
    await waitFor(() => expect(restoreMock).toHaveBeenCalledWith("backup.opd"));
    expect(onRestored).toHaveBeenCalledOnce();
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("surfaces inspection errors", async () => {
    openMock.mockResolvedValue("broken.opd");
    inspectMock.mockRejectedValue(new Error("Arquivo corrompido"));
    render(<BackupSettings onPrepareOperation={vi.fn().mockResolvedValue(undefined)} onRestored={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Importar backup" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Arquivo corrompido");
  });
});

const textAttachment: Attachment = {
  id: "text-1", note_id: "note-1", filename: "readme.txt", file_path: "attachments/readme.txt",
  mime_type: "text/plain", size_bytes: 13, created_at: "2025-01-10 10:00:00",
};
const binaryAttachment: Attachment = { ...textAttachment, id: "binary-1", filename: "data.bin", mime_type: "application/octet-stream" };

describe("AttachmentViewer", () => {
  it("visualizes supported text attachments and navigates between files", async () => {
    getAttachmentMock.mockResolvedValue({ attachment: textAttachment, bytes: new TextEncoder().encode("Conteúdo seguro") });
    const nextAttachment = { ...textAttachment, id: "text-2", filename: "second.txt" };
    const onSelect = vi.fn();
    render(<AttachmentViewer attachments={[textAttachment, nextAttachment]} selected={textAttachment} onSelect={onSelect} onClose={vi.fn()} />);
    expect(await screen.findByText("Conteúdo seguro")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
    expect(onSelect).toHaveBeenCalledWith(nextAttachment);
  });

  it("visualizes supported images and PDF files", async () => {
    const createObjectUrl = vi.fn(() => "blob:preview");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: createObjectUrl, revokeObjectURL: vi.fn() }));
    const imageAttachment = { ...textAttachment, id: "image-1", filename: "image.png", mime_type: "image/png" };
    getAttachmentMock.mockResolvedValue({ attachment: imageAttachment, bytes: new Uint8Array([1, 2, 3]) });
    const { rerender } = render(<AttachmentViewer attachments={[imageAttachment]} selected={imageAttachment} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByRole("img", { name: "image.png" })).toBeTruthy();
    expect(createObjectUrl).toHaveBeenCalledOnce();

    const pdfAttachment = { ...textAttachment, id: "pdf-1", filename: "document.pdf", mime_type: "application/pdf" };
    getAttachmentMock.mockResolvedValue({ attachment: pdfAttachment, bytes: new Uint8Array([4, 5]) });
    rerender(<AttachmentViewer attachments={[pdfAttachment]} selected={pdfAttachment} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText("PDF bytes: 2")).toBeTruthy();
  });

  it("rejects unsupported content and reports service errors", async () => {
    getAttachmentMock.mockResolvedValue({ attachment: binaryAttachment, bytes: new Uint8Array([0, 1, 2]) });
    const { rerender } = render(<AttachmentViewer attachments={[binaryAttachment]} selected={binaryAttachment} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("não pode ser visualizado com segurança");
    getAttachmentMock.mockRejectedValue(new Error("Leitura negada"));
    rerender(<AttachmentViewer attachments={[textAttachment]} selected={textAttachment} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Leitura negada");
  });
});
