import type { GradeBand } from '../db/schema';

/** KCSE-style 12-point scale (8-4-4 / senior secondary). */
export const KCSE_BANDS: GradeBand[] = [
  { min: 80, max: 100, grade: 'A', points: 12, remark: 'Excellent' },
  { min: 75, max: 79.99, grade: 'A-', points: 11, remark: 'Very good' },
  { min: 70, max: 74.99, grade: 'B+', points: 10, remark: 'Good' },
  { min: 65, max: 69.99, grade: 'B', points: 9, remark: 'Good' },
  { min: 60, max: 64.99, grade: 'B-', points: 8, remark: 'Fairly good' },
  { min: 55, max: 59.99, grade: 'C+', points: 7, remark: 'Above average' },
  { min: 50, max: 54.99, grade: 'C', points: 6, remark: 'Average' },
  { min: 45, max: 49.99, grade: 'C-', points: 5, remark: 'Below average' },
  { min: 40, max: 44.99, grade: 'D+', points: 4, remark: 'Weak' },
  { min: 35, max: 39.99, grade: 'D', points: 3, remark: 'Weak' },
  { min: 30, max: 34.99, grade: 'D-', points: 2, remark: 'Very weak' },
  { min: 0, max: 29.99, grade: 'E', points: 1, remark: 'Poor' },
];

/** CBC / CBE 8-level performance scale. */
export const CBC_BANDS: GradeBand[] = [
  { min: 90, max: 100, grade: 'EE1', points: 8, remark: 'Exceeding expectations' },
  { min: 75, max: 89.99, grade: 'EE2', points: 7, remark: 'Exceeding expectations' },
  { min: 58, max: 74.99, grade: 'ME1', points: 6, remark: 'Meeting expectations' },
  { min: 41, max: 57.99, grade: 'ME2', points: 5, remark: 'Meeting expectations' },
  { min: 31, max: 40.99, grade: 'AE1', points: 4, remark: 'Approaching expectations' },
  { min: 21, max: 30.99, grade: 'AE2', points: 3, remark: 'Approaching expectations' },
  { min: 11, max: 20.99, grade: 'BE1', points: 2, remark: 'Below expectations' },
  { min: 0, max: 10.99, grade: 'BE2', points: 1, remark: 'Below expectations' },
];

export const CBC_LEVELS = CBC_BANDS.map((b) => ({ level: b.grade, points: b.points, remark: b.remark }));

export function gradeFor(percent: number, bands: GradeBand[]): GradeBand {
  const p = Math.max(0, Math.min(100, percent));
  return bands.find((b) => p >= b.min && p <= b.max) ?? bands[bands.length - 1];
}

/** Convert average points back to a grade (e.g. 8.4 → B-). */
export function gradeForPoints(points: number, bands: GradeBand[]): GradeBand {
  const rounded = Math.round(points);
  const sorted = [...bands].sort((a, b) => b.points - a.points);
  return sorted.find((b) => b.points <= rounded) ?? sorted[sorted.length - 1];
}

/** KCSE mean uses best 7 subjects when a student has 7+; otherwise all. */
export function meanPoints(points: number[], best = 7): number {
  if (!points.length) return 0;
  const sorted = [...points].sort((a, b) => b - a);
  const used = sorted.length >= best ? sorted.slice(0, best) : sorted;
  return round(used.reduce((s, p) => s + p, 0) / used.length, 3);
}

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Dense ranking with ties: [90, 80, 80, 70] → [1, 2, 2, 4]. */
export function rank<T>(items: T[], value: (t: T) => number): Map<T, number> {
  const sorted = [...items].sort((a, b) => value(b) - value(a));
  const out = new Map<T, number>();
  sorted.forEach((t, i) => {
    const prev = sorted[i - 1];
    out.set(t, i > 0 && value(prev) === value(t) ? out.get(prev)! : i + 1);
  });
  return out;
}

export const DEFAULT_SUBJECTS = {
  EIGHT_FOUR_FOUR: [
    ['English', 'ENG', true], ['Kiswahili', 'KIS', true], ['Mathematics', 'MAT', true],
    ['Biology', 'BIO', false], ['Chemistry', 'CHE', false], ['Physics', 'PHY', false],
    ['History & Government', 'HIS', false], ['Geography', 'GEO', false], ['CRE', 'CRE', false],
    ['Business Studies', 'BST', false], ['Agriculture', 'AGR', false], ['Computer Studies', 'COM', false],
  ],
  CBC: [
    ['English', 'ENG', true], ['Kiswahili', 'KIS', true], ['Mathematics', 'MAT', true],
    ['Integrated Science', 'ISC', true], ['Pre-Technical Studies', 'PTS', true], ['Social Studies', 'SST', true],
    ['Agriculture & Nutrition', 'AGN', true], ['Creative Arts & Sports', 'CAS', true], ['Religious Education', 'RE', true],
  ],
} as const;
