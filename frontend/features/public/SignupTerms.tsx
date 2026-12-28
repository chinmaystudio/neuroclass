import React from 'react';

/** Separate account terms from device permissions, analytics and parental consent. */
export const SignupTerms: React.FC<{checked: boolean; onChange: (checked:boolean) => void}> = ({checked,onChange}) => {
  const id = React.useId();
  return <div className="rounded-card border border-line p-3 text-support">
    <div className="flex items-start gap-2">
      <input type="checkbox" id={id} checked={checked} onChange={e=>onChange(e.currentTarget.checked)} className="mt-1"/>
      <label htmlFor={id}>I agree to the NeuroClass Terms of Service for my account.</label>
    </div>
    <p className="mt-2"><a className="text-primary underline" href="/terms" target="_blank" rel="noopener noreferrer">Read the Terms of Service</a> and <a className="text-primary underline" href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a> (open in new tabs).</p>
    <p className="mt-2 text-ink-2">This does not grant permission to use your camera or location, or consent to advertising or optional analytics. If you are a minor, check with your school and parent or guardian before proceeding.</p>
  </div>;
};
