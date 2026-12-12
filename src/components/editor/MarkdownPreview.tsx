import DOMPurify from "dompurify";
import {
  Marked,
  marked,
  type RendererThis,
  type Token,
  type TokenizerAndRendererExtension,
  type TokenizerThis,
  type Tokens,
} from "marked";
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

interface MarkdownToggleToken extends Tokens.Generic {
  type: "toggle";
  title: string;
  titleTokens: Token[];
  tokens: Token[];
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
    renderer.tablecell = function ({ align, header, tokens }) {
      const cellTokens = tokens.flatMap((token): Token[] => {
        if (token.type !== "text") return [token];
        const textToken = token as Tokens.Text;
        const task = /^[ \t]*(?:[-*+][ \t]+)?\[([ xX])\][ \t]+/.exec(textToken.raw);
        if (!task) return [token];
        const remaining = {
          ...textToken,
          raw: textToken.raw.slice(task[0].length),
          text: textToken.text.slice(task[0].length),
        };
        const checkbox: Tokens.Checkbox = {
          type: "checkbox",
          raw: task[0],
          checked: task[1].toLowerCase() === "x",
        };
        return [checkbox, remaining];
      });
      const tagName = header ? "th" : "td";
      const alignment = align ? ` align="${align}"` : "";
      return `<${tagName}${alignment}>${this.parser.parseInline(cellTokens)}</${tagName}>\n`;
    };
    const toggleExtension: TokenizerAndRendererExtension = {
      name: "toggle",
      level: "block" as const,
      start(source: string) {
        const opening = /^ {0,3}:::toggle(?:[ \t]+[^\r\n]*)?[ \t]*$/m.exec(source);
        return opening?.index;
      },
      tokenizer(this: TokenizerThis, source: string): Tokens.Generic | undefined {
        const opening = /^ {0,3}:::toggle(?:[ \t]+([^\r\n]*?))?[ \t]*\r?\n/.exec(source);
        if (!opening) return undefined;
        const closing = findToggleClosing(source, opening[0].length);
        if (!closing) return undefined;
        const raw = source.slice(0, closing.rawEnd);
        const body = source.slice(opening[0].length, closing.lineStart);
        const title = opening[1]?.trimEnd() ?? "";
        return {
          type: "toggle",
          raw,
          title,
          titleTokens: this.lexer.inlineTokens(title),
          tokens: this.lexer.blockTokens(body),
        };
      },
      childTokens: ["titleTokens", "tokens"],
      renderer(this: RendererThis, token: Tokens.Generic): string {
        const toggle = token as MarkdownToggleToken;
        const title = this.parser.parseInline(toggle.titleTokens) || "Toggle";
        const body = this.parser.parse(toggle.tokens);
        return `<details class="markdown-toggle"><summary>${title}</summary>${body}</details>\n`;
      },
    };
    const parser = new Marked({
      gfm: true,
      renderer,
    });
    parser.use({ extensions: [toggleExtension] });
    const rendered = parser.parse(markdown, { async: false });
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

interface ToggleClosing {
  lineStart: number;
  rawEnd: number;
}

function findToggleClosing(source: string, start: number): ToggleClosing | null {
  let depth = 1;
  let position = start;
  let fence: { marker: "`" | "~"; length: number } | null = null;

  while (position <= source.length) {
    const lineEnd = source.indexOf("\n", position);
    const end = lineEnd === -1 ? source.length : lineEnd;
    const line = source.slice(position, end).replace(/\r$/, "");
    const nextPosition = lineEnd === -1 ? source.length : lineEnd + 1;
    const fencedBlock = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);

    if (fencedBlock) {
      const marker = fencedBlock[1][0] as "`" | "~";
      if (!fence) {
        if (marker !== "`" || !fencedBlock[2].includes("`")) {
          fence = { marker, length: fencedBlock[1].length };
        }
      } else if (marker === fence.marker && fencedBlock[1].length >= fence.length && !fencedBlock[2].trim()) {
        fence = null;
      }
    } else if (!fence) {
      if (/^ {0,3}:::toggle(?:[ \t]+.*)?$/.test(line)) {
        depth += 1;
      } else if (/^ {0,3}:::[ \t]*$/.test(line)) {
        depth -= 1;
        if (depth === 0) return { lineStart: position, rawEnd: nextPosition };
      }
    }

    if (nextPosition === position) break;
    position = nextPosition;
  }

  return null;
}
