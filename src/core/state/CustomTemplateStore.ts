import { MirrorGroupTemplateType, TemplateAdjustMode } from '../models/MirrorGroup';
import { ReferenceShape } from '../models/ReferenceObject';

export interface SavedVec3 {
  x: number;
  y: number;
  z: number;
}

export interface SavedTemplateChild {
  kind: 'mirror' | 'reference';
  name: string;
  localPosition: SavedVec3;
  localRotation: SavedVec3;
  localScale: SavedVec3;
  localVertices?: SavedVec3[];
  shape?: ReferenceShape;
  color?: number;
}

export interface SavedTemplate {
  id: string;
  name: string;
  templateType: MirrorGroupTemplateType;
  dihedralAngleDeg: number;
  adjustMode: TemplateAdjustMode;
  wedgeCenterAngleRad: number;
  children: SavedTemplateChild[];
}

const STORAGE_KEY = 'hyperplace_custom_templates_v1';

export class CustomTemplateStore {
  private readonly listeners: Set<() => void> = new Set();

  public loadAll(): SavedTemplate[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return (parsed as SavedTemplate[]).map((tpl) => {
        const legacyType = tpl.templateType as string;
        if (legacyType === 'corner') {
          return { ...tpl, templateType: 'cone' };
        }
        return tpl;
      });
    } catch {
      return [];
    }
  }

  public save(template: SavedTemplate): void {
    const existing = this.loadAll();
    const idx = existing.findIndex((t) => t.id === template.id);
    if (idx >= 0) {
      existing[idx] = template;
    } else {
      existing.push(template);
    }
    this.writeAll(existing);
  }

  public delete(id: string): void {
    const filtered = this.loadAll().filter((t) => t.id !== id);
    this.writeAll(filtered);
  }

  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private writeAll(templates: SavedTemplate[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
    } catch {
      // Ignore storage quota or private browsing errors
    }
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const customTemplateStore = new CustomTemplateStore();
