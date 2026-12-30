import Error from '@components/form/fields/Error';
import React from 'react';
import '../Field.scss';

interface InputProps {
  name?: string;
  label?: string;
  instruction?: string;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  error?: string;
  value?: string | number;
  ref?: React.Ref<HTMLInputElement>;
  autocomplete?: string;
  autofocus?: boolean;
  dirname?: string;
  disabled?: boolean;
  form?: string;
  maxlength?: number;
  minlength?: number;
  pattern?: string;
  placeholder?: string;
  readonly?: boolean;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  onKeyPress?: React.KeyboardEventHandler<HTMLInputElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  onKeyUp?: React.KeyboardEventHandler<HTMLInputElement>;
  id?: string;
  defaultValue?: string | number;
  enterkeyhint?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
}

const inputProps = (props: InputProps): Record<string, unknown> => {
  const obj: Record<string, unknown> = {};
  [
    'autocomplete', 'autofocus', 'dirname', 'disabled', 'form',
    'maxlength', 'minlength', 'name', 'pattern', 'placeholder',
    'readonly', 'onChange', 'onFocus', 'onBlur', 'onKeyPress',
    'onKeyDown', 'onKeyUp', 'value', 'id', 'defaultValue', 'enterkeyhint', 'inputMode'
  ].forEach((a) => {
    if ((props as Record<string, unknown>)[a] !== undefined) {
      obj[a] = (props as Record<string, unknown>)[a];
    }
  });
  return obj;
};

function Input({ ref, ...props }: InputProps) {
  const { label, instruction, prefix, suffix, error } = props;
  // Without an id of its own the input still gets one, so its label focuses it
  const generatedId = React.useId();
  const id = props.id ?? generatedId;
  return (
    <div className={`form-field-container ${error ? 'has-error' : null}`}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="field-wrapper flex flex-grow">
        {prefix && <div className="field-prefix align-middle">{prefix}</div>}
        <input type="text" {...(inputProps(props) as React.InputHTMLAttributes<HTMLInputElement>)} id={id} ref={ref} />
        <div className="field-border" />
        {suffix && <div className="field-suffix">{suffix}</div>}
      </div>
      {instruction && (
        <div className="field-instruction mt-sm">{instruction}</div>
      )}
      <Error error={error} />
    </div>
  );
}

export { Input };
