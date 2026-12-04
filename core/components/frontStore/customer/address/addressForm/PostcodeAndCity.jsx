import { Field } from '@components/form/Field';
import PropTypes from 'prop-types';
import React from 'react';
import { _ } from '../../../../../lib/locale/translate/_.js';

export function PostcodeAndCity({
  address = {},
  getErrorMessage,
  isFieldRequired
}) {
  return (
    <div className="grid grid-cols-2 gap-4 mt-4">
      <div>
        <Field
          type="text"
          name="address[postcode]"
          value={address?.postcode}
          label={_('Postcode')}
          placeholder={_('Postcode')}
          validationRules={
            isFieldRequired('postcode')
              ? [
                  {
                    rule: 'notEmpty',
                    message: getErrorMessage(
                      'postcode',
                      _('Postcode is required')
                    )
                  }
                ]
              : []
          }
        />
      </div>
      <div>
        <Field
          type="text"
          name="address[city]"
          value={address?.city}
          label={_('City')}
          placeholder={_('City')}
          validationRules={
            isFieldRequired('city')
              ? [
                  {
                    rule: 'notEmpty',
                    message: getErrorMessage('city', _('City is required'))
                  }
                ]
              : []
          }
        />
      </div>
    </div>
  );
}

PostcodeAndCity.propTypes = {
  address: PropTypes.shape({
    postcode: PropTypes.string,
    city: PropTypes.string
  }),
  getErrorMessage: PropTypes.func.isRequired,
  isFieldRequired: PropTypes.func.isRequired
};
