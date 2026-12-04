import { Checkbox } from '@components/form/fields/Checkbox';
import { Date } from '@components/form/fields/Date';
import { DateText } from '@components/form/fields/DateText';
import { DateTime } from '@components/form/fields/DateTime';
import { Hidden } from '@components/form/fields/Hidden';
import { Input } from '@components/form/fields/Input';
import { MultiSelect } from '@components/form/fields/MultiSelect';
import { Password } from '@components/form/fields/Password';
import { Radio } from '@components/form/fields/Radio';
import { Select } from '@components/form/fields/Select';
import { TextArea } from '@components/form/fields/Textarea';
import { Toggle } from '@components/form/fields/Toggle';
import { useFormContext } from '@components/form/Form';
import PubSub from 'pubsub-js';
import React from 'react';
import isEqual from 'react-fast-compare';
import './Field.scss';
import { FORM_FIELD_UPDATED } from '../../lib/util/events';
import type { SelectOption, ValidationRule } from '../../types/form';

type FieldType =
  | 'text'
  | 'select'
  | 'multiselect'
  | 'checkbox'
  | 'radio'
  | 'toggle'
  | 'date'
  // a date typed as DD-MM-YYYY (no calendar)
  | 'dateText'
  | 'datetime'
  | 'textarea'
  | 'password'
  | 'hidden';

export interface FieldProps {
  name: string;
  type: FieldType;
  label?: string;
  instruction?: string;
  value?: string | number | boolean | Array<string | number>;
  onChange?: (newValue: unknown, fieldProps?: FieldProps) => void;
  validationRules?: ValidationRule[];
  // shared display props
  placeholder?: string;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  // select / multiselect / radio
  options?: SelectOption[];
  disableDefaultOption?: boolean;
  // checkbox
  isChecked?: boolean;
  // html input attributes forwarded by Input
  id?: string;
  disabled?: boolean;
  readonly?: boolean;
  maxlength?: number;
  minlength?: number;
  pattern?: string;
  autocomplete?: string;
  autofocus?: boolean;
  dirname?: string;
  form?: string;
  defaultValue?: string | number;
  enterkeyhint?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  onKeyPress?: React.KeyboardEventHandler<HTMLInputElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  onKeyUp?: React.KeyboardEventHandler<HTMLInputElement>;
}

const useMemoizeArgs = <T extends unknown[]>(
  args: T,
  equalityFunc: (a: unknown, b: unknown) => boolean
): T => {
  const ref = React.useRef<T | undefined>(undefined);
  const prevArgs = ref.current;
  const argsAreEqual =
    prevArgs !== undefined &&
    args.length === prevArgs.length &&
    args.every((v, i) => equalityFunc(v, prevArgs[i]));

  React.useEffect(() => {
    if (!argsAreEqual) {
      ref.current = args;
    }
  });

  return argsAreEqual ? prevArgs : args;
};

export function Field(props: FieldProps) {
  const { name, validationRules, onChange, type } = props;
  let {value} = props;
  if(value === undefined) {
    value = '';
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const context = useFormContext() as any;
  const [fieldValue, setFieldValue] = React.useState(value ?? '');
  const field = context.fields.find(
    (f: { name: string }) => f.name && f.name === name
  );

  React.useEffect(() => {
    context.addField(name, value, validationRules ?? []);

    return () => {
      context.removeField(name);
    };
  }, [name]);

  React.useEffect(() => {
    setFieldValue(value);
    if (!field) {
      return;
    }
    context.updateField(name, value, validationRules);
  }, useMemoizeArgs([value], isEqual));

  React.useEffect(() => {
    if (field) {
      setFieldValue(field.value);
    }
  }, [field]);

  React.useEffect(() => {
    PubSub.publishSync(FORM_FIELD_UPDATED, { name, value: fieldValue });
  }, [fieldValue]);

  const onChangeFunc = (newValue: unknown) => {
    let fieldVal: unknown;
    if (
      typeof newValue === 'object' &&
      newValue !== null &&
      'target' in newValue
    ) {
      fieldVal = (newValue as React.ChangeEvent<HTMLInputElement>).target.value;
    } else {
      fieldVal = newValue;
    }
    setFieldValue(fieldVal as string | number | boolean);
    context.updateField(name, fieldVal, validationRules);

    if (onChange) {
      onChange.call(window, newValue, props);
    }
  };

  const F = (() => {
    switch (type) {
      case 'text':
        return Input;
      case 'select':
        return Select;
      case 'multiselect':
        return MultiSelect;
      case 'checkbox':
        return Checkbox;
      case 'radio':
        return Radio;
      case 'toggle':
        return Toggle;
      case 'date':
        return Date;
      case 'dateText':
        return DateText;
      case 'datetime':
        return DateTime;
      case 'textarea':
        return TextArea;
      case 'password':
        return Password;
      case 'hidden':
        return Hidden;
      default:
        return Input;
    }
  })();

  return (
    <F
      {...(props as any)}
      onChange={onChangeFunc}
      value={fieldValue}
      error={field ? field.error : undefined}
    />
  );
}
