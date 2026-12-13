import type { ShortcutActionId, ShortcutPreferences } from "../types/preferences";

export interface ShortcutDefinition {
  id: ShortcutActionId;
  label: string;
  description: string;
  defaultCombination: string;
  allowInEditable: boolean;
}

export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  {
    id: "focusSearch",
    label: "Focar busca global",
    description: "Move o foco para a busca de notas, projetos e tarefas.",
    defaultCombination: "mod+k",
    allowInEditable: true,
  },
  {
    id: "saveNote",
    label: "Salvar nota atual",
    description: "Salva a nota aberta, inclusive quando o cursor está no editor.",
    defaultCombination: "mod+s",
    allowInEditable: true,
  },
];

export function isMacPlatform(): boolean {
  return /Mac|iPhone|iPad/i.test(`${navigator.platform} ${navigator.userAgent}`);
}

const supportedKeys = new Set([
  "enter", "escape", "tab", "space", "backspace", "delete", "insert", "home", "end",
  "pageup", "pagedown", "arrowup", "arrowdown", "arrowleft", "arrowright",
]);

const reservedShortcuts = new Set([
  "mod+l", "mod+w", "mod+t", "mod+n", "mod+q", "mod+r", "mod+p", "mod+o", "mod+f",
  "mod+tab", "mod+shift+tab", "mod+shift+r", "mod+shift+i", "mod+shift+j", "alt+f4", "f5", "ctrl+alt+delete",
]);

export function normalizeShortcutKey(key: string): string | null {
  const normalized = key === " " ? "space" : key.trim().toLowerCase();
  if (/^[a-z0-9]$/.test(normalized) || /^f(?:[1-9]|1[0-2])$/.test(normalized)) return normalized;
  return supportedKeys.has(normalized) ? normalized : null;
}

function splitShortcut(combination: string): string[] | null {
  const parts = combination.split("+").map((part) => part.trim().toLowerCase());
  if (parts.length < 2 || parts.some((part) => !part) || new Set(parts).size !== parts.length) return null;
  const key = parts.pop();
  const modifiers = parts.sort((first, second) => {
    const order = ["mod", "ctrl", "alt", "shift", "meta"];
    return order.indexOf(first) - order.indexOf(second);
  });
  return key ? [...modifiers, key] : null;
}

export function isValidShortcut(combination: string): boolean {
  const parts = splitShortcut(combination);
  if (!parts) return false;
  const key = parts[parts.length - 1];
  if (!key || !normalizeShortcutKey(key)) return false;
  const modifiers = parts.slice(0, -1);
  if (modifiers.some((modifier) => !["mod", "ctrl", "alt", "shift", "meta"].includes(modifier))) return false;
  if (modifiers.length === 0 || (modifiers.includes("mod") && (modifiers.includes("ctrl") || modifiers.includes("meta")))) return false;
  return !isReservedShortcut(parts.join("+"));
}

function isReservedShortcut(combination: string): boolean {
  if (combination === "mod+s" || combination === "mod+k" || combination === "ctrl+s" || combination === "ctrl+k" || combination === "meta+s" || combination === "meta+k") return false;
  const candidateParts = splitShortcut(combination);
  if (!candidateParts) return false;
  const candidateVariants = expandModifiers(candidateParts);
  return [...reservedShortcuts].some((reserved) => {
    const reservedParts = splitShortcut(reserved);
    if (!reservedParts) return false;
    const reservedVariants = expandModifiers(reservedParts);
    return [...candidateVariants].some((variant) => reservedVariants.has(variant));
  });
}

function expandModifiers(parts: string[]): Set<string> {
  const key = parts[parts.length - 1] ?? "";
  const modifiers = parts.slice(0, -1);
  if (!modifiers.includes("mod")) return new Set([parts.join("+")]);
  const withoutMod = modifiers.filter((modifier) => modifier !== "mod");
  return new Set(["ctrl", "meta"].map((primary) => [...withoutMod, primary].sort().concat(key).join("+")));
}

export function areShortcutsConflicting(first: string, second: string): boolean {
  if (!isValidShortcut(first) || !isValidShortcut(second)) return false;
  const firstParts = splitShortcut(first);
  const secondParts = splitShortcut(second);
  if (!firstParts || !secondParts) return false;
  const firstVariants = expandModifiers(firstParts);
  const secondVariants = expandModifiers(secondParts);
  return [...firstVariants].some((combination) => secondVariants.has(combination));
}

export function formatShortcut(combination: string, isMac: boolean): string {
  const parts = splitShortcut(combination);
  if (!parts) return combination;
  const key = parts[parts.length - 1] ?? combination;
  const modifiers = parts.slice(0, -1).map((modifier) => {
    if (modifier === "mod") return isMac ? "⌘" : "Ctrl";
    if (modifier === "ctrl") return "Ctrl";
    if (modifier === "meta") return "⌘";
    if (modifier === "alt") return isMac ? "Option" : "Alt";
    return "Shift";
  });
  return [...modifiers, key.length === 1 ? key.toUpperCase() : key.replace(/^./, (character) => character.toUpperCase())].join("+");
}

export function matchesShortcut(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "getModifierState">,
  combination: string,
  isMac: boolean,
): boolean {
  const parts = splitShortcut(combination);
  if (!parts || !isValidShortcut(combination)) return false;
  const key = parts[parts.length - 1];
  const eventKey = normalizeShortcutKey(event.key);
  if (!key || eventKey !== key) return false;
  const modifiers = parts.slice(0, -1);
  const usesPrimaryModifier = modifiers.includes("mod");
  const expectsControl = modifiers.includes("ctrl") || (usesPrimaryModifier && !isMac);
  const expectsMeta = modifiers.includes("meta") || (usesPrimaryModifier && isMac);
  if (event.ctrlKey !== expectsControl || event.metaKey !== expectsMeta) return false;
  if (event.altKey !== modifiers.includes("alt") || event.shiftKey !== modifiers.includes("shift")) return false;
  return !event.getModifierState("AltGraph");
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("[data-shortcut-capture]")) return true;
  const element = target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']");
  return element !== null;
}

export function isShortcutCaptureTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-shortcut-capture]") !== null;
}

export function updateShortcut(
  preferences: ShortcutPreferences,
  id: ShortcutActionId,
  combination: string,
): ShortcutPreferences {
  return { ...preferences, [id]: combination };
}
