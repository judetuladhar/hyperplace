import * as THREE from 'three';
import { MirrorGroup, MirrorGroupTemplateType } from '../core/models/MirrorGroup';

export class MirrorGroupView {
  public readonly group: THREE.Group;

  private readonly model: MirrorGroup;
  private readonly markerMaterial: THREE.LineBasicMaterial;
  private readonly markerLines: THREE.LineSegments;
  private isSelected = false;

  constructor(model: MirrorGroup) {
    this.model = model;
    this.group = new THREE.Group();
    this.group.name = `MirrorGroupView_${model.id}`;
    this.group.userData = { entityId: model.id, isGroup: true };

    this.markerMaterial = new THREE.LineBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.75
    });

    const geo = this.buildMarkerGeometry(model.templateType);
    this.markerLines = new THREE.LineSegments(geo, this.markerMaterial);
    this.markerLines.renderOrder = 3;
    this.group.add(this.markerLines);

    this.syncFromModel();
  }

  private buildMarkerGeometry(templateType: MirrorGroupTemplateType): THREE.BufferGeometry {
    const pts: THREE.Vector3[] = [];

    if (templateType === 'wedge') {
      // Vertical hinge line along group Y-axis
      pts.push(new THREE.Vector3(0, -1.15, 0), new THREE.Vector3(0, 1.15, 0));
    }

    // Small octahedron wireframe around the group origin / apex
    const r = 0.14;
    const top = new THREE.Vector3(0, r, 0);
    const bot = new THREE.Vector3(0, -r, 0);
    const px = new THREE.Vector3(r, 0, 0);
    const nx = new THREE.Vector3(-r, 0, 0);
    const pz = new THREE.Vector3(0, 0, r);
    const nz = new THREE.Vector3(0, 0, -r);

    const ring = [px, pz, nx, nz];
    for (let i = 0; i < 4; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % 4];
      pts.push(a, b, top, a, bot, a);
    }

    return new THREE.BufferGeometry().setFromPoints(pts);
  }

  public syncFromModel(): void {
    this.group.position.copy(this.model.position);
    this.group.rotation.copy(this.model.rotation);
    this.group.scale.copy(this.model.scale);
  }

  public syncToModel(): void {
    this.model.setTransform(this.group.position, this.group.rotation, this.group.scale);
  }

  public setSelected(selected: boolean): void {
    this.isSelected = selected;
    if (this.isSelected) {
      this.markerMaterial.color.setHex(0x38bdf8);
      this.markerMaterial.opacity = 1.0;
    } else {
      this.markerMaterial.color.setHex(0x475569);
      this.markerMaterial.opacity = 0.6;
    }
  }

  public dispose(): void {
    this.markerLines.geometry.dispose();
    this.markerMaterial.dispose();
  }
}
