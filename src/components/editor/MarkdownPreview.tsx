import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useMemo, type MouseEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { attachmentService } from "../../services/attachmentService";
import {
  classifyPreviewHref,
  dispatchPreviewLinkAction,
  renderWikiLinks,
} from "../../lib/noteLinks";
import type { Note, NoteLinkResolution, NoteLinkTarget } from "../../types/models";

interface MarkdownPreviewProps {
  content: string;
  notes: Note[];
  linkResolutions: NoteLinkResolution[];
  onNavigateNote: (target: NoteLinkTarget) => void;
  onOpenAttachment: (id: string) => void;
  onToggleTask: (taskIndex: number, checked: boolean) => void;
  onError: (message: string) => void;
}

export function MarkdownPreview({
  content,
  notes,
  linkResolutions,
  onNavigateNote,
  onOpenAttachment,
  onToggleTask,
  onError,
}: MarkdownPreviewProps) {
  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];
    const images = Array.from(document.querySelectorAll<HTMLImageElement>(".markdown-preview img[src^='#attachment-preview/']"));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const image = entry.target as HTMLImageElement;
        observer.unobserve(image);
        const id = image.getAttribute("src")?.slice("#attachment-preview/".length);
        if (!id) continue;
        image.dataset.attachmentId = id;
        void attachmentService.get(id).then((data) => {
          if (!active) return;
          if (!data.attachment.mime_type?.startsWith("image/") || data.attachment.mime_type === "image/svg+xml") {
            image.alt = "O anexo referenciado não é uma imagem compatível";
            image.removeAttribute("src");
            return;
          }
          const url = URL.createObjectURL(new Blob([new Uint8Array(data.bytes)], { type: data.attachment.mime_type }));
          createdUrls.push(url);
          image.src = url;
          image.onerror = () => { image.alt = "Imagem anexada indisponível"; image.removeAttribute("src"); };
        }).catch(() => { if (active) { image.alt = "Anexo removido ou indisponível"; image.removeAttribute("src"); } });
      }
    }, { rootMargin: "200px" });
    images.forEach((image) => observer.observe(image));
    return () => { active = false; observer.disconnect(); createdUrls.forEach(URL.revokeObjectURL); };
  }, [content]);

  const html = useMemo(() => {
    let markdown = renderWikiLinks(content, notes, linkResolutions);
    markdown = markdown.replace(/!\[([^\]]*)\]\(attachment:([0-9a-f-]+)\)/gi, "![$1](#attachment-preview/$2)");
    markdown = markdown.replace(/\]\(attachment:([0-9a-f-]+)\)/gi, "](#attachment/$1)");
    let taskIndex = 0;
    const renderer = new marked.Renderer();
    renderer.checkbox = ({ checked }) => {
      const index = taskIndex;
      taskIndex += 1;
      const action = checked ? "Desmarcar tarefa" : "Marcar tarefa";
      return `<input type="checkbox" data-task-index="${index}" aria-label="${action}"${checked ? ' checked=""' : ""}> `;
    };
    const rendered = marked.parse(markdown, {
      async: false,
      gfm: true,
      renderer,
    });
    return DOMPurify.sanitize(rendered);
  }, [content, linkResolutions, notes]);

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const taskCheckbox = target.closest<HTMLInputElement>("input[data-task-index]");
    if (taskCheckbox) {
      const taskIndex = Number(taskCheckbox.dataset.taskIndex);
      if (!Number.isInteger(taskIndex) || taskIndex < 0) return;
      event.preventDefault();
      onToggleTask(taskIndex, taskCheckbox.checked);
      return;
    }
    const image = target.closest("img[data-attachment-id]");
    if (image) {
      const id = image.getAttribute("data-attachment-id");
      if (id) onOpenAttachment(id);
      return;
    }
    const anchor = target.closest("a");
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute("href");
    const attachmentMatch = /^#attachment\/([0-9a-f-]+)$/i.exec(href ?? "");
    if (attachmentMatch) {
      onOpenAttachment(attachmentMatch[1]);
      return;
    }
    const action = classifyPreviewHref(href);
    void dispatchPreviewLinkAction(action, {
      navigateNote: onNavigateNote,
      navigateAnchor: (id) => {
        const anchorTarget = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[id]"))
          .find((element) => element.id === id);
        anchorTarget?.scrollIntoView({ behavior: "smooth", block: "start" });
        return Boolean(anchorTarget);
      },
      openExternal: openUrl,
      reportError: onError,
    });
  };

  return (
    <article
      className="markdown-preview"
      onClick={handleClick}
      onAuxClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
