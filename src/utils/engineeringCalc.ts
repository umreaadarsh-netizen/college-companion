import { det, inv, trace, transpose } from 'mathjs';

export type MatrixOp = 'det' | 'inv' | 'transpose' | 'trace';

export type MatrixResult =
  | { kind: 'scalar'; label: string; value: string }
  | { kind: 'matrix'; label: string; rows: string[][] }
  | { kind: 'error'; message: string };

function fmtNum(n: number): string {
  if (!isFinite(n)) return 'NaN';
  if (Math.abs(n) < 1e-10) return '0';
  const rounded = parseFloat(n.toPrecision(6));
  return String(rounded);
}

export function computeMatrixOp(grid: string[][], op: MatrixOp): MatrixResult {
  const n = grid.length;
  const nums: number[][] = [];
  for (let r = 0; r < n; r++) {
    const row: number[] = [];
    for (let c = 0; c < n; c++) {
      const raw = (grid[r]?.[c] ?? '').trim();
      const val = raw === '' ? 0 : Number(raw);
      if (!isFinite(val)) return { kind: 'error', message: `Invalid number at row ${r + 1}, col ${c + 1}.` };
      row.push(val);
    }
    nums.push(row);
  }

  try {
    if (op === 'det') {
      const d = Number(det(nums));
      return { kind: 'scalar', label: 'Determinant |A|', value: fmtNum(d) };
    }
    if (op === 'trace') {
      const t = Number(trace(nums));
      return { kind: 'scalar', label: 'Trace tr(A)', value: fmtNum(t) };
    }
    if (op === 'transpose') {
      const tr = transpose(nums) as number[][];
      return { kind: 'matrix', label: 'Transpose Aᵀ', rows: tr.map((row) => row.map(fmtNum)) };
    }
    if (op === 'inv') {
      const d = Number(det(nums));
      if (Math.abs(d) < 1e-10) {
        return { kind: 'error', message: 'Matrix is singular (|A| = 0), so inverse A⁻¹ does not exist.' };
      }
      const inverse = inv(nums) as number[][];
      return { kind: 'matrix', label: 'Inverse A⁻¹', rows: inverse.map((row) => row.map(fmtNum)) };
    }
    return { kind: 'error', message: 'Unknown operation.' };
  } catch (e: any) {
    return { kind: 'error', message: e && e.message ? String(e.message) : 'Matrix calculation failed.' };
  }
}

export type UnitDef = { id: string; factor: number };
export type UnitCategory = { id: string; label: string; units: UnitDef[] };

export const UNIT_CATEGORIES: UnitCategory[] = [
  {
    id: 'force',
    label: 'Force',
    units: [
      { id: 'N', factor: 1 },
      { id: 'kN', factor: 1000 },
      { id: 'lbf', factor: 4.448221615 },
      { id: 'dyne', factor: 1e-5 },
    ],
  },
  {
    id: 'pressure',
    label: 'Pressure',
    units: [
      { id: 'Pa', factor: 1 },
      { id: 'kPa', factor: 1000 },
      { id: 'MPa', factor: 1e6 },
      { id: 'bar', factor: 1e5 },
      { id: 'atm', factor: 101325 },
      { id: 'psi', factor: 6894.75729 },
    ],
  },
  {
    id: 'energy',
    label: 'Energy',
    units: [
      { id: 'J', factor: 1 },
      { id: 'kJ', factor: 1000 },
      { id: 'cal', factor: 4.184 },
      { id: 'kcal', factor: 4184 },
      { id: 'kWh', factor: 3.6e6 },
      { id: 'eV', factor: 1.602176634e-19 },
    ],
  },
  {
    id: 'power',
    label: 'Power',
    units: [
      { id: 'W', factor: 1 },
      { id: 'kW', factor: 1000 },
      { id: 'MW', factor: 1e6 },
      { id: 'hp', factor: 745.699872 },
    ],
  },
  {
    id: 'temp',
    label: 'Temp',
    units: [
      { id: '°C', factor: 1 },
      { id: '°F', factor: 1 },
      { id: 'K', factor: 1 },
    ],
  },
  {
    id: 'length',
    label: 'Length',
    units: [
      { id: 'mm', factor: 0.001 },
      { id: 'cm', factor: 0.01 },
      { id: 'm', factor: 1 },
      { id: 'km', factor: 1000 },
      { id: 'in', factor: 0.0254 },
      { id: 'ft', factor: 0.3048 },
    ],
  },
  {
    id: 'angle',
    label: 'Angle',
    units: [
      { id: 'deg', factor: Math.PI / 180 },
      { id: 'rad', factor: 1 },
      { id: 'grad', factor: Math.PI / 200 },
    ],
  },
];

export function convertUnit(categoryId: string, value: number, fromId: string, toId: string): number {
  if (!isFinite(value)) return NaN;
  if (fromId === toId) return value;

  if (categoryId === 'temp') {
    let celsius = value;
    if (fromId === '°F') celsius = ((value - 32) * 5) / 9;
    else if (fromId === 'K') celsius = value - 273.15;

    if (toId === '°C') return celsius;
    if (toId === '°F') return (celsius * 9) / 5 + 32;
    if (toId === 'K') return celsius + 273.15;
    return NaN;
  }

  const cat = UNIT_CATEGORIES.find((c) => c.id === categoryId);
  const fromDef = cat?.units.find((u) => u.id === fromId);
  const toDef = cat?.units.find((u) => u.id === toId);
  if (!fromDef || !toDef) return NaN;
  return (value * fromDef.factor) / toDef.factor;
}

export function formatConverted(v: number): string {
  if (!isFinite(v)) return '--';
  if (v === 0) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e7 || abs < 1e-4) return v.toExponential(4);
  return String(parseFloat(v.toPrecision(7)));
}
