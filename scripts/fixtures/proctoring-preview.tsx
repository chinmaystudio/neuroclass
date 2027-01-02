import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ProctoringSystem } from '../../frontend/components/ai/ProctoringSystem';
import { FeedbackProvider } from '../../frontend/components/ui';
import { LocalMLService } from '../../frontend/services/ml/LocalMLService';
import { CameraService } from '../../frontend/services/ml/CameraService';
import '../../frontend/index.css';

const calls = { models: 0, cameras: 0, stopped: 0 };
const counter = () => document.getElementById('preview-calls')!.textContent = JSON.stringify(calls);
LocalMLService.loadModels = async () => {
  calls.models++;
  counter();
  if (calls.models === 1) throw new Error('Synthetic offline model failure');
};
CameraService.startCamera = async () => {
  calls.cameras++;
  counter();
  return new MediaStream(); // no physical device is accessed
};
CameraService.stopCamera = (stream) => {
  if (stream) {
    calls.stopped++;
    counter();
  }
};
LocalMLService.detectMalpractice = async () => ({ isMalpractice: false, reason: 'None', type: 'NONE', confidence: 0 });
function Fixture(){
  const [open,setOpen] = React.useState(true);
  return <MemoryRouter><FeedbackProvider>
    <button onClick={()=>setOpen(false)}>Unmount preview</button>
    <output id="preview-calls">{JSON.stringify(calls)}</output>
    {open && <ProctoringSystem/>}
  </FeedbackProvider></MemoryRouter>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);