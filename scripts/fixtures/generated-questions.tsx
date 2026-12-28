import React from 'react';
import { createRoot } from 'react-dom/client';
import { api } from '../../frontend/features/lms/api';
import { AIQuestionGenerator } from '../../frontend/features/tests/AIQuestionGenerator';
import { questionProblems } from '../../frontend/features/tests/QuestionEditor';
import type { EditableQuestion } from '../../frontend/features/lms/types';
import '../../frontend/index.css';

// Synthetic local-only fixture; provider and all network calls are replaced.
api.postLegacy = async <T,>(path: string) => {
  if (path !== '/api/ai/generate-test') throw new Error('Unexpected request');
  return {test:{questions:[
    {text:'Match the correct answer',options:['red','blue'],correctAnswer:'BLUE'},
    {text:'Unmatched answer',options:['red','blue'],correctAnswer:'C'},
    {text:'Duplicate answer',options:['red','RED'],correctAnswer:'red'},
    {text:'Malformed choices',options:[null,3,'red','blue'],correctAnswer:'unknown'}
  ]}} as T;
};
function Fixture(){
  const [open,setOpen]=React.useState(true);
  const [added,setAdded]=React.useState<EditableQuestion[]>([]);
  return <main>
    {open && <AIQuestionGenerator subject="Synthetic" onAdd={setAdded} onClose={()=>setOpen(false)}/>}
    <output data-testid="added">{JSON.stringify(added.map(q=>({
      prompt:q.prompt, correct:q.options.filter(o=>o.isCorrect).map(o=>o.text), problems:questionProblems(q)
    })))}</output>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
