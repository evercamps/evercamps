import React from 'react';
import '../Field.scss';

// One radio choice with a rich label (a second line, a link), drawn like the
// shared Radio field: Field.scss hides the bare input and the span after it
// draws the circle (docs/agents/ui.md). For a plain list of text choices
// inside a Form, use Field type="radio".

interface RadioOptionProps {
  checked: boolean;
  onSelect: () => void;
  children: React.ReactNode;
  name?: string;
}

function RadioOption({ checked, onSelect, children, name }: RadioOptionProps) {
  return (
    <label className="flex items-start cursor-pointer mb-2">
      <input type="radio" name={name} checked={checked} onChange={onSelect} />
      {checked ? (
        <span className="radio-checked shrink-0">
          <span />
        </span>
      ) : (
        <span className="radio-unchecked shrink-0" />
      )}
      <span className="pl-4 self-center">{children}</span>
    </label>
  );
}

export { RadioOption };
