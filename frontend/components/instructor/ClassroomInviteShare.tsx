import React, { useState } from 'react';
import { SITE } from '../../config/site';
import { invitePath, normalizeClassCode } from '../../features/classrooms/invite';
import { Button, Input, Modal, useToast } from '../ui';
import { Copy, Send } from '../ui/icons-compat';

export function ClassroomInviteShare({ code, name }: { code: string; name: string }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const valid = normalizeClassCode(code);
  const url = valid ? SITE.url + invitePath(valid) : '';
  const share = async () => {
    if (!url) return;
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: 'Join ' + name + ' on NeuroClass', text: 'Join my NeuroClass classroom.', url }); return; }
      catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; }
    }
    setOpen(true);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success('Invite link copied.'); }
    catch { toast.error('Select the invite link and copy it manually.'); }
  };
  return <>
    <Button variant="outline" size="sm" iconLeft={<Send size={16} />} disabled={!valid} onClick={() => void share()} aria-label={'Share invite for ' + name}>Share</Button>
    <Modal open={open} onClose={() => setOpen(false)} title={'Share ' + name} description="Anyone with the invite can enter the join flow and must sign in as a student. Share it only with your intended students." footer={<Button iconLeft={<Copy size={16} />} onClick={() => void copy()}>Copy invite link</Button>}>
      <Input aria-label="Classroom invitation link" readOnly value={url} onFocus={e => e.currentTarget.select()} />
    </Modal>
  </>;
}
