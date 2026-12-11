export interface DropPoint {
  x: number;
  y: number;
}

export interface DropBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function isDropInsideBounds(point: DropPoint, bounds: DropBounds, scaleFactor: number): boolean {
  if (!Number.isFinite(scaleFactor) || scaleFactor <= 0) return false;
  const x = point.x / scaleFactor;
  const y = point.y / scaleFactor;
  return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
}

export function uniqueDropPaths(paths: readonly string[]): string[] {
  return Array.from(new Set(paths));
}
