import { Injectable } from '@nestjs/common';
import { db, schema } from '../db/client';
import { CBC_BANDS, DEFAULT_SUBJECTS, KCSE_BANDS } from '../common/grading';

type Level = 'PRIMARY' | 'JUNIOR' | 'SECONDARY' | 'MIXED';

/** Class layout a new school starts with (editable afterwards). */
function defaultClasses(level: Level) {
  const grades = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({ name: `Grade ${from + i}`, level: from + i, curriculum: 'CBC' as const }));
  switch (level) {
    case 'PRIMARY': return grades(1, 6);
    case 'JUNIOR': return grades(7, 9);
    case 'MIXED': return grades(1, 9);
    case 'SECONDARY':
    default:
      return [
        ...grades(10, 10), // CBE senior school

        { name: 'Form 3', level: 3, curriculum: 'EIGHT_FOUR_FOUR' as const },
        { name: 'Form 4', level: 4, curriculum: 'EIGHT_FOUR_FOUR' as const },
      ];
  }
}

export function currentTermGuess(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-11
  const number = m < 4 ? 1 : m < 8 ? 2 : 3;
  const ranges: Record<number, [string, string, string | null]> = {
    1: [`${y}-01-06`, `${y}-04-04`, `${y}-04-28`],
    2: [`${y}-04-28`, `${y}-08-01`, `${y}-08-25`],
    3: [`${y}-08-25`, `${y}-10-31`, `${y + 1}-01-05`],
  };
  const [startDate, endDate, nextTermOpens] = ranges[number];
  return { year: y, number, startDate, endDate, nextTermOpens };
}

@Injectable()
export class SetupService {
  /** Seeds a new school with grading scales, a current term, classes, streams and subjects. */
  async bootstrapSchool(schoolId: string, level: Level, streamNames: string[] = ['East', 'West']) {
    await db.insert(schema.gradingScales).values([
      { schoolId, name: 'KCSE 12-point', curriculum: 'EIGHT_FOUR_FOUR', bands: KCSE_BANDS },
      { schoolId, name: 'CBC 8-level', curriculum: 'CBC', bands: CBC_BANDS },
    ]);

    await db.insert(schema.terms).values({ schoolId, ...currentTermGuess(), current: true });

    const cls = await db.insert(schema.classes)
      .values(defaultClasses(level).map((c) => ({ ...c, schoolId })))
      .returning();
    for (const c of cls) {
      await db.insert(schema.streams).values(streamNames.map((name) => ({ schoolId, classId: c.id, name })));
    }

    const curricula = new Set(cls.map((c) => c.curriculum));
    for (const cur of curricula) {
      await db.insert(schema.subjects).values(
        DEFAULT_SUBJECTS[cur].map(([name, code, compulsory]) => ({ schoolId, name, code, compulsory, curriculum: cur })),
      ).onConflictDoNothing();
    }
  }
}
