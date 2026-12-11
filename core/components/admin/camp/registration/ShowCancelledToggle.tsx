import { Toggle } from '@components/form/fields/Toggle';
import React from 'react';

// "Show cancelled" on the registrations overview and the participant page:
// the shared Toggle with its text on the right. Off = only registrations that
// hold a place (GLOSSARY: Cancelled registration).
export function ShowCancelledToggle({
  name,
  checked,
  onChange
}: {
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      <Toggle name={name} value={checked} onChange={(value) => onChange(!!value)} />
      <span>Show cancelled</span>
    </div>
  );
}
