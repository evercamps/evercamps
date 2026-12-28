import { Input } from '@components/form/fields/Input';
import axios from 'axios';
import React, { useState } from 'react';
import { toast } from 'react-toastify';

interface DisplayOrderRowProps {
  displayOrder?: number;
  updateApi: string;
}

/**
 * The product's display order (ADR-0017), edited in the grid: saved when the
 * field loses focus or on Enter, only when the number changed.
 */
export default function DisplayOrderRow({
  displayOrder = 10,
  updateApi
}: DisplayOrderRowProps) {
  const [saved, setSaved] = useState(String(displayOrder));
  const [value, setValue] = useState(String(displayOrder));
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) {
      return;
    }
    const typed = value.trim();
    if (typed === saved) {
      setValue(saved);
      setError(undefined);
      return;
    }
    if (!/^[0-9]+$/.test(typed)) {
      setError('A whole number of 0 or more');
      return;
    }
    setSaving(true);
    try {
      await axios.patch(updateApi, { display_order: Number(typed) });
      const normalised = String(Number(typed));
      setSaved(normalised);
      setValue(normalised);
      setError(undefined);
      toast.success('Display order saved');
    } catch (e: any) {
      const message =
        e?.response?.data?.error?.message ?? 'The display order could not be saved';
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <td className="w-28">
      <Input
        inputMode="numeric"
        value={value}
        error={error}
        disabled={saving}
        onChange={(e) => {
          setValue(e.target.value);
          setError(undefined);
        }}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setValue(saved);
            setError(undefined);
          }
        }}
      />
    </td>
  );
}
