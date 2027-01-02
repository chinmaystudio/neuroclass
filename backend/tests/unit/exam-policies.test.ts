import { describe,expect,it } from 'vitest';
import { buildAttemptOrder,readConfig,type QuestionRow } from '../../modules/assessments/domain';
import { compareWindows,windowsFor } from '../../modules/assessments/similarity';

describe('Exam policies',()=>{
  it('selects one equivalent variant per slot for every supported width',()=>{
    for(let width=1;width<=5;width++){
      const items=Array.from({length:10*width},(_,i)=>({id:String(i),position:i,type:'mcq',marks:1,negative_marks:0,options:[]} as unknown as QuestionRow));
      const config=readConfig({variantsPerSlot:width,shuffleQuestions:true});
      for(let seed=0;seed<100;seed++){
        const chosen=buildAttemptOrder(items,config,String(seed));
        expect(chosen.questionOrder).toHaveLength(10);
        expect(new Set(chosen.questionOrder.map(x=>Math.floor(Number(x)/width))).size).toBe(10);
        expect(buildAttemptOrder(items,config,String(seed))).toEqual(chosen);
      }
      if(width>1){
        items[1].marks=2;
        expect(()=>buildAttemptOrder(items,config,'mismatch')).toThrow();
      }
    }
  });
  it('handles renaming, short answers and starter exclusions',()=>{
    const code='def f(items):\n  total = 0\n  for value in items:\n    if value > 0:\n      total = total + value * value\n    else:\n      total = total - value\n  return total / len(items)\nprint(f([1, 2, 3]))';
    const a=windowsFor(code,'python'),b=windowsFor(code.replaceAll('total','result'),'python');
    expect(compareWindows(a,b)?.score).toBe(100);
    expect(compareWindows(a,windowsFor('print(1)','python'))).toBeNull();
    for(const key of a.keys())b.delete(key);
    expect(compareWindows(a,b)).toBeNull();
  });
});
