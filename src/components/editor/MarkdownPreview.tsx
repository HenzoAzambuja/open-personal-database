import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { attachmentService } from "../../services/attachmentService";
import {
  classifyPreviewHref,
  dispatchPreviewLinkAction,
  renderWikiLinkTarget,
} from "../../lib/noteLinks";
import type { Note, NoteLinkTarget } from "../../types/models";

interface MarkdownPreviewProps {
  content: string;
  notes: Note[];
  onNavigateNote: (target: NoteLinkTarget) => void;
  onError: (message: string) => void;
}

function asDataUri(bytes: number[], mimeType: string | null) {
  const data = new Uint8Array(bytes);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    binary += String.fromCharCode(...data.subarray(offset, offset + chunkSize));
  }
  return `data:${mimeType || "application/octet-stream"};base64,${btoa(binary)}`;
}

export function MarkdownPreview({ content, notes, onNavigateNote, onError }: MarkdownPreviewProps) {
  const [attachmentSources, setAttachmentSources] = useState<Record<string, string>>({});
  const attachmentIds = useMemo(() => {
    const matches = Array.from(
      content.matchAll(/!\[[^\]]*\]\(attachment:([0-9a-f-]+)\)/gi),
      (match) => match[1],
    );
    return Array.from(new Set(matches));
  }, [content]);
  const attachmentKey = attachmentIds.join(",");

  useEffect(() => {
    let active = true;
    if (!attachmentIds.length) {
      setAttachmentSources({});
      return;
    }
    void Promise.all(attachmentIds.map(async (id) => {
      const data = await attachmentService.get(id);
      return [id, asDataUri(data.bytes, data.attachment.mime_type)] as const;
    })).then((entries) => {
      if (active) setAttachmentSources(Object.fromEntries(entries));
    }).catch((reason: unknown) => {
      if (active) onError(`Não foi possível exibir uma imagem anexada: ${String(reason)}`);
    });
    return () => { active = false; };
  }, [attachmentKey, onError]);

  const html = useMemo(() => {
    let markdown = content.replace(/\[\[([^\]]+)\]\]/g, (_match, target: string) =>
      renderWikiLinkTarget(target, notes),
    );
    markdown = markdown.replace(
      /!\[([^\]]*)\]\(attachment:([0-9a-f-]+)\)/gi,
      (original, alt: string, id: string) => attachmentSources[id]
        ? `![${alt}](${attachmentSources[id]})`
        : original,
    );
    return DOMPurify.sanitize(marked.parse(markdown, { async: false }));
  }, [attachmentSources, content, notes]);

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a");
    if (!anchor) return;
    event.preventDefault();
    const action = classifyPreviewHref(anchor.getAttribute("href"));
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
