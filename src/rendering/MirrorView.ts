import * as THREE from 'three';
import { Mirror } from '../core/models/Mirror';

export class MirrorView {
  public readonly group: THREE.Group;
  public readonly mesh: THREE.Mesh;
  public readonly edgeLine: THREE.LineLoop;
  public readonly normalArrow: THREE.ArrowHelper;

  private readonly mirror: Mirror;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly edgeMaterial: THREE.LineBasicMaterial;
  private isSelected = false;

  constructor(mirror: Mirror) {
    this.mirror = mirror;
    this.group = new THREE.Group();
    this.group.name = `MirrorView_${mirror.id}`;
    this.group.userData = { mirrorId: mirror.id, isMirror: true };

    // Build geometry from local vertices
    this.geometry = this.buildGeometry(mirror.localVertices);

    // Double-sided reflective placeholder material
    this.material = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.95,
      roughness: 0.08,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      shadowSide: THREE.DoubleSide
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.userData = { mirrorId: mirror.id, isMirror: true };
    this.group.add(this.mesh);

    // Border edge line to ensure zero-thickness mirrors remain visible edge-on
    const edgeGeometry = this.buildEdgeGeometry(mirror.localVertices);
    this.edgeMaterial = new THREE.LineBasicMaterial({
      color: 0x475569,
      linewidth: 2
    });
    this.edgeLine = new THREE.LineLoop(edgeGeometry, this.edgeMaterial);
    this.group.add(this.edgeLine);

    // Surface normal indicator arrow
    this.normalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, 0),
      0.8,
      0x38bdf8,
      0.2,
      0.15
    );
    this.normalArrow.visible = false;
    this.group.add(this.normalArrow);

    // Apply initial transform
    this.syncFromModel();
  }

  /**
   * Triangulates a coplanar planar polygon from local vertices using a fan triangulation.
   * Works for triangles (3 vertices), quads (4 vertices), and arbitrary convex planar n-gons.
   */
  private buildGeometry(vertices: THREE.Vector3[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const positionArray: number[] = [];
    const indexArray: number[] = [];

    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i];
      positionArray.push(v.x, v.y, v.z);
    }

    // Fan triangulation: (0, 1, 2), (0, 2, 3), ... (0, n-2, n-1)
    for (let i = 1; i < vertices.length - 1; i++) {
      indexArray.push(0, i, i + 1);
    }

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionArray, 3));
    geometry.setIndex(indexArray);
    geometry.computeVertexNormals();

    return geometry;
  }

  private buildEdgeGeometry(vertices: THREE.Vector3[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [];

    for (const v of vertices) {
      positions.push(v.x, v.y, v.z);
    }

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return geometry;
  }

  /**
   * Rebuilds mesh and border geometry when local vertices change (e.g. future vertex editing).
   */
  public rebuildFromVertices(): void {
    const newPositions: number[] = [];
    const indexArray: number[] = [];
    const vertices = this.mirror.localVertices;

    for (const v of vertices) {
      newPositions.push(v.x, v.y, v.z);
    }

    for (let i = 1; i < vertices.length - 1; i++) {
      indexArray.push(0, i, i + 1);
    }

    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(newPositions, 3));
    this.geometry.setIndex(indexArray);
    this.geometry.computeVertexNormals();
    this.geometry.attributes.position.needsUpdate = true;

    this.edgeLine.geometry.dispose();
    this.edgeLine.geometry = this.buildEdgeGeometry(vertices);
  }

  /**
   * Syncs Three.js group transform with the logical Mirror model.
   */
  public syncFromModel(): void {
    this.group.position.copy(this.mirror.position);
    this.group.rotation.copy(this.mirror.rotation);
    this.group.scale.copy(this.mirror.scale);
  }

  /**
   * Syncs logical model transform when Three.js object is transformed via TransformControls.
   */
  public syncToModel(): void {
    this.mirror.setTransform(this.group.position, this.group.rotation, this.group.scale);
  }

  public setSelected(selected: boolean): void {
    this.isSelected = selected;
    if (this.isSelected) {
      this.edgeMaterial.color.setHex(0x38bdf8);
      this.material.emissive.setHex(0x0f2744);
      this.normalArrow.visible = true;
    } else {
      this.edgeMaterial.color.setHex(0x475569);
      this.material.emissive.setHex(0x000000);
      this.normalArrow.visible = false;
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.edgeLine.geometry.dispose();
    this.edgeMaterial.dispose();
    this.normalArrow.dispose();
  }
}

