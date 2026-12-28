import test from 'node:test';
import assert from 'node:assert/strict';
import { generatedOptions } from '../frontend/features/tests/generatedOptions';
test('exact normalized match is the only selected answer',()=>{
 assert.deepEqual(generatedOptions([' 1 ','two'],' TWO '),[{text:'1',isCorrect:false},{text:'two',isCorrect:true}]);
});
test('missing, letter-only, ambiguous and duplicate options do not invent answers',()=>{
 for(const [options,key] of [[['red','blue'],'B'],[['red','RED'],'red'],[['red','blue','blue'],'red'],[['red','blue'],null]] as const)
   assert.equal(generatedOptions(options,key).some(x=>x.isCorrect),false);
});
test('malformed provider data cannot crash candidate conversion',()=>{
 assert.deepEqual(generatedOptions([null,{},4,' ', 'yes','no'], 4),[{text:'yes',isCorrect:false},{text:'no',isCorrect:false}]);
 assert.deepEqual(generatedOptions('invalid','x'),[]);
});
