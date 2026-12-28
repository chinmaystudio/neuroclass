import React from 'react';
import { createRoot } from 'react-dom/client';
import { Modal } from '../../frontend/components/ui/Overlay';
import { Button } from '../../frontend/components/ui/Button';
import '../../frontend/index.css';
import { SafetyReportLink } from '../../frontend/features/public/SafetyReportLink';

// Synthetic local-only fixture. Not used or routed by the production app.
function DialogFixture() {
  const [outer, setOuter] = React.useState(false);
  const [inner, setInner] = React.useState(false);
  const [locked, setLocked] = React.useState(false);
  return <main id="main-content" tabIndex={-1}>
    <Button onClick={() => setOuter(true)}>Open parent</Button><SafetyReportLink />
    <Modal open={outer} title="Parent" onClose={() => setOuter(false)}>
      <Button onClick={() => setInner(true)}>Open child</Button>
      <Button onClick={() => setLocked(true)}>Open locked</Button>
    </Modal>
    <Modal open={inner} title="Child" onClose={() => setInner(false)}>
      <Button onClick={() => setOuter(false)}>Remove parent</Button>
    </Modal>
    <Modal open={locked} title="Locked" dismissible={false} onClose={() => setLocked(false)}>
      <Button onClick={() => setLocked(false)}>Finish locked</Button>
    </Modal>
  </main>;
}
document.body.style.overflow = 'scroll';
createRoot(document.getElementById('root')!).render(<React.StrictMode><DialogFixture /></React.StrictMode>);
