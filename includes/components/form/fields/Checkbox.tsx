import Error from '@components/form/fields/Error';
import React from 'react';
import '../Field.scss';

interface CheckboxProps {
  name?: string;
  // The checkbox's id (default: its name); give one when the same name is
  // used more than once on a page, so each label ticks its own box
  id?: string;
  label?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  instruction?: string;
  isChecked?: boolean;
}

function CheckedIcon() {
  return (
    <span className="checkbox-checked">
      <svg viewBox="0 0 20 20" focusable="false" aria-hidden="true">
        <path d="m8.315 13.859-3.182-3.417a.506.506 0 0 1 0-.684l.643-.683a.437.437 0 0 1 .642 0l2.22 2.393 4.942-5.327a.436.436 0 0 1 .643 0l.643.684a.504.504 0 0 1 0 .683l-5.91 6.35a.437.437 0 0 1-.642 0" />
      </svg>
    </span>
  );
}

function UnCheckedIcon() {
  return <span className="checkbox-unchecked" />;
}

function Checkbox({
  name,
  id,
  label = '',
  onChange,
  error,
  instruction = '',
  isChecked = false
}: CheckboxProps) {
  const [_isChecked, setChecked] = React.useState(isChecked);

  const onChangeFunc = (e: React.ChangeEvent<HTMLInputElement>) => {
    setChecked(e.target.checked);
    onChange(e);
  };

  React.useEffect(() => {
    setChecked(!!isChecked);
  }, [isChecked]);

  return (
    <div className={`form-field-container ${error ? 'has-error' : null}`}>
      <div className="field-wrapper radio-field">
        <label htmlFor={id ?? name}>
          <input
            type="checkbox"
            id={id ?? name}
            value={_isChecked ? 1 : 0}
            checked={_isChecked}
            onChange={onChangeFunc}
          />
          {_isChecked === true && <CheckedIcon />}
          {_isChecked === false && <UnCheckedIcon />}
          <span className="pl-2">{label}</span>
          <input type="hidden" name={name} value={_isChecked ? 1 : 0} />
        </label>
      </div>
      {instruction && (
        <div className="field-instruction mt-sm">{instruction}</div>
      )}
      <Error error={error} />
    </div>
  );
}

export { Checkbox };
