import * as THREE from 'three';
import { Mirror } from '../models/Mirror';
/**
 * Central state store managing mirror entities and selection state.
 */
export class WorkspaceState {
    mirrors = new Map();
    selectedMirrorId = null;
    mirrorCounter = 1;
    mirrorAddedListeners = new Set();
    mirrorRemovedListeners = new Set();
    selectionListeners = new Set();
    mirrorUpdatedListeners = new Set();
    getAllMirrors() {
        return Array.from(this.mirrors.values());
    }
    getMirror(id) {
        return this.mirrors.get(id);
    }
    getSelectedMirror() {
        if (!this.selectedMirrorId)
            return null;
        return this.mirrors.get(this.selectedMirrorId) ?? null;
    }
    getSelectedMirrorId() {
        return this.selectedMirrorId;
    }
    createSquareMirror(config) {
        const name = config?.name ?? `Mirror ${this.mirrorCounter++}`;
        const mirror = new Mirror({
            name,
            position: config?.position ?? new THREE.Vector3(0, 1, 0),
            rotation: config?.rotation ?? new THREE.Euler(0, 0, 0),
            scale: config?.scale ?? new THREE.Vector3(1, 1, 1),
            localVertices: config?.localVertices
        });
        this.mirrors.set(mirror.id, mirror);
        mirror.subscribe(() => {
            for (const listener of this.mirrorUpdatedListeners) {
                listener(mirror);
            }
        });
        for (const listener of this.mirrorAddedListeners) {
            listener(mirror);
        }
        this.selectMirror(mirror.id);
        return mirror;
    }
    removeMirror(id) {
        if (!this.mirrors.has(id))
            return;
        this.mirrors.delete(id);
        if (this.selectedMirrorId === id) {
            this.selectMirror(null);
        }
        for (const listener of this.mirrorRemovedListeners) {
            listener(id);
        }
    }
    selectMirror(id) {
        if (this.selectedMirrorId === id)
            return;
        this.selectedMirrorId = id && this.mirrors.has(id) ? id : null;
        const selected = this.getSelectedMirror();
        for (const listener of this.selectionListeners) {
            listener(selected);
        }
    }
    onMirrorAdded(listener) {
        this.mirrorAddedListeners.add(listener);
        return () => this.mirrorAddedListeners.delete(listener);
    }
    onMirrorRemoved(listener) {
        this.mirrorRemovedListeners.add(listener);
        return () => this.mirrorRemovedListeners.delete(listener);
    }
    onSelectionChanged(listener) {
        this.selectionListeners.add(listener);
        return () => this.selectionListeners.delete(listener);
    }
    onMirrorUpdated(listener) {
        this.mirrorUpdatedListeners.add(listener);
        return () => this.mirrorUpdatedListeners.delete(listener);
    }
}
