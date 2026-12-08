import { useFormContext } from '@components/form/Form';
import { Input } from '@components/form/fields/Input';
import { validator } from '@components/form/validator';
import React from 'react';
import { _ } from '@evercamps/evercamps/lib/locale/translate/_';
import {
  NATIONAL_NUMBER_LENGTH,
  NATIONAL_NUMBER_PLACEHOLDER,
  checkNationalNumber,
  compareWithBirthDate,
  isValidNationalNumber,
  maskNationalNumber,
  normaliseNationalNumber
} from '../lib/nationalNumber.js';

// The one national number input of the plugin (#226): the child's national
// number in core's participant field slot (product page, cart edit, admin
// participant page, account page) and the plugin's own inputs (payer at
// checkout, admin customer, account fiscal data, other parent of a split
// attest, admin fiscal attest payers).
//
// - Masked as YY.MM.DD-XXX.CC while typing; paste with or without dots and
//   dashes; backspace/delete over a separator removes the digit next to it.
// - Posts digits only, in a hidden input named `name`; onChange gets the
//   digits too.
// - Always optional (#247): empty is fine, a typed number must be valid. A
//   child or payer without a Belgian national number leaves it empty.
// - Shows why the number is asked under the input (DESCRIPTION), unless the
//   screen gives its own instruction.
// - Live feedback: "11 digits" when leaving an incomplete number, a wrong
//   checksum right away, a check mark when valid, and a warning (never
//   blocking) when it doesn't match the birth date.
// - Inside a core Form it takes part in the Form's validation on submit;
//   outside one it only gives feedback and onChange.
// - A saved number is never sent to the browser in full (#249, ADR-0012):
//   given as `value` masked (85.07.30-***.**), it stays in the input with a
//   check mark and is posted back as it is, which keeps it. The first edit
//   replaces it all: typing starts a new number, Backspace/Delete empties
//   the input, which removes the saved number on save.

const RULE = 'belgianNationalNumber';
let ruleRegistered = false;
function registerRule() {
  if (ruleRegistered) return;
  ruleRegistered = true;
  validator.addRule(
    RULE,
    (value: unknown) => {
      if (isMaskedNationalNumber(value)) return true;
      const digits = normaliseNationalNumber(value);
      return digits === '' || isValidNationalNumber(digits);
    },
    _('This national number is not correct. Check for a typo.')
  );
}

/** Why the number is asked, shown under every national number input. */
export function nationalNumberDescription(): string {
  return _("Only needed for the fiscal attest for childcare costs. Leave it empty if you don't need an attest.");
}

export interface NationalNumberInputProps {
  // The posted name of the digits (left out: nothing is posted)
  name?: string | null;
  label?: string;
  // Digits, a formatted number, or a saved number masked (85.07.30-***.**)
  value?: string | null;
  onChange?: (digits: string) => void;
  disabled?: boolean;
  placeholder?: string;
  // Shown under the input; left out: why the number is asked
  instruction?: string;
  // DD-MM-YYYY or YYYY-MM-DD: warns (never blocks) when the number differs
  birthDate?: string | null;
  // Where the field sits in a narrow cell (admin fiscal attest payers): the
  // check mark only, no label
  compact?: boolean;
}

/** Whether a value is a masked number (85.07.30-***.**), not typed digits. */
export function isMaskedNationalNumber(value: unknown): boolean {
  return typeof value === 'string' && value.includes('*');
}

// A masked number is never taken as typed digits
function digitsOf(value: unknown): string {
  return isMaskedNationalNumber(value) ? '' : normaliseNationalNumber(value).slice(0, NATIONAL_NUMBER_LENGTH);
}

/** Where to put the caret: after `count` digits of the masked text. */
function caretAfterDigits(masked: string, count: number): number {
  if (count <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < masked.length; i += 1) {
    if (/\d/.test(masked[i])) {
      seen += 1;
      if (seen === count) return i + 1;
    }
  }
  return masked.length;
}

/** A birth date as DD-MM-YYYY (stored as YYYY-MM-DD, or already typed so). */
function birthDateText(value: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(value ?? '');
}

/** The text typed or pasted into `before`, giving `after`. */
function insertedText(before: string, after: string): string {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end += 1;
  }
  return after.slice(start, after.length - end);
}

function digitsBefore(text: string, position: number): number {
  return normaliseNationalNumber(text.slice(0, position)).length;
}

function CheckMark() {
  return (
    <span className="text-success" title={_('Valid national number')} aria-label={_('Valid national number')}>
      <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true">
        <path d="m8.315 13.859-3.182-3.417a.506.506 0 0 1 0-.684l.643-.683a.437.437 0 0 1 .642 0l2.22 2.393 4.942-5.327a.436.436 0 0 1 .643 0l.643.684a.504.504 0 0 1 0 .683l-5.91 6.35a.437.437 0 0 1-.642 0" />
      </svg>
    </span>
  );
}

