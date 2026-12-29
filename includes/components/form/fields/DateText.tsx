import { Input } from '@components/form/fields/Input';
import React from 'react';
import { formatDateText, maskDateText } from '../../../lib/util/dateText.js';

// A date typed as DD-MM-YYYY, with the dashes filled in while typing: no
// calendar to scroll back years in. A stored YYYY-MM-DD value is shown as
// DD-MM-YYYY; the typed text is posted as is and the server turns it into
// YYYY-MM-DD (parseDateText).

interface DateTextProps {
  name?: string;
  // The input's id (default: its name)
  id?: string;
  label?: string;
  instruction?: string;
  error?: string;
  placeholder?: string;
  value?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
}

function DateText({ id, placeholder, value, onChange, ...props }: DateTextProps) {
  return (
    <Input
      {...props}
      id={id ?? props.name}
      placeholder={placeholder || 'DD-MM-YYYY'}
      value={formatDateText(value ?? '')}
      maxlength={10}
      autocomplete="off"
      inputMode="numeric"
      onChange={(e) => onChange?.(maskDateText(e.target.value))}
    />
  );
}

export { DateText };
