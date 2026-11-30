import * as THREE from 'three';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { Mirror } from '../core/models/Mirror';
import { ReferenceObject } from '../core/models/ReferenceObject';
import { MirrorDisplayMode } from './MirrorView';

export const MIN_REFLECTION_DEPTH = 1;
export const MAX_REFLECTION_DEPTH = 6;
export const MAX_VIRTUAL_GHOSTS = 500;
export type ReflectionDepth = 1 | 2 | 3 | 4 | 5 | 6;

interface ChamberGhost {
  mesh: THREE.Mesh;
  outline: THREE.LineSegments;
  rayLine: THREE.Line;
}

interface ReflectionNode {
  sourceObj: ReferenceObject;
  worldPosition: THREE.Vector3;
  worldQuaternion: THREE.Quaternion;
  depth: number;
  lastMirrorId: string | null;
  mirrorPath: string[];
}

interface SeenTransform {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

export class ChamberManager {
  private readonly scene: THREE.Scene;
  private readonly workspaceState: WorkspaceState;
  private readonly group: THREE.Group;

  private mode: MirrorDisplayMode = 'optical';
  private maxDepth = 2;
  private ghosts: ChamberGhost[] = [];
  private allocatedMaterials: THREE.Material[] = [];
  private lastBuildCapped = false;

  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly boxEdges = new THREE.EdgesGeometry(this.boxGeo);
  private readonly sphereGeo = new THREE.SphereGeometry(0.5, 24, 18);
  private readonly sphereEdges = new THREE.WireframeGeometry(this.sphereGeo);

  private readonly rayMat = new THREE.LineDashedMaterial({
    color: 0x38bdf8,
    dashSize: 0.25,
    gapSize: 0.15,
    transparent: true,
    opacity: 0.55
  });

  private readonly modeListeners = new Set<(mode: MirrorDisplayMode) => void>();
  private readonly depthListeners = new Set<(depth: number) => void>();
  private readonly unbindEvents: Array<() => void> = [];

  constructor(scene: THREE.Scene, workspaceState: WorkspaceState) {
    this.scene = scene;
    this.workspaceState = workspaceState;

    this.group = new THREE.Group();
    this.group.name = 'VirtualChamberGroup';
    this.scene.add(this.group);

    this.bindEvents();
    this.rebuild();
  }

  private bindEvents(): void {
    this.unbindEvents.push(
      this.workspaceState.onEntityAdded(() => this.rebuild()),
      this.workspaceState.onEntityRemoved(() => this.rebuild()),
      this.workspaceState.onEntityUpdated(() => this.rebuild())
    );
  }

  public setMode(newMode: MirrorDisplayMode): void {
    if (this.mode === newMode) return;
    this.mode = newMode;
    this.group.visible = this.mode !== 'disabled';

    for (const listener of this.modeListeners) {
      listener(this.mode);
    }

    this.rebuild();
  }

  public getMode(): MirrorDisplayMode {
    return this.mode;
  }

  public setMaxDepth(depth: number): void {
    const clamped = Math.max(MIN_REFLECTION_DEPTH, Math.min(MAX_REFLECTION_DEPTH, Math.round(depth)));
    if (this.maxDepth === clamped) return;
    this.maxDepth = clamped;

    for (const listener of this.depthListeners) {
      listener(this.maxDepth);
    }

    this.rebuild();
  }

  public getMaxDepth(): number {
    return this.maxDepth;
  }

  public getLastBuildStats(): { ghostCount: number; capped: boolean; maxGhosts: number } {
    return {
      ghostCount: this.ghosts.length,
      capped: this.lastBuildCapped,
      maxGhosts: MAX_VIRTUAL_GHOSTS
    };
  }

  public onModeChange(listener: (mode: MirrorDisplayMode) => void): () => void {
    this.modeListeners.add(listener);
    return () => this.modeListeners.delete(listener);
  }

  public onDepthChange(listener: (depth: number) => void): () => void {
    this.depthListeners.add(listener);
    return () => this.depthListeners.delete(listener);
  }

