import * as THREE from 'three';
import { MirrorConfig } from '../models/Mirror';

export type RadialBundleMode = 'polygon' | 'wedge';
export type RadialBundleFacing = 'inward' | 'outward';

export interface RadialBundleOptions {
  count: number;
  mode?: RadialBundleMode;
  facing?: RadialBundleFacing;
  center?: THREE.Vector3;
  sideLength?: number;
  height?: number;
  angleIntervalDegrees?: number;
  namePrefix?: string;
}

export interface GeneratedMirrorSpec {
  config: Partial<MirrorConfig>;
  index: number;
  centralAngle: number;
}

export class RadialBundleGenerator {
  public static generate(options: RadialBundleOptions): GeneratedMirrorSpec[] {
    const mode = options.mode ?? 'polygon';
    const count = Math.max(mode === 'polygon' ? 3 : 2, Math.floor(options.count));
    const facing = options.facing ?? 'inward';
    const center = options.center ? options.center.clone() : new THREE.Vector3(0, 1, 0);
    const sideLength = options.sideLength ?? 2.0;
    const namePrefix = options.namePrefix ?? 'Bundle Mirror';

    const results: GeneratedMirrorSpec[] = [];

    if (mode === 'polygon') {
      const centralAngle = (2 * Math.PI) / count;
      const apothem = sideLength / (2 * Math.tan(Math.PI / count));

      for (let k = 0; k < count; k++) {
        const phi = k * centralAngle;
        const x = center.x + apothem * Math.sin(phi);
        const y = center.y;
        const z = center.z + apothem * Math.cos(phi);

        const rotY = facing === 'inward' ? phi + Math.PI : phi;

        results.push({
          index: k,
          centralAngle: (phi * 180) / Math.PI,
          config: {
            name: `${namePrefix} ${k + 1}`,
            position: new THREE.Vector3(x, y, z),
            rotation: new THREE.Euler(0, rotY, 0),
            scale: new THREE.Vector3(sideLength / 2.0, 1, 1),
            zeroThickness: true
          }
        });
      }
    } else {
      const stepAngle = options.angleIntervalDegrees !== undefined
        ? (options.angleIntervalDegrees * Math.PI) / 180
        : (2 * Math.PI) / count;

      const halfWidth = sideLength / 2.0;

      for (let k = 0; k < count; k++) {
        const phi = k * stepAngle;
        // Position mirror center offset from hinge axis along the radial angle
        const x = center.x + halfWidth * Math.cos(phi);
        const y = center.y;
        const z = center.z + halfWidth * Math.sin(phi);

        // Rotate plane so its local X axis aligns along the radial ray from axis
        const rotY = -phi;

        results.push({
          index: k,
          centralAngle: (phi * 180) / Math.PI,
          config: {
            name: `${namePrefix} ${k + 1}`,
            position: new THREE.Vector3(x, y, z),
            rotation: new THREE.Euler(0, rotY, 0),
            scale: new THREE.Vector3(sideLength / 2.0, 1, 1),
            zeroThickness: true
          }
        });
      }
    }

    return results;
  }
}

