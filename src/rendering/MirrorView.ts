import * as THREE from 'three';
import { Mirror } from '../core/models/Mirror';

export type MirrorDisplayMode = 'optical' | 'chambers' | 'disabled';

export class MirrorView {
  public readonly group: THREE.Group;
  public readonly mesh: THREE.Mesh;
  public readonly edgeLine: THREE.LineLoop;
  public readonly normalArrow: THREE.ArrowHelper;
  public readonly backingMesh: THREE.Mesh;
  public readonly vertexGroup: THREE.Group;
  public readonly vertexHandles: THREE.Mesh[] = [];

  private readonly mirror: Mirror;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly edgeMaterial: THREE.LineBasicMaterial;
  private readonly backingMaterial: THREE.MeshStandardMaterial;
  private readonly handleMaterial: THREE.MeshStandardMaterial;
  private readonly activeHandleMaterial: THREE.MeshStandardMaterial;
  private readonly handleGeometry: THREE.BoxGeometry;

  private isSelected = false;
  public isVertexEditMode = false;
  private selectedVertexIndex: number | null = null;
  private displayMode: MirrorDisplayMode = 'optical';
  private lastVerticesVersion = 0;

  constructor(mirror: Mirror) {
    this.mirror = mirror;
    this.lastVerticesVersion = mirror.verticesVersion;
    this.group = new THREE.Group();
    this.group.name = `MirrorView_${mirror.id}`;
    this.group.userData = { entityId: mirror.id, isMirror: true };

    this.geometry = this.buildGeometry(mirror.localVertices);

    // Front reflective face (strictly single-sided FrontSide)
    this.material = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.95,
      roughness: 0.08,
      side: THREE.FrontSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      stencilWrite: true,
      stencilWriteMask: 0xff,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.mesh.userData = { entityId: mirror.id, isMirror: true };
    this.group.add(this.mesh);

    // Border perimeter line
    const edgeGeometry = this.buildEdgeGeometry(mirror.localVertices);
    this.edgeMaterial = new THREE.LineBasicMaterial({
      color: 0x475569,
      linewidth: 2
    });
    this.edgeLine = new THREE.LineLoop(edgeGeometry, this.edgeMaterial);
    this.edgeLine.renderOrder = 2;
    this.group.add(this.edgeLine);

    // Opaque non-reflective dark backing plate (strictly one-sided mirror back)
    const backingGeo = this.buildBackingGeometry(mirror.localVertices);
    this.backingMaterial = new THREE.MeshStandardMaterial({
      color: 0x141a24,
      metalness: 0.1,
      roughness: 0.88,
      side: THREE.FrontSide
    });
    this.backingMesh = new THREE.Mesh(backingGeo, this.backingMaterial);
    this.backingMesh.position.set(0, 0, -0.031);
    this.backingMesh.castShadow = true;
    this.backingMesh.receiveShadow = true;
    this.backingMesh.renderOrder = 0;
    this.backingMesh.userData = { entityId: mirror.id, isMirror: true };
    this.group.add(this.backingMesh);

    // Surface normal indicator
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

    // Vertex handle components
    this.vertexGroup = new THREE.Group();
    this.vertexGroup.name = `VertexHandles_${mirror.id}`;
    this.vertexGroup.visible = false;
    this.group.add(this.vertexGroup);

    this.handleGeometry = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    this.handleMaterial = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0x0f172a
    });
    this.activeHandleMaterial = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.1,
      metalness: 0.2,
      emissive: 0x0284c7
    });

    this.rebuildVertexHandles();
    this.syncFromModel();
  }

  private buildGeometry(vertices: THREE.Vector3[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const positionArray: number[] = [];
    const indexArray: number[] = [];

    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i];
      positionArray.push(v.x, v.y, v.z);
    }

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

  public setDisplayMode(mode: MirrorDisplayMode): void {
    this.displayMode = mode;
    if (mode === 'optical') {
      this.material.stencilWrite = true;
      this.material.stencilWriteMask = 0xff;
      this.material.depthWrite = false;
      this.mesh.renderOrder = 1;
    } else {
      this.material.stencilWrite = false;
      this.material.stencilWriteMask = 0x00;
      this.material.depthWrite = true;
      this.mesh.renderOrder = 0;
    }
    this.material.needsUpdate = true;
  }

  public setStencilRef(ref: number): void {
    if (this.material.stencilRef === ref) return;
    this.material.stencilRef = ref;
    this.material.needsUpdate = true;
  }

  public getDisplayMode(): MirrorDisplayMode {
    return this.displayMode;
  }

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

    this.backingMesh.geometry.dispose();
    this.backingMesh.geometry = this.buildBackingGeometry(vertices);
    this.backingMesh.position.set(0, 0, -0.031);

    this.rebuildVertexHandles();
  }

  private buildBackingGeometry(vertices: THREE.Vector3[]): THREE.BufferGeometry {
    if (vertices.length < 3) {
      return new THREE.BoxGeometry(2, 2, 0.03);
    }
    const shape = new THREE.Shape();
    shape.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      shape.lineTo(vertices[i].x, vertices[i].y);
    }
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false });
  }

  public rebuildVertexHandles(): void {
    while (this.vertexHandles.length > 0) {
      const handle = this.vertexHandles.pop();
      if (handle) {
        this.vertexGroup.remove(handle);
      }
    }

    const verts = this.mirror.localVertices;
    for (let i = 0; i < verts.length; i++) {
      const pos = verts[i];
      const isCurrentSelected = this.selectedVertexIndex === i;
      const handle = new THREE.Mesh(
        this.handleGeometry,
        isCurrentSelected ? this.activeHandleMaterial : this.handleMaterial
      );
      handle.position.copy(pos);
      handle.castShadow = true;
      handle.renderOrder = 10;
      handle.userData = {
        isVertexHandle: true,
        entityId: this.mirror.id,
        vertexIndex: i
      };
      this.vertexHandles.push(handle);
      this.vertexGroup.add(handle);
    }
  }

  public setVertexEditMode(enabled: boolean): void {
    this.isVertexEditMode = enabled;
    this.vertexGroup.visible = enabled;
  }

  public setSelectedVertexIndex(index: number | null): void {
    this.selectedVertexIndex = index;
    for (let i = 0; i < this.vertexHandles.length; i++) {
      const handle = this.vertexHandles[i];
      handle.material = i === index ? this.activeHandleMaterial : this.handleMaterial;
      handle.scale.setScalar(i === index ? 1.3 : 1.0);
    }
  }

  public getSelectedVertexIndex(): number | null {
    return this.selectedVertexIndex;
  }

  public getHitMeshes(): THREE.Mesh[] {
    return [this.mesh, this.backingMesh];
  }

  public syncFromModel(): void {
    this.group.position.copy(this.mirror.position);
    this.group.rotation.copy(this.mirror.rotation);
    this.group.scale.copy(this.mirror.scale);
    if (this.lastVerticesVersion !== this.mirror.verticesVersion) {
      this.lastVerticesVersion = this.mirror.verticesVersion;
      this.rebuildFromVertices();
    }
  }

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
    this.backingMesh.geometry.dispose();
    this.backingMaterial.dispose();
    this.handleGeometry.dispose();
    this.handleMaterial.dispose();
    this.activeHandleMaterial.dispose();
  }
}
