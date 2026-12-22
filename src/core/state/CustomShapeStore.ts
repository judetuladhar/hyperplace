export interface SavedShapePoint {
  x: number;
  y: number;
}

export interface SavedMirrorShape {
  id: string;
  name: string;
  vertices: SavedShapePoint[];
}

const STORAGE_KEY = 'hyperplace_custom_shapes_v1';

export class CustomShapeStore {
  private readonly listeners = new Set<() => void>();

  public loadAll(): SavedMirrorShape[] {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return (parsed as SavedMirrorShape[]).filter(
        (s) => s && typeof s.id === 'string' && typeof s.name === 'string' && Array.isArray(s.vertices) && s.vertices.length >= 3
      );
    } catch {
      return [];
    }
  }

  public save(shape: SavedMirrorShape): void {
    const existing = this.loadAll();
    const idx = existing.findIndex((s) => s.id === shape.id);
    if (idx >= 0) {
      existing[idx] = shape;
    } else {
      existing.push(shape);
    }
    this.writeAll(existing);
  }

  public delete(id: string): void {
    const filtered = this.loadAll().filter((s) => s.id !== id);
    this.writeAll(filtered);
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private writeAll(list: SavedMirrorShape[]): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const customShapeStore = new CustomShapeStore();