  public rebuild(): void {
    this.lastBuildCapped = false;

    if (this.mode === 'disabled') {
      this.clearGhosts();
      return;
    }

    this.clearGhosts();

    const entities = this.workspaceState.getAllEntities();
    const mirrors = entities.filter((e): e is Mirror => e instanceof Mirror);
    const refObjects = entities.filter((e): e is ReferenceObject => e instanceof ReferenceObject);

    if (mirrors.length === 0 || refObjects.length === 0) return;

    const isOptical = this.mode === 'optical';
    const queue: ReflectionNode[] = [];
    const seenBySource = new Map<string, SeenTransform[]>();
    const ghostMatCache = new Map<string, THREE.MeshStandardMaterial>();
    const outlineMatCache = new Map<number, THREE.LineBasicMaterial>();

    // Seed BFS queue with each physical reference primitive
    for (const obj of refObjects) {
      const rootQuat = new THREE.Quaternion().setFromEuler(obj.rotation);
      const rootPos = obj.position.clone();
      seenBySource.set(obj.id, [{ pos: rootPos, quat: rootQuat }]);

      queue.push({
        sourceObj: obj,
        worldPosition: rootPos,
        worldQuaternion: rootQuat,
        depth: 0,
        lastMirrorId: null,
        mirrorPath: []
      });
    }

    // Breadth-first evaluation ensures shallow reflections are always prioritized
    // before deeper bounces if the MAX_VIRTUAL_GHOSTS safety cap is reached.
    let head = 0;
    while (head < queue.length) {
      if (this.ghosts.length >= MAX_VIRTUAL_GHOSTS) {
        this.lastBuildCapped = true;
        break;
      }

      const node = queue[head++];
      if (node.depth >= this.maxDepth) continue;

      const nextDepth = node.depth + 1;
      const seenList = seenBySource.get(node.sourceObj.id)!;

      for (const mirror of mirrors) {
        if (this.ghosts.length >= MAX_VIRTUAL_GHOSTS) {
          this.lastBuildCapped = true;
          break;
        }

        // Self-reflection loop prevention: mirror cannot reflect its own direct reflection
        if (mirror.id === node.lastMirrorId) continue;

        const plane = mirror.getPlane();
        const dist = plane.distanceToPoint(node.worldPosition);

        // One-sided validity check: only reflect if point lies on active front reflective face
        if (dist <= 0.01) continue;

        // Mathematical reflected position: P' = P - 2 * dist * normal
        const reflectedPos = mirror.reflectPoint(node.worldPosition);
        if (
          !Number.isFinite(reflectedPos.x) ||
          !Number.isFinite(reflectedPos.y) ||
          !Number.isFinite(reflectedPos.z)
        ) {
          continue;
        }

        const surfacePoint = new THREE.Vector3().lerpVectors(node.worldPosition, reflectedPos, 0.5);

        // Mathematical reflected orientation via Householder matrix
        const normal = plane.normal.clone().normalize();
        const nodeMatrix = new THREE.Matrix4().makeRotationFromQuaternion(node.worldQuaternion);
        const refMatrix = this.computeReflectionMatrix(normal);
        const reflectedRotMatrix = refMatrix.clone().multiply(nodeMatrix).multiply(refMatrix);
        const reflectedQuat = new THREE.Quaternion().setFromRotationMatrix(reflectedRotMatrix);

        if (this.isDuplicateTransform(seenList, reflectedPos, reflectedQuat)) {
          continue;
        }
        seenList.push({ pos: reflectedPos, quat: reflectedQuat });

        const depthDecay = Math.pow(0.65, nextDepth - 1);
        const baseOpacity = isOptical ? 0.70 : 0.45;
        const opacity = Math.max(0.06, baseOpacity * depthDecay);

        const isCube = node.sourceObj.shape === 'cube';
        const ghostGeo = isCube ? this.boxGeo : this.sphereGeo;

        const matKey = `${node.sourceObj.color}_${nextDepth}_${isOptical ? 1 : 0}`;
        let ghostMat = ghostMatCache.get(matKey);
        if (!ghostMat) {
          ghostMat = new THREE.MeshStandardMaterial({
            color: node.sourceObj.color,
            transparent: true,
            opacity,
            roughness: 0.2,
            metalness: 0.15,
            emissive: isOptical ? 0x071e3d : 0x0284c7,
            emissiveIntensity: (isOptical ? 0.25 : 0.18) * depthDecay,
            depthTest: !isOptical,
            stencilWrite: isOptical,
            stencilWriteMask: 0x00,
            stencilRef: 1,
            stencilFunc: isOptical ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc,
            stencilFuncMask: 0xff
          });
          ghostMatCache.set(matKey, ghostMat);
          this.allocatedMaterials.push(ghostMat);
        }

        const ghostMesh = new THREE.Mesh(ghostGeo, ghostMat);
        ghostMesh.position.copy(reflectedPos);
        ghostMesh.quaternion.copy(reflectedQuat);
        ghostMesh.scale.copy(node.sourceObj.scale);
        ghostMesh.renderOrder = isOptical ? 2 : 0;

        const outlineGeo = isCube ? this.boxEdges : this.sphereEdges;
        let outlineMat = outlineMatCache.get(nextDepth);
        if (!outlineMat) {
          outlineMat = new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: Math.max(0.08, (isOptical ? 0.75 : 0.45) * depthDecay),
            depthTest: !isOptical,
            stencilWrite: isOptical,
            stencilWriteMask: 0x00,
            stencilRef: 1,
            stencilFunc: isOptical ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc,
            stencilFuncMask: 0xff
          });
          outlineMatCache.set(nextDepth, outlineMat);
          this.allocatedMaterials.push(outlineMat);
        }

        const ghostOutline = new THREE.LineSegments(outlineGeo, outlineMat);
        ghostOutline.renderOrder = isOptical ? 2 : 0;
        ghostMesh.add(ghostOutline);

        // Ray connecting parent position to mirror surface to reflection
        const rayGeo = new THREE.BufferGeometry().setFromPoints([
          node.worldPosition.clone(),
          surfacePoint,
          reflectedPos
        ]);
        const rayLine = new THREE.Line(rayGeo, this.rayMat);
        rayLine.computeLineDistances();
        rayLine.visible = !isOptical;

        this.group.add(ghostMesh);
        this.group.add(rayLine);

        this.ghosts.push({
          mesh: ghostMesh,
          outline: ghostOutline,
          rayLine
        });

        if (nextDepth < this.maxDepth) {
          queue.push({
            sourceObj: node.sourceObj,
            worldPosition: reflectedPos,
            worldQuaternion: reflectedQuat,
            depth: nextDepth,
            lastMirrorId: mirror.id,
            mirrorPath: [...node.mirrorPath, mirror.id]
          });
        }
      }
    }
  }

  private isDuplicateTransform(
    seenList: SeenTransform[],
    pos: THREE.Vector3,
    quat: THREE.Quaternion
  ): boolean {
    for (const entry of seenList) {
      if (pos.distanceToSquared(entry.pos) < 1e-4 && Math.abs(quat.dot(entry.quat)) > 0.999) {
        return true;
      }
    }
    return false;
  }

  private computeReflectionMatrix(normal: THREE.Vector3): THREE.Matrix4 {
    const nx = normal.x;
    const ny = normal.y;
    const nz = normal.z;

    const m = new THREE.Matrix4();
    m.set(
      1 - 2 * nx * nx, -2 * nx * ny,     -2 * nx * nz,     0,
      -2 * nx * ny,     1 - 2 * ny * ny, -2 * ny * nz,     0,
      -2 * nx * nz,     -2 * ny * nz,     1 - 2 * nz * nz, 0,
      0,                0,                0,                1
    );
    return m;
  }

  private clearGhosts(): void {
    for (const g of this.ghosts) {
      this.group.remove(g.mesh);
      this.group.remove(g.rayLine);
      g.rayLine.geometry.dispose();
    }
    this.ghosts = [];

    for (const mat of this.allocatedMaterials) {
      mat.dispose();
    }
    this.allocatedMaterials = [];
  }

  public dispose(): void {
    for (const unbind of this.unbindEvents) {
      unbind();
    }
    this.unbindEvents.length = 0;

    this.clearGhosts();
    this.boxGeo.dispose();
    this.boxEdges.dispose();
    this.sphereGeo.dispose();
    this.sphereEdges.dispose();
    this.rayMat.dispose();
    this.scene.remove(this.group);
  }
}
