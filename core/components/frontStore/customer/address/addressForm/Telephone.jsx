import { Field } from '@components/form/Field';
import PropTypes from 'prop-types';
import React from 'react';
import { _ } from '../../../../../lib/locale/translate/_.js';

// The customer's phone number lives on their address (#222): the organiser
// uses it to reach the parent, so the form says why it is asked.
export function Telephone({ address = {}, getErrorMessage, isFieldRequired }) {
  return (
    <div className="mt-4">
      <Field
        type="text"
        name="address[telephone]"
        value={address?.telephone}
        autocomplete="tel"
        label={_('Phone number')}
        placeholder={_('Phone number')}
        instruction={_(
          'We only use your phone number to reach you about your registration, for example if something urgent comes up during the camp.'
        )}
        validationRules={
          isFieldRequired('telephone')
            ? [
                {
                  rule: 'notEmpty',
                  message: getErrorMessage(
                    'telephone',
                    _('Phone number is required')
                  )
                }
              ]
            : []
        }
      />
    </div>
  );
}

Telephone.propTypes = {
  address: PropTypes.shape({
    telephone: PropTypes.string
  }),
  getErrorMessage: PropTypes.func.isRequired,
  isFieldRequired: PropTypes.func.isRequired
};
