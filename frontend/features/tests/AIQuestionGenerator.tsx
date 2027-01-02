import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from '../../components/ui/icons-compat';
import { api } from '../lms/api';
import { QUESTION_TYPE_LABELS, type EditableQuestion } from '../lms/types';
import { Button, ErrorNote, Field, inputClass, Modal } from '../lms/ui';
import { SafetyReportLink } from '../public/SafetyReportLink';
import { deviceDraft, deviceModel, practiceDraft, toDraft, type Draft } from './testDraft';

type Source='device'|'cloud'|'practice';
type Props={subject:string; duration?:number; negativeMarking?:boolean; existing?:string[]; onAdd:(questions:EditableQuestion[])=>void; onClose:()=>void};
const key=(s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase();
const resolved=(q:EditableQuestion)=>q.type!=='mcq'||q.options.filter(o=>o.isCorrect).length===1;

export const AIQuestionGenerator: React.FC<Props> = ({subject,duration=45,negativeMarking,existing=[],onAdd,onClose})=>{
  const [form,setForm]=useState<Draft>({topic:'',subject:subject||'General',difficulty:'Medium',format:'mixed',questionCount:5,
    instructions:'',marks:2,penalty:0,durationMins:Math.max(5,Math.min(300,duration))});
  const patch=(value:Partial<Draft>)=>setForm(f=>({...f,...value}));
  const [source,choose]=useState<Source>('device');
  const [status,setStatus]=useState('Checking this browser…');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [note,setNote]=useState('');
  const [questions,setQuestions]=useState<EditableQuestion[]>([]);
  const [selected,setSelected]=useState(new Set<number>());
  const active=useRef<AbortController|null>(null);
  const offset=useRef(0);
  useEffect(()=>{
    let live=true;
    const model=deviceModel();
    const check=model?model.availability().catch(()=>'unavailable'):Promise.resolve('unavailable');
    void check.then(s=>{if(live)setStatus(s==='available'?'Ready on this device. No cloud request.':s==='downloadable'||s==='downloading'?
      'Chrome needs to download its model. Generate to start or resume the download.':'Unavailable here. Try the free practice builder or a supported Chrome installation.');});
    return ()=>{live=false;active.current?.abort();};
  },[]);
  const generate=async()=>{
    if(active.current)return;
    if(source!=='practice'&&(!form.subject.trim()||form.topic.trim().length<2)){setError('Enter a subject and topic.');return;}
    if(!Number.isInteger(form.questionCount)||form.questionCount<1||form.questionCount>20||!Number.isInteger(form.marks)||form.marks<1||form.marks>25||
       !Number.isFinite(form.penalty)||form.penalty<0||form.penalty>form.marks){setError('Use 1–20 questions, 1–25 whole marks and a penalty no larger than the marks.');return;}
    const controller=new AbortController();
    active.current=controller;setBusy(true);setError('');setNote('Preparing your draft…');
    const seen=new Set([...existing,...questions.map(q=>q.prompt)].map(key));
    let added=0;
    const accept=(raw:unknown)=>{
      if(controller.signal.aborted)return;
      const list=toDraft(raw,form).filter(q=>{
        if(seen.has(key(q.prompt))||added>=form.questionCount)return false;
        seen.add(key(q.prompt));added++;return true;
      });
      setQuestions(before=>[...before,...list]);
      setNote(added+' of '+form.questionCount+' new questions ready for review.');
    };
    try{
      if(source==='device')await deviceDraft(form,controller.signal,accept);
      else if(source==='practice'){accept(practiceDraft(form,offset.current));offset.current+=form.questionCount;}
      else{
        const res=await api.postLegacy<{test:{questions:unknown;model?:string}}>('/api/ai/generate-test',
          {...form,instructions:form.instructions.trim()||undefined,totalMarks:form.marks*form.questionCount},controller.signal);
        accept(res.test.questions);
      }
      if(added<form.questionCount)setNote(added+' added. Duplicate or unusable candidates were skipped.');
    }catch(e){
      setNote(added?added+' completed drafts kept for review.':'');
      setError(controller.signal.aborted?'Generation stopped.':source==='device'?'On-device generation did not complete. Check Chrome model availability or try a smaller batch.':(e as Error).message);
    }finally{setBusy(false);active.current=null;}
  };
  return <Modal title="Generate questions with AI" wide onClose={onClose}>
    <div className="space-y-4">
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Question source" className="col-span-2"><select aria-label="Question source" className={inputClass} value={source}
          onChange={e=>{choose(e.target.value as Source);setError('');setNote('');}}>
          <option value="device">On-device AI · Gemini Nano</option>
          <option value="practice">Practice builder · no AI</option>
          <option value="cloud">School Gemini API · quota applies</option>
        </select></Field>
        <p className="col-span-2 self-end text-xs text-ink-2">{source==='device'?status:source==='practice'?'Free worked problems in mathematics, physics and chemistry. Runs without an AI service.':'Uses your school’s configured API and its billing plan. Send only curriculum content. Keep student information out.'}</p>
        {source!=='practice'&&<>
          <Field label="Topic" className="col-span-2"><input aria-label="Topic" className={inputClass} maxLength={160} placeholder="e.g. Physical optics, interference" value={form.topic} onChange={e=>patch({topic:e.target.value})}/></Field>
          <Field label="Subject"><input className={inputClass} maxLength={120} value={form.subject} onChange={e=>patch({subject:e.target.value})}/></Field>
          <Field label="Difficulty"><select className={inputClass} value={form.difficulty} onChange={e=>patch({difficulty:e.target.value})}>{['Easy','Medium','Hard','Adaptive'].map(x=><option key={x}>{x}</option>)}</select></Field>
          <Field label="Syllabus, notes or preferences" className="col-span-full"><textarea value={form.instructions} maxLength={1000} rows={2} className={inputClass} placeholder="Chapters, concepts to avoid, preferred language or learning objectives" onChange={e=>patch({instructions:e.target.value})}/></Field>
        </>}
        <Field label="Format"><select className={inputClass} value={form.format} onChange={e=>patch({format:e.target.value as Draft['format']})}>
          <option value="mixed">Mixed</option><option value="mcq">MCQ</option><option value="numerical">Numerical</option><option value="short_answer">Short answer</option>
        </select></Field>
        <Field label="Questions"><input className={inputClass} type="number" min={1} max={20} value={form.questionCount} onChange={e=>patch({questionCount:Number(e.target.value)})}/></Field>
        <Field label="Marks each"><input className={inputClass} type="number" min={1} max={25} value={form.marks} onChange={e=>patch({marks:Number(e.target.value)})}/></Field>
        {negativeMarking&&<Field label="Penalty each"><input className={inputClass} type="number" min={0} step={0.25} max={form.marks} value={form.penalty} onChange={e=>patch({penalty:Number(e.target.value)})}/></Field>}
      </fieldset>
      <ErrorNote message={error||null}/>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy} onClick={()=>void generate()} icon={<Sparkles size={14}/>}>{questions.length?'Generate more':'Generate'}</Button>
        {busy&&<Button variant="secondary" onClick={()=>active.current?.abort()}>Stop</Button>}
        <span role="status" className="text-xs text-ink-2">{note}</span>
      </div>
      {questions.length>0&&<>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">Verify each key before adding editable drafts. <SafetyReportLink/>
          <Button size="sm" variant="secondary" onClick={()=>setSelected(new Set(questions.flatMap((q,i)=>resolved(q)?[i]:[])))}>Select resolved</Button>
          <Button size="sm" variant="ghost" onClick={()=>setSelected(new Set())}>Clear selection</Button></div>
        {questions.map((q,i)=><label key={i} className="flex cursor-pointer gap-3 rounded-card border border-line p-3 text-sm">
          <input type="checkbox" className="self-start" checked={selected.has(i)} onChange={()=>setSelected(s=>{const n=new Set(s);n.has(i)?n.delete(i):n.add(i);return n;})}/>
          <span className="min-w-0 break-words"><span className="block text-xs text-ink-2">{QUESTION_TYPE_LABELS[q.type]} · {q.marks} marks</span>
            <strong>{q.prompt}</strong>
            {q.options.map((o,j)=><span key={j} className="block">{String.fromCharCode(65+j)}. {o.text}{o.isCorrect?' ✓':''}</span>)}
            {!resolved(q)&&<span className="block text-warning-ink">Answer key unresolved. Choose the correct option before saving.</span>}
            {q.type!=='mcq'&&<span className="block">Answer {q.numericAnswer??q.acceptedAnswers[0]}</span>}
            {q.explanation&&<span className="mt-1 block text-xs text-ink-2">{q.explanation}</span>}
          </span>
        </label>)}
        <Button disabled={busy||!selected.size} onClick={()=>{onAdd(questions.filter((_,i)=>selected.has(i)));onClose();}}>Add {selected.size} selected</Button>
      </>}
    </div>
  </Modal>;
};
