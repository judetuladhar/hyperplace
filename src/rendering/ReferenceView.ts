import * as THREE from 'three';
import { ReferenceObject } from '../core/models/ReferenceObject';

export class ReferenceView {
  public readonly group: THREE.Group;
  public readonly mesh: THREE.Mesh;
  public readonly outline: THREE.LineSegments | THREE.LineLoop;

  private readonly refObj: ReferenceObject;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly outlineMaterial: THREE.LineBasicMaterial;
  private isSelected = false;

  constructor(refObj: ReferenceObject) {
    this.refObj = refObj;
    this.group = new THREE.Group();
    this.group.name = `ReferenceView_${refObj.id}`;
    this.group.userData = { entityId: refObj.id, isReference: true };

    if (refObj.shape === 'cube') {
      this.geometry = new THREE.BoxGeometry(1, 1, 1);
      const edgeGeo = new THREE.EdgesGeometry(this.geometry);
      this.outlineMaterial = new THREE.LineBasicMaterial({ color: 0x475569, linewidth: 2 });
      this.outline = new THREE.LineSegments(edgeGeo, this.outlineMaterial);
    } else {
      this.geometry = new THREE.SphereGeometry(0.5, 32, 24);
      // For sphere, subtle equator/meridian ring or wireframe segments
      const wireframeGeo = new THREE.WireframeGeometry(this.geometry);
      this.outlineMaterial = new THREE.LineBasicMaterial({ color: 0x475569, linewidth: 1, transparent: true, opacity: 0.3 });
      this.outline = new THREE.LineSegments(wireframeGeo, this.outlineMaterial);
    }

    this.material = new THREE.MeshStandardMaterial({
      color: refObj.color,
      roughness: 0.22,
      metalness: 0.15
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.userData = { entityId: refObj.id, isReference: true };

    this.group.add(this.mesh);
    this.group.add(this.outline);

    this.syncFromModel();
  }

  public syncFromModel(): void {
    this.group.position.copy(this.refObj.position);
    this.group.rotation.copy(this.refObj.rotation);
    this.group.scale.copy(this.refObj.scale);
  }

  public syncToModel(): void {
    this.refObj.setTransform(this.group.position, this.group.rotation, this.group.scale);
  }

  public setSelected(selected: boolean): void {
    this.isSelected = selected;
    if (this.isSelected) {
      this.outlineMaterial.color.setHex(0x38bdf8);
      if ('opacity' in this.outlineMaterial) {
        this.outlineMaterial.opacity = 0.9;
      }
      this.material.emissive.setHex(0x112233);
    } else {
      this.outlineMaterial.color.setHex(0x475569);
      if ('opacity' in this.outlineMaterial) {
        this.outlineMaterial.opacity = 0.3;
      }
      this.material.emissive.setHex(0x000000);
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.outline.geometry.dispose();
    this.outlineMaterial.dispose();
  }
}

