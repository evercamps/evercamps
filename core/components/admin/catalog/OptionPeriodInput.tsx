import { DateText } from '@components/form/fields/DateText';
import { Input } from '@components/form/fields/Input';
import React from 'react';
import { parseDateText } from '../../../lib/util/dateText.js';

// Start date / end date / days of a "period" attribute option (e.g. kampweek
// "Week 1 zomer 2026" = 2026-07-06 .. 2026-07-10, 5 days). Dates are typed as
// DD-MM-YYYY, controlled. Shared by the attribute edit page and the fiscal
// attests page (belgian-administration plugin), so dates are entered the same
// way everywhere.

export interface OptionPeriodValue {
  // YYYY-MM-DD or ''; while a date is unfinished or wrong, the text as typed
  // (the server refuses that, so a half-typed date is never saved as empty)
  startDate: string;
  endDate: string;
  dayCount: string; // '' = count the weekdays between the dates
}

interface OptionPeriodInputProps {
  value: OptionPeriodValue;
  onChange: (value: OptionPeriodValue) => void;
  // show "Start date / End date / Days" above the inputs
  showLabels?: boolean;
  // mark empty dates (e.g. a new option, where dates are required)
  required?: boolean;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function parse(date: string): Date | null {
  if (!DATE.test(date)) return null;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(value.getTime()) ? null : value;
}

/** Monday-Friday days between two dates, both included (same rule as the fiscal attests). */
export function weekdaysBetween(startDate: string, endDate: string): number {
  const start = parse(startDate);
  const end = parse(endDate);
  if (!start || !end || end < start) return 0;
  let days = 0;
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const weekday = d.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

/** A camp week runs Monday to Friday: start + 4 days. */
function defaultEndDate(startDate: string): string {
  const start = parse(startDate);
  if (!start) return '';
  start.setUTCDate(start.getUTCDate() + 4);
  return start.toISOString().slice(0, 10);
}

export function OptionPeriodInput({
  value,
  onChange,
  showLabels = true,
  required = false
}: OptionPeriodInputProps) {
  const start = parse(value.startDate);
  const end = parse(value.endDate);
  const invalid = !!start && !!end && end < start;
  const autoDays = start && end && !invalid ? weekdaysBetween(value.startDate, value.endDate) : null;

  const id = React.useId();

  const setStart = (typed: string) => {
    const startDate = parseDateText(typed) ?? typed;
    // Filling in the start of a week proposes its end (Friday); an end that is
    // already set and still after the start is kept, also while typing.
    const keepEnd = !parse(startDate) || (!!end && value.endDate >= startDate);
    onChange({ ...value, startDate, endDate: keepEnd ? value.endDate : defaultEndDate(startDate) });
  };

  const dateError = (date: string) => {
    if (!date) return required ? 'Required' : undefined;
    // 10 characters = a complete DD-MM-YYYY, so it isn't a real date
    return date.length >= 10 && !parse(date) ? 'Not a valid date' : undefined;
  };

  return (
    <div className="grid grid-cols-3 gap-4">
      <div>
        <DateText
          id={`${id}-start`}
          label={showLabels ? 'Start date' : undefined}
          value={value.startDate}
          error={dateError(value.startDate)}
          onChange={setStart}
        />
      </div>
      <div>
        <DateText
          id={`${id}-end`}
          label={showLabels ? 'End date' : undefined}
          value={value.endDate}
          error={invalid ? 'The end date is before the start date.' : dateError(value.endDate)}
          onChange={(typed) => onChange({ ...value, endDate: parseDateText(typed) ?? typed })}
        />
      </div>
      <div>
        <Input
          id={`${id}-days`}
          label={showLabels ? 'Days' : undefined}
          inputMode="numeric"
          placeholder={autoDays ? `Auto (${autoDays})` : 'Auto'}
          value={value.dayCount}
          onChange={(e) => onChange({ ...value, dayCount: e.target.value.replace(/\D/g, '') })}
        />
      </div>
    </div>
  );
}
