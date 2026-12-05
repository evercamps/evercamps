import { Field } from '@components/form/Field';
import PropTypes from 'prop-types';
import React from 'react';
import { _ } from '../../../../../lib/locale/translate/_.js';

export function Province({
  selectedCountry = '',
  selectedProvince = '',
  allowCountries,
  fieldName = 'province'
}) {
  const provinces = selectedCountry
    ? allowCountries.find((c) => c.code === selectedCountry).provinces
    : [];

  if (!provinces.length) {
    return null;
  }

  // Addresses from imports or admin registrations can hold the province as
  // a name ("Antwerpen") or a code without its country ("VAN") instead of
  // the full code ("BE-VAN"): match those too, so the province is prefilled.
  const stored = (selectedProvince || '').trim().toUpperCase();
  const province = stored
    ? provinces.find((p) => p.code.toUpperCase() === stored) ||
      provinces.find(
        (p) =>
          p.code.toUpperCase().endsWith(`-${stored}`) ||
          p.name.toUpperCase() === stored
      )
    : undefined;

  return (
    <div>
      <Field
        type="select"
        value={province?.code}
        name={fieldName}
        label={_('Province')}
        placeholder={_('Province')}
        validationRules={[
          {
            rule: 'notEmpty',
            message: _('Province is required')
          }
        ]}
        options={provinces.map((p) => ({ value: p.code, text: p.name }))}
      />
    </div>
  );
}

Province.propTypes = {
  selectedProvince: PropTypes.string,
  selectedCountry: PropTypes.string,
  allowCountries: PropTypes.arrayOf(
    PropTypes.shape({
      code: PropTypes.string,
      name: PropTypes.string,
      provinces: PropTypes.arrayOf(
        PropTypes.shape({
          code: PropTypes.string,
          name: PropTypes.string
        })
      )
    })
  ).isRequired,
  fieldName: PropTypes.string
};
