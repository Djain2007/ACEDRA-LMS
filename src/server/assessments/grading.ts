import { gradeCategories, gradeItems, grades, questions } from '@/server/db/schema';

export function gradeQuestionResponse(
  question: typeof questions.$inferSelect,
  response: unknown,
  marksOverride: number | null,
  negativeMarkingEnabled: boolean,
): { isCorrect: boolean | null; marksAwarded: number; needsManualGrading: boolean } {
  const maxMarks = marksOverride ?? Number(question.marks);
  const negMarks = negativeMarkingEnabled ? Number(question.negativeMarks) : 0;
  const cfg = question.configJson;

  switch (question.questionType) {
    case 'mcq':
    case 'true_false': {
      const expected = cfg.correctIndex ?? cfg.correctAnswer;
      const isCorrect = response === expected || String(response) === String(expected);
      return {
        isCorrect,
        marksAwarded: isCorrect ? maxMarks : response !== undefined && response !== null ? -negMarks : 0,
        needsManualGrading: false,
      };
    }
    case 'multi_select': {
      const expected = Array.isArray(cfg.correctIndices) ? [...cfg.correctIndices].sort() : [];
      const given = Array.isArray(response) ? [...response].sort() : [];
      const isCorrect =
        expected.length > 0 &&
        expected.length === given.length &&
        expected.every((v, i) => v === given[i]);
      return {
        isCorrect,
        marksAwarded: isCorrect ? maxMarks : given.length > 0 ? -negMarks : 0,
        needsManualGrading: false,
      };
    }
    case 'short_answer':
    case 'fill_blank': {
      const accepted = Array.isArray(cfg.acceptedAnswers)
        ? cfg.acceptedAnswers.map((a) => String(a).trim().toLowerCase())
        : cfg.correctAnswer !== undefined
          ? [String(cfg.correctAnswer).trim().toLowerCase()]
          : [];
      const given = String(response ?? '').trim().toLowerCase();
      const isCorrect = given.length > 0 && accepted.includes(given);
      return {
        isCorrect,
        marksAwarded: isCorrect ? maxMarks : given.length > 0 ? -negMarks : 0,
        needsManualGrading: false,
      };
    }
    case 'numerical': {
      const target = Number(cfg.correctNumber);
      const tolerance = Number(cfg.tolerance ?? 0);
      const given = Number(response);
      const isCorrect = !Number.isNaN(given) && Math.abs(given - target) <= tolerance;
      return {
        isCorrect,
        marksAwarded: isCorrect ? maxMarks : response !== undefined && response !== '' ? -negMarks : 0,
        needsManualGrading: false,
      };
    }
    case 'ordering': {
      const expected = Array.isArray(cfg.correctOrder) ? cfg.correctOrder : [];
      const given = Array.isArray(response) ? response : [];
      const isCorrect = expected.length > 0 && JSON.stringify(expected) === JSON.stringify(given);
      return { isCorrect, marksAwarded: isCorrect ? maxMarks : -negMarks, needsManualGrading: false };
    }
    case 'matching': {
      const expected = (cfg.correctPairs ?? {}) as Record<string, string>;
      const given = (response ?? {}) as Record<string, string>;
      const keys = Object.keys(expected);
      const isCorrect = keys.length > 0 && keys.every((k) => expected[k] === given[k]);
      return { isCorrect, marksAwarded: isCorrect ? maxMarks : -negMarks, needsManualGrading: false };
    }
    case 'long_answer':
    case 'essay':
    case 'file_response':
    default:
      return { isCorrect: null, marksAwarded: 0, needsManualGrading: true };
  }
}

function mapPercentToLetter(pct: number): string {
  if (pct >= 90) return 'A';
  if (pct >= 80) return 'B';
  if (pct >= 70) return 'C';
  if (pct >= 60) return 'D';
  return 'F';
}

export function computeWeightedCourseGrade(
  categories: Array<typeof gradeCategories.$inferSelect>,
  items: Array<typeof gradeItems.$inferSelect>,
  userGrades: Array<typeof grades.$inferSelect>,
): { percentage: number; letter: string } {
  const gradeMap = new Map(userGrades.map((g) => [g.gradeItemId, Number(g.score)]));

  if (categories.length === 0) {
    let earned = 0;
    let possible = 0;
    for (const item of items) {
      if (!gradeMap.has(item.id)) continue;
      earned += gradeMap.get(item.id)!;
      possible += Number(item.maxPoints);
    }
    const pct = possible > 0 ? Number(((earned / possible) * 100).toFixed(2)) : 0;
    return { percentage: pct, letter: mapPercentToLetter(pct) };
  }

  let weightedSum = 0;
  let activeWeights = 0;

  for (const cat of categories) {
    const catItems = items.filter((i) => i.categoryId === cat.id);
    let earned = 0;
    let possible = 0;
    for (const item of catItems) {
      if (!gradeMap.has(item.id)) continue;
      earned += gradeMap.get(item.id)!;
      possible += Number(item.maxPoints);
    }
    if (possible > 0) {
      const catPct = (earned / possible) * 100;
      const w = Number(cat.weightPercent);
      weightedSum += catPct * w;
      activeWeights += w;
    }
  }

  if (activeWeights === 0) {
    let earned = 0;
    let possible = 0;
    for (const item of items) {
      if (!gradeMap.has(item.id)) continue;
      earned += gradeMap.get(item.id)!;
      possible += Number(item.maxPoints);
    }
    const pct = possible > 0 ? Number(((earned / possible) * 100).toFixed(2)) : 0;
    return { percentage: pct, letter: mapPercentToLetter(pct) };
  }

  const pct = Number((weightedSum / activeWeights).toFixed(2));
  return { percentage: pct, letter: mapPercentToLetter(pct) };
}