export function NationalNumberInput({
  name = null,
  label,
  value = '',
  onChange,
  disabled = false,
  placeholder = NATIONAL_NUMBER_PLACEHOLDER,
  instruction,
  birthDate = null,
  compact = false
}: NationalNumberInputProps) {
  registerRule();
  // The saved number, masked, while it is left as it is
  const [saved, setSaved] = React.useState<string | null>(() => (isMaskedNationalNumber(value) ? value! : null));
  const inputRef = React.useRef<HTMLInputElement>(null);
  const pendingCaret = React.useRef<number | null>(null);
  const [digits, setDigits] = React.useState(() => digitsOf(value));
  const [left, setLeft] = React.useState(false);
  // Re-render after every keystroke, also when the digits stay the same (a
  // letter typed), so the mask and the caret are put back
  const [, rerender] = React.useReducer((n: number) => n + 1, 0);

  // Follow a value set from outside (e.g. reset, or saved again)
  React.useEffect(() => {
    if (isMaskedNationalNumber(value)) {
      setSaved(value!);
      setDigits('');
      return;
    }
    setSaved(null);
    const outsideDigits = digitsOf(value);
    setDigits((current) => (current === outsideDigits ? current : outsideDigits));
  }, [value]);

  React.useLayoutEffect(() => {
    if (pendingCaret.current !== null && inputRef.current) {
      const position = caretAfterDigits(inputRef.current.value, pendingCaret.current);
      inputRef.current.setSelectionRange(position, position);
      pendingCaret.current = null;
    }
  });

  const update = (next: string, caretDigits: number) => {
    const clean = digitsOf(next);
    pendingCaret.current = Math.min(caretDigits, clean.length);
    setDigits(clean);
    rerender();
    if (clean !== digits) {
      onChange?.(clean);
    }
  };

  // The first edit of a saved number replaces it all
  const leaveSaved = (next: string) => {
    const clean = digitsOf(next);
    setSaved(null);
    pendingCaret.current = clean.length;
    setDigits(clean);
    rerender();
    onChange?.(clean);
  };

  const check = checkNationalNumber(digits);
  const posted = saved ?? digits;

  // Taking part in a core Form's validation (submit), like Field does
  const form = useFormContext() as any;
  const rules = React.useMemo(() => [RULE], []);
  React.useEffect(() => {
    if (!form || !name) return undefined;
    form.addField(name, posted, rules);
    return () => form.removeField(name);
  }, [name, !!form]);
  React.useEffect(() => {
    if (form && name && form.fields.some((f: { name: string }) => f.name === name)) {
      form.updateField(name, posted, rules);
    }
  }, [posted, rules]);
  const formError: string | undefined =
    form && name ? form.fields.find((f: { name: string }) => f.name === name)?.error : undefined;

  // Live feedback
  let message: string | undefined;
  if (!disabled && !saved) {
    if (check.problem === 'checksum') {
      message = _('This national number is not correct. Check for a typo.');
    } else if (check.problem === 'incomplete' && left) {
      message = _('A national number has 11 digits. You entered ${count}.', { count: String(digits.length) });
    }
  }
  const comparison = check.ok ? compareWithBirthDate(digits, birthDate) : 'unknown';
  const warning =
    comparison === 'mismatch' || comparison === 'other_century'
      ? _('This number does not match the date of birth (${date}).', { date: birthDateText(birthDate) })
      : undefined;

  const shownLabel = compact ? undefined : label;

  return (
    <div className={`national-number-input${compact ? '' : ' mb-2'}`}>
      <Input
        ref={inputRef}
        label={shownLabel}
        placeholder={placeholder}
        value={saved ?? maskNationalNumber(digits)}
        disabled={disabled}
        inputMode="numeric"
        autocomplete="off"
        instruction={compact ? undefined : instruction ?? nationalNumberDescription()}
        suffix={saved || check.ok ? <CheckMark /> : undefined}
        error={formError ?? message}
        onFocus={(e) => {
          setLeft(false);
          // A saved number is replaced as a whole: select it all
          if (saved) {
            const input = e.currentTarget;
            setTimeout(() => input.select(), 0);
          }
        }}
        onBlur={() => setLeft(true)}
        onKeyDown={(e) => {
          if (saved) {
            if (e.key === 'Backspace' || e.key === 'Delete') {
              e.preventDefault();
              leaveSaved('');
            }
            return;
          }
          const input = e.currentTarget;
          const start = input.selectionStart ?? 0;
          const end = input.selectionEnd ?? 0;
          if (start !== end) return;
          const text = input.value;
          // Backspace right after a separator, or Delete right before one:
          // remove the digit on the other side of it
          if (e.key === 'Backspace' && start > 0 && /\D/.test(text[start - 1])) {
            e.preventDefault();
            const before = digitsBefore(text, start);
            if (before > 0) {
              update(digits.slice(0, before - 1) + digits.slice(before), before - 1);
            }
          } else if (e.key === 'Delete' && start < text.length && /\D/.test(text[start])) {
            e.preventDefault();
            const before = digitsBefore(text, start);
            update(digits.slice(0, before) + digits.slice(before + 1), before);
          }
        }}
        onChange={(e) => {
          const text = e.target.value;
          if (saved) {
            leaveSaved(insertedText(saved, text));
            return;
          }
          const caret = e.target.selectionStart ?? text.length;
          update(text, digitsBefore(text, caret));
        }}
      />
      {warning && (
        <div className="flex gap-1 text-sm mt-1" role="status">
          <span className="text-warning" aria-hidden="true">
            &#9888;
          </span>
          <span>{warning}</span>
        </div>
      )}
      {name && <input type="hidden" name={name} value={posted} />}
    </div>
  );
}

export default NationalNumberInput;
