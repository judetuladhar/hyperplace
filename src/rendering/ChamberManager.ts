import * as THREE from 'three';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { Mirror } from '../core/models/Mirror';
import { ReferenceObject } from '../core/models/ReferenceObject';
import { MirrorDisplayMode } from './MirrorView';

export const MIN_REFLECTION_DEPTH = 1;
export const MAX_REFLECTION_DEPTH = 99;
export const MAX_VIRTUAL_GHOSTS = 500;
export type ReflectionDepth = number;
export type GhostAppearance = 'highlighted' | 'normal';

export interface MirrorStencilRefs {
  front: number;
  back?: number;
}

interface CachedMirror {
  faceId: string;
  mirror: Mirror;
  plane: THREE.Plane;
  normal: THREE.Vector3;
  worldVertices: THREE.Vector3[];
  stencilRef: number;
  isBackFace: boolean;
}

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
  lastMirrorEntityId: string | null;
  lastMirrorFaceId: string | null;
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
  private ghostAppearance: GhostAppearance = 'highlighted';
  private maxDepth = 2;
  private ghosts: ChamberGhost[] = [];
  private allocatedMaterials: THREE.Material[] = [];
  private lastBuildCapped = false;
  private rebuildRafId: number | null = null;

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
  private readonly appearanceListeners = new Set<(appearance: GhostAppearance) => void>();
  private readonly unbindEvents: Array<() => void> = [];
  private readonly mirrorStencilRefs = new Map<string, MirrorStencilRefs>();
  private readonly onStencilMapUpdated?: (map: Map<string, MirrorStencilRefs>) => void;

  constructor(
    scene: THREE.Scene,
    workspaceState: WorkspaceState,
    onStencilMapUpdated?: (map: Map<string, MirrorStencilRefs>) => void
  ) {
    this.scene = scene;
    this.workspaceState = workspaceState;
    this.onStencilMapUpdated = onStencilMapUpdated;

    this.group = new THREE.Group();
    this.group.name = 'VirtualChamberGroup';
    this.scene.add(this.group);

    this.bindEvents();
    this.rebuild();
  }

  private bindEvents(): void {
    this.unbindEvents.push(
      this.workspaceState.onEntityAdded(() => this.scheduleRebuild()),
      this.workspaceState.onEntityRemoved(() => this.scheduleRebuild()),
      this.workspaceState.onEntityUpdated(() => this.scheduleRebuild())
    );
  }

  public scheduleRebuild(): void {
    if (this.rebuildRafId !== null) return;
    this.rebuildRafId = requestAnimationFrame(() => {
      this.rebuildRafId = null;
      this.rebuild();
    });
  }

  public setGhostAppearance(appearance: GhostAppearance): void {
    if (this.ghostAppearance === appearance) return;
    this.ghostAppearance = appearance;
    for (const listener of this.appearanceListeners) {
      listener(this.ghostAppearance);
    }
    this.rebuild();
  }

  public getGhostAppearance(): GhostAppearance {
    return this.ghostAppearance;
  }

  public onGhostAppearanceChange(listener: (appearance: GhostAppearance) => void): () => void {
    this.appearanceListeners.add(listener);
    return () => this.appearanceListeners.delete(listener);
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
    if (this.rebuildRafId !== null) {
      cancelAnimationFrame(this.rebuildRafId);
      this.rebuildRafId = null;
    }
    this.lastBuildCapped = false;

    if (this.mode === 'disabled') {
      this.clearGhosts();
      return;
    }

    this.clearGhosts();

    const entities = this.workspaceState.getAllEntities();
    const mirrors = entities.filter((e): e is Mirror => e instanceof Mirror);
    const refObjects = entities.filter((e): e is ReferenceObject => e instanceof ReferenceObject);

    const cachedMirrors: CachedMirror[] = [];
    const cachedMirrorMap = new Map<string, CachedMirror>();
    this.mirrorStencilRefs.clear();
    let nextStencilIndex = 0;
    for (let i = 0; i < mirrors.length; i++) {
      const m = mirrors[i];
      const frontRef = (nextStencilIndex++ % 255) + 1;
      const worldVertices = m.getWorldVertices();
      const plane = m.getPlane();
      const normal = plane.normal.clone().normalize();
      const frontCached: CachedMirror = {
        faceId: m.id,
        mirror: m,
        plane,
        normal,
        worldVertices,
        stencilRef: frontRef,
        isBackFace: false
      };
      cachedMirrors.push(frontCached);
      cachedMirrorMap.set(frontCached.faceId, frontCached);

      if (m.doubleSided) {
        const backRef = (nextStencilIndex++ % 255) + 1;
        const backNormal = normal.clone().negate();
        const backPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(backNormal, worldVertices[0] ?? m.position);
        const backCached: CachedMirror = {
          faceId: `${m.id}:back`,
          mirror: m,
          plane: backPlane,
          normal: backNormal,
          worldVertices,
          stencilRef: backRef,
          isBackFace: true
        };
        cachedMirrors.push(backCached);
        cachedMirrorMap.set(backCached.faceId, backCached);
        this.mirrorStencilRefs.set(m.id, { front: frontRef, back: backRef });
      } else {
        this.mirrorStencilRefs.set(m.id, { front: frontRef });
      }
    }
    this.onStencilMapUpdated?.(this.mirrorStencilRefs);

    if (cachedMirrors.length === 0 || refObjects.length === 0) {
      return;
    }

    const isOptical = this.mode === 'optical';
    const isNormal = this.ghostAppearance === 'normal';
    const queue: ReflectionNode[] = [];
    const seenByKey = new Map<string, SeenTransform[]>();
    const ghostCountBySource = new Map<string, number>();
    const perObjectCap = Math.max(24, Math.floor(MAX_VIRTUAL_GHOSTS / refObjects.length));
    const ghostMatCache = new Map<string, THREE.MeshStandardMaterial>();
    const outlineMatCache = new Map<string, THREE.LineBasicMaterial>();

    // Seed BFS queue with each physical reference primitive
    for (const obj of refObjects) {
      const rootQuat = new THREE.Quaternion().setFromEuler(obj.rotation);
      const rootPos = obj.position.clone();
      ghostCountBySource.set(obj.id, 0);

      if (isOptical) {
        for (const cm of cachedMirrors) {
          seenByKey.set(`${obj.id}_${cm.stencilRef}`, [{ pos: rootPos, quat: rootQuat }]);
        }
      } else {
        seenByKey.set(obj.id, [{ pos: rootPos, quat: rootQuat }]);
      }

      queue.push({
        sourceObj: obj,
        worldPosition: rootPos,
        worldQuaternion: rootQuat,
        depth: 0,
        lastMirrorEntityId: null,
        lastMirrorFaceId: null,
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

      const objGhostCount = ghostCountBySource.get(node.sourceObj.id) ?? 0;
      if (objGhostCount >= perObjectCap) {
        this.lastBuildCapped = true;
        continue;
      }

      const nextDepth = node.depth + 1;

      for (const cm of cachedMirrors) {
        if (this.ghosts.length >= MAX_VIRTUAL_GHOSTS) {
          this.lastBuildCapped = true;
          break;
        }
        if ((ghostCountBySource.get(node.sourceObj.id) ?? 0) >= perObjectCap) {
          this.lastBuildCapped = true;
          break;
        }

        const mirror = cm.mirror;

        // Self-reflection loop prevention: mirror cannot reflect its own direct reflection
        if (mirror.id === node.lastMirrorEntityId) continue;

        // Mutual front-half-space check: prevent multi-bounce across mirrors behind each other
        if (node.lastMirrorFaceId !== null) {
          const lastCached = cachedMirrorMap.get(node.lastMirrorFaceId);
          if (lastCached && !this.areMirrorsMutuallyVisible(lastCached, cm)) {
            continue;
          }
        } else {
          // Direct reflection occlusion: cull only if all sample points on candidate are occluded
          if (this.isMirrorFullyOccludedFromPoint(node.worldPosition, cm, cachedMirrors)) {
            continue;
          }
        }

        const plane = cm.plane;
        const dist = plane.distanceToPoint(node.worldPosition);

        // One-sided validity check: only reflect if point lies on active front reflective face
        if (dist <= 0.01) continue;

        // Mathematical reflected position: P' = P - 2 * dist * normal
        const normal = cm.normal;
        const reflectedPos = node.worldPosition.clone().addScaledVector(normal, -2 * dist);
        if (
          !Number.isFinite(reflectedPos.x) ||
          !Number.isFinite(reflectedPos.y) ||
          !Number.isFinite(reflectedPos.z)
        ) {
          continue;
        }

        const surfacePoint = new THREE.Vector3().lerpVectors(node.worldPosition, reflectedPos, 0.5);

        // Mathematical reflected orientation via Householder matrix
        const nodeMatrix = new THREE.Matrix4().makeRotationFromQuaternion(node.worldQuaternion);
        const refMatrix = this.computeReflectionMatrix(normal);
        const reflectedRotMatrix = refMatrix.clone().multiply(nodeMatrix).multiply(refMatrix);
        const reflectedQuat = new THREE.Quaternion().setFromRotationMatrix(reflectedRotMatrix);

        const stencilRef = cm.stencilRef;
        const dedupKey = isOptical ? `${node.sourceObj.id}_${stencilRef}` : node.sourceObj.id;
        let seenList = seenByKey.get(dedupKey);
        if (!seenList) {
          seenList = [];
          seenByKey.set(dedupKey, seenList);
        }

        if (this.isDuplicateTransform(seenList, reflectedPos, reflectedQuat)) {
          continue;
        }
        seenList.push({ pos: reflectedPos, quat: reflectedQuat });

        const depthDecay = Math.pow(0.65, nextDepth - 1);
        const baseOpacity = isOptical ? 0.70 : 0.45;
        const opacity = isNormal ? (isOptical ? 1.0 : 0.88) : Math.max(0.06, baseOpacity * depthDecay);

        const isCube = node.sourceObj.shape === 'cube';
        const ghostGeo = isCube ? this.boxGeo : this.sphereGeo;

        const matKey = `${node.sourceObj.id}_${nextDepth}_${isOptical ? stencilRef : 0}_${this.ghostAppearance}`;
        let ghostMat = ghostMatCache.get(matKey);
        if (!ghostMat) {
          ghostMat = new THREE.MeshStandardMaterial({
            color: node.sourceObj.color,
            transparent: isNormal ? !isOptical : true,
            opacity,
            roughness: isNormal ? 0.35 : 0.2,
            metalness: isNormal ? 0.1 : 0.15,
            emissive: isNormal ? 0x000000 : isOptical ? 0x071e3d : 0x0284c7,
            emissiveIntensity: isNormal ? 0 : (isOptical ? 0.25 : 0.18) * depthDecay,
            depthTest: !isOptical,
            depthWrite: false,
            stencilWrite: isOptical,
            stencilWriteMask: 0x00,
            stencilRef,
            stencilFunc: isOptical ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc,
            stencilFuncMask: 0xff
          });
          ghostMatCache.set(matKey, ghostMat);
          this.allocatedMaterials.push(ghostMat);
        }

        const ghostRenderOrder = isOptical ? 2 + Math.max(0, 100 - nextDepth) : 1;

        const ghostMesh = new THREE.Mesh(ghostGeo, ghostMat);
        ghostMesh.position.copy(reflectedPos);
        ghostMesh.quaternion.copy(reflectedQuat);
        ghostMesh.scale.copy(node.sourceObj.scale);
        ghostMesh.frustumCulled = false;
        ghostMesh.renderOrder = ghostRenderOrder;

        const outlineGeo = isCube ? this.boxEdges : this.sphereEdges;
        const outlineKey = `${nextDepth}_${isOptical ? stencilRef : 0}`;
        let outlineMat = outlineMatCache.get(outlineKey);
        if (!outlineMat) {
          outlineMat = new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: Math.max(0.08, (isOptical ? 0.75 : 0.45) * depthDecay),
            depthTest: !isOptical,
            depthWrite: false,
            stencilWrite: isOptical,
            stencilWriteMask: 0x00,
            stencilRef,
            stencilFunc: isOptical ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc,
            stencilFuncMask: 0xff
          });
          outlineMatCache.set(outlineKey, outlineMat);
          this.allocatedMaterials.push(outlineMat);
        }

        const ghostOutline = new THREE.LineSegments(outlineGeo, outlineMat);
        ghostOutline.frustumCulled = false;
        ghostOutline.renderOrder = ghostRenderOrder;
        ghostOutline.visible = !isNormal;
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
        ghostCountBySource.set(
          node.sourceObj.id,
          (ghostCountBySource.get(node.sourceObj.id) ?? 0) + 1
        );

        if (nextDepth < this.maxDepth) {
          queue.push({
            sourceObj: node.sourceObj,
            worldPosition: reflectedPos,
            worldQuaternion: reflectedQuat,
            depth: nextDepth,
            lastMirrorEntityId: mirror.id,
            lastMirrorFaceId: cm.faceId,
            mirrorPath: [...node.mirrorPath, cm.faceId]
          });
        }
      }
    }
  }

  private areMirrorsMutuallyVisible(mA: CachedMirror, mB: CachedMirror): boolean {
    const aInFrontOfB = mA.worldVertices.some((v) => mB.plane.distanceToPoint(v) > 1e-4);
    if (!aInFrontOfB) return false;

    const bInFrontOfA = mB.worldVertices.some((v) => mA.plane.distanceToPoint(v) > 1e-4);
    return bInFrontOfA;
  }

  private segmentIntersectsMirrorPolygon(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    occluder: CachedMirror
  ): boolean {
    // Fast plane-side rejection avoids triangle math when both endpoints lie on the same side
    const d0 = occluder.plane.distanceToPoint(p0);
    const d1 = occluder.plane.distanceToPoint(p1);
    if ((d0 > 1e-4 && d1 > 1e-4) || (d0 < -1e-4 && d1 < -1e-4)) {
      return false;
    }

    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 1e-5) return false;

    const ray = new THREE.Ray(p0, dir.divideScalar(len));
    const verts = occluder.worldVertices;
    if (verts.length < 3) return false;

    const target = new THREE.Vector3();
    for (let i = 1; i < verts.length - 1; i++) {
      const hit = ray.intersectTriangle(verts[0], verts[i], verts[i + 1], false, target);
      if (hit) {
        const dist = p0.distanceTo(hit);
        if (dist > 1e-3 && dist < len - 1e-3) {
          return true;
        }
      }
    }
    return false;
  }

  private isMirrorFullyOccludedFromPoint(
    origin: THREE.Vector3,
    candidate: CachedMirror,
    allMirrors: CachedMirror[]
  ): boolean {
    const samples = [candidate.mirror.position, ...candidate.worldVertices];
    for (const pt of samples) {
      let ptOccluded = false;
      for (const other of allMirrors) {
        if (other.isBackFace || other.mirror.id === candidate.mirror.id) continue;
        if (this.segmentIntersectsMirrorPolygon(origin, pt, other)) {
          ptOccluded = true;
          break;
        }
      }
      if (!ptOccluded) {
        return false;
      }
    }
    return true;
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
    if (this.rebuildRafId !== null) {
      cancelAnimationFrame(this.rebuildRafId);
      this.rebuildRafId = null;
    }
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
