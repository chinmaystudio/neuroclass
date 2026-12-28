import assert from 'node:assert/strict';
import test from 'node:test';
import { suggestLocalCodingGrade } from '../frontend/features/tests/localCodingGrade';
import type { RunResult, TestCase } from '../frontend/features/lms/types';
const cases: TestCase[] = [
  { input: '1', expectedOutput: 'first\n', weight: 1, isHidden: false },
  { input: '2', expectedOutput: 'hidden secret', weight: 2, isHidden: true },
];
const success = (stdout: string): RunResult => ({ mode: 'custom', run: {
  status: 'ok', stdout, stderr: '', compileOutput: '', exitCode: 0, timeMs: 3, memoryKb: null, truncated: false,
} });
test('weighted grading uses exact server whitespace semantics; hidden expected outputs are never passed to runner', async () => {
  const requests: string[] = [];
  const progress: number[] = [];
  const r = await suggestLocalCodingGrade('javascript', 'code', cases, 10, 3000, undefined,
    (done) => progress.push(done), async (_lang, _src, mode, stdin, suppliedCases) => {
      assert.equal(mode, 'custom'); assert.deepEqual(suppliedCases, []);
      requests.push(stdin);
      return success(stdin === '1' ? 'first \r\n\r\n' : 'wrong');
    });
  assert.equal(r.marks, 3.33); assert.equal(r.passed, 1); assert.equal(r.total, 2);
  assert.deepEqual(requests, ['1', '2']);
  assert.deepEqual(progress, [0, 1, 2]);
  assert.deepEqual(r.results.map(c => c.status), ['passed', 'wrong_output']);
  assert.equal(r.results[1].hidden, true);
  assert.doesNotMatch(JSON.stringify(r), /hidden secret/);
});
test('all cases completing with wrong output may suggest zero', async () => {
  const r = await suggestLocalCodingGrade('python','code',cases,10,3000,undefined,undefined,async()=>success('wrong'));
  assert.equal(r.marks,0);
});
test('runtime, compile, output, memory, internal and time failures are inconclusive, not zero', async () => {
  for (const status of ['runtime_error','compile_error','output_limit','memory_limit','internal_error','time_limit']) {
    const r = await suggestLocalCodingGrade('python','code',cases,10,3000,undefined,undefined,async()=>{
      const response = success('first'); response.run!.status=status; return response;
    });
    assert.equal(r.marks,null); assert.equal(r.results.length,1); assert.ok(r.reason);
  }
});
test('successful status with truncation, nonzero exit or time above question limit is still inconclusive', async()=>{
  for(const patch of [{truncated:true},{exitCode:1},{timeMs:4000}]){
    const r = await suggestLocalCodingGrade('python','code',cases,10,3000,undefined,undefined,async()=>{
      const response=success('first');Object.assign(response.run!,patch);return response;
    });
    assert.equal(r.marks,null);
  }
});
test('invalid config, unsupported language, absent cases or invalid weights fail closed',async()=>{
  let called=0;const execute=async()=>{called++;return success('');};
  await assert.rejects(suggestLocalCodingGrade('cpp','code',cases,10,3000,undefined,undefined,execute));
  await assert.rejects(suggestLocalCodingGrade('python',' ',cases,10,3000,undefined,undefined,execute));
  await assert.rejects(suggestLocalCodingGrade('python','code',[],10,3000,undefined,undefined,execute));
  await assert.rejects(suggestLocalCodingGrade('python','code',[{...cases[0],weight:0}],10,3000,undefined,undefined,execute));
  await assert.rejects(suggestLocalCodingGrade('python','code',cases,Infinity,3000,undefined,undefined,execute));
  assert.equal(called,0);
});
test('unavailable runtime or cancelled diagnostic cannot produce grade',async()=>{
  await assert.rejects(suggestLocalCodingGrade('python','code',cases,10,3000,undefined,undefined,async()=>{throw Error('unavailable');}));
  const controller=new AbortController();let count=0;
  await assert.rejects(suggestLocalCodingGrade('python','code',cases,10,3000,controller.signal,undefined,async()=>{
    count++;controller.abort();return success('first');
  }),{name:'AbortError'});
  assert.equal(count,1);
});
