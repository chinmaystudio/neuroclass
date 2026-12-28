import { describe, expect, it } from 'vitest';
import { validateRubricScores } from '../../lib/rubricValidation';
describe('rubric suggestions', () => {
 const rubric=[{name:'Content',maxMarks:10},{name:'Structure',maxMarks:5}];
 it('calculates finite scores server-side from the original maxima',()=>{
   expect(validateRubricScores(rubric,[{name:'Content',maxMarks:99,scoreObtained:7.5},{name:'Structure',scoreObtained:4}])).toMatchObject({totalScore:11.5,criteriaScores:[{maxMarks:10},{maxMarks:5}]});
 });
 it('rejects duplicate, missing, nonnumeric and over-limit scores',()=>{
   for(const invalid of [
     [{name:'Content',scoreObtained:7.5}],
     [{name:'Content',scoreObtained:7.5},{name:'Content',scoreObtained:4}],
     [{name:'Content',scoreObtained:7.5},{name:'Structure',scoreObtained:6}],
     [{name:'Content',scoreObtained:'7'},{name:'Structure',scoreObtained:4}],
   ]) expect(()=>validateRubricScores(rubric,invalid)).toThrow();
 });
});
