export type RubricCriterion = { name: string; maxMarks: number };
export function validateRubricScores(rubric: RubricCriterion[], scores: unknown) {
  const expected = new Map(rubric.map(item => [item.name, item.maxMarks]));
  if (!rubric.length || expected.size !== rubric.length || !Array.isArray(scores) || scores.length !== rubric.length) throw new Error('Invalid or incomplete rubric scores');
  const seen = new Set<string>();
  const criteriaScores = scores.map(item => {
    const max = expected.get(item?.name);
    if (max === undefined || seen.has(item.name) || !Number.isFinite(item.scoreObtained) || item.scoreObtained < 0 || item.scoreObtained > max) throw new Error('Invalid rubric criterion score');
    seen.add(item.name);
    return { name:item.name, maxMarks:max, scoreObtained:item.scoreObtained as number, justification:typeof item.justification === 'string' ? item.justification.slice(0,2000) : '' };
  });
  return { criteriaScores, totalScore: criteriaScores.reduce((sum,item)=>sum+item.scoreObtained,0) };
}
