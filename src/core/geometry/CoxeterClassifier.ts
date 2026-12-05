export interface CoxeterClassification {
  isFinite: boolean;
  symbol: string;
  name: string;
  chamberCount: number | null;
  reason: string;
}

/**
 * Classifies a 2-mirror dihedral wedge by checking whether its dihedral angle
 * is an integer submultiple of 180 degrees within `toleranceDeg`.
 */
export function classifyWedge(angleDeg: number, toleranceDeg = 0.5): CoxeterClassification {
  if (!Number.isFinite(angleDeg) || angleDeg <= 0) {
    return {
      isFinite: false,
      symbol: 'Invalid',
      name: 'Infinite',
      chamberCount: null,
      reason: 'Angle must be positive'
    };
  }

  const m = Math.round(180 / angleDeg);
  if (m >= 2 && Math.abs(angleDeg - 180 / m) <= toleranceDeg) {
    return {
      isFinite: true,
      symbol: `I2(${m})`,
      name: 'Dihedral',
      chamberCount: 2 * m,
      reason: `Exact submultiple 180 / ${m} deg`
    };
  }

  return {
    isFinite: false,
    symbol: 'Non-closing',
    name: 'Infinite',
    chamberCount: null,
    reason: 'Non-submultiple angle produces overlapping or infinite chambers'
  };
}

/**
 * Classifies an equilateral 3-mirror corner parameterized by a single symmetric
 * dihedral angle `angleDeg` between all three mirror pairs.
 */
export function classifyCorner(angleDeg: number, toleranceDeg = 0.5): CoxeterClassification {
  if (!Number.isFinite(angleDeg) || angleDeg <= 0) {
    return {
      isFinite: false,
      symbol: 'Invalid',
      name: 'Infinite',
      chamberCount: null,
      reason: 'Angle must be positive'
    };
  }

  if (Math.abs(angleDeg - 90) <= toleranceDeg) {
    return {
      isFinite: true,
      symbol: 'A1^3',
      name: 'Orthogonal (2,2,2)',
      chamberCount: 8,
      reason: 'Exact 90 deg orthogonal octant'
    };
  }

  if (angleDeg <= 60 + toleranceDeg) {
    return {
      isFinite: false,
      symbol: '(3,3,3)',
      name: 'Affine Limit',
      chamberCount: null,
      reason: '60 deg is the Euclidean prism limit (det(G) = 0)'
    };
  }

  return {
    isFinite: false,
    symbol: 'Non-closing',
    name: 'Infinite',
    chamberCount: null,
    reason: 'Equilateral 3-mirror corner closes only at 90 deg'
  };
}
