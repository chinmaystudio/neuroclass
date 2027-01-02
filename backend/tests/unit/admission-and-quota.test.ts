import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateMaterial } from '../../lib/validateMaterial';
import { __setDbForTests, type AuthedUser } from '../../modules/core/http';
import { __setProviderForTests, type ExecutionResult } from '../../modules/coding/executor';
import { runCode } from '../../modules/coding/service';

const { access } = vi.hoisted(() => ({ access: vi.fn() }));
vi.mock('../../modules/core/access', () => ({ resolveClassroomAccess: access }));
describe('material admission', () => {
  it.each([['book.pdf','application/pdf','wrong'], ['text.txt','text/plain','a\0b'],
    ['data.json','application/json','{broken'], ['fake.pdf','text/plain','text'],
    ['sample.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document','PK']])('refuses inconsistent %s',(file,mime,data)=>{
    expect(()=>validateMaterial(file,mime,Buffer.from(data))).toThrow(/unsafe/);
  });
  it('accepts UTF-8 classroom text and a PDF signature with terminating marker',()=>{
    expect(()=>validateMaterial('lecture.txt','text/plain',Buffer.from('Hello class'))).not.toThrow();
    expect(()=>validateMaterial('lecture.pdf','application/pdf',Buffer.from('%PDF-1.7\n%%EOF\n'))).not.toThrow();
  });
  it('rejects malformed UTF-8 and over-limit text rather than silently truncating',()=>{
    expect(()=>validateMaterial('lecture.txt','text/plain',Buffer.from([0xc3,0x28]))).toThrow(/unsafe/);
    expect(()=>validateMaterial('lecture.txt','text/plain',Buffer.alloc(2_000_001,65))).toThrow(/unsafe/);
  });
});

describe('interactive coding shared quota',()=>{
  const UID='11111111-1111-4111-8111-111111111111';
  const ASSIGN='22222222-2222-4222-8222-222222222222';
  const CLASS='33333333-3333-4333-8333-333333333333';
  const execute=vi.fn(async ():Promise<ExecutionResult>=>({
    status:'ok', stdout:'result', stderr:'', compileOutput:'', exitCode:0, timeMs:1, memoryKb:1,truncated:false,
  }));
  const rpc=vi.fn();
  const insert=vi.fn(async()=>({error:null}));
  const user={id:UID,email:null,user:{}} as AuthedUser;
  const input={contextType:'assignment',contextId:ASSIGN,language:'python',source:'print(1)',mode:'custom'};
  beforeEach(()=>{
    vi.clearAllMocks();
    vi.stubEnv('CODE_RUNNER_HOURLY_LIMIT','5');
    vi.stubEnv('CODE_RUNNER_LANGUAGES','python');
    rpc.mockResolvedValue({data:true,error:null});
    access.mockResolvedValue({role:'student'});
    __setProviderForTests({name:'fixture',execute});
    const from=(table:string)=>{
      const query={select:()=>query,eq:()=>query,order:()=>query,insert,
        maybeSingle:async()=>({data:table==='assignments'?{id:ASSIGN,classroom_id:CLASS,assignment_type:'coding',status:'published',coding:{languages:['python']}}:null,error:null}),
        then:(ok:(v:unknown)=>void)=>ok({data:[],error:null}),
      };
      return query;
    };
    __setDbForTests({from,rpc} as any);
  });
  afterEach(()=>{__setDbForTests(null);__setProviderForTests(null);vi.unstubAllEnvs();});
  it('reserves quota before external execution',async()=>{
    const result=await runCode(user,input);
    expect(result.mode).toBe('custom');
    expect(rpc).toHaveBeenCalledWith('nc_rate_limit_hit',{p_bucket:'interactive_code',p_subject:UID,p_window_seconds:3600,p_max:5});
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(execute.mock.invocationCallOrder[0]);
    expect(insert).toHaveBeenCalledOnce();
  });
  it('never dispatches when quota is exhausted',async()=>{
    rpc.mockResolvedValueOnce({data:false,error:null});
    await expect(runCode(user,input)).rejects.toMatchObject({status:429});
    expect(execute).not.toHaveBeenCalled();
  });
  it('never dispatches when the limiter is unavailable',async()=>{
    rpc.mockResolvedValueOnce({data:null,error:{code:'fixture'}});
    await expect(runCode(user,input)).rejects.toMatchObject({status:500});
    expect(execute).not.toHaveBeenCalled();
  });
});
