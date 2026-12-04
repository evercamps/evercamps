import Area from '@components/Area';
import { Field } from '@components/form/Field';
import { PostcodeAndCity } from '@components/frontStore/customer/address/addressForm/PostcodeAndCity';
import { ProvinceAndCountry } from '@components/frontStore/customer/address/addressForm/ProvinceAndCountry';
import { Telephone } from '@components/frontStore/customer/address/addressForm/Telephone';
import PropTypes from 'prop-types';
import React from 'react';
import { _ } from '../../../../../lib/locale/translate/_.js';

function isFieldRequired(schema, fieldName) {
  if (schema && Array.isArray(schema.required)) {
    return schema.required.includes(fieldName);
  }

  return false;
}

function getErrorMessage(schema, fieldName, defaultMessage) {
  if (schema && schema.errorMessage) {
    if (schema.errorMessage[fieldName]) {
      return schema.errorMessage[fieldName];
    } else {
      return defaultMessage;
    }
  } else {
    return defaultMessage;
  }
}

export function CustomerAddressForm({
  allowCountries,
  address = {},
  formId = 'customerAddressForm',
  areaId = 'customerAddressForm',
  customerAddressSchema
}) {
  const [selectedCountry, setSelectedCountry] = React.useState(() => {
    const country = address?.country?.code;
    if (!country || !allowCountries.find((c) => c.code === country)) {
      return null;
    } else {
      return country;
    }
  });

  // Set country again when address changes
  React.useEffect(() => {
    setSelectedCountry(address?.country?.code);
  }, [address]);

  return (
    <Area
      id={areaId}
      coreComponents={[
        // Full name / Address / Postcode | City / Province | Country /
        // Phone number (#222)
        {
          component: { default: Field },
          props: {
            type: 'text',
            name: 'address[full_name]',
            value: address?.fullName,
            label: _('Full name'),
            placeholder: _('Full name'),
            validationRules: isFieldRequired(customerAddressSchema, 'full_name')
              ? [
                  {
                    rule: 'notEmpty',
                    message: getErrorMessage(
                      customerAddressSchema,
                      'full_name',
                      _('Full name is required')
                    )
                  }
                ]
              : []
          },
          sortOrder: 10
        },
        {
          component: { default: Field },
          props: {
            type: 'text',
            name: 'address[address_1]',
            value: address?.address1,
            formId,
            label: _('Address'),
            placeholder: _('Address'),
            validationRules: isFieldRequired(customerAddressSchema, 'address_1')
              ? [
                  {
                    rule: 'notEmpty',
                    message: getErrorMessage(
                      customerAddressSchema,
                      'address_1',
                      _('Address is required')
                    )
                  }
                ]
              : []
          },
          sortOrder: 20
        },
        {
          component: { default: PostcodeAndCity },
          props: {
            address,
            getErrorMessage: (fieldName, defaultMessage) =>
              getErrorMessage(customerAddressSchema, fieldName, defaultMessage),
            isFieldRequired: (fieldName) =>
              isFieldRequired(customerAddressSchema, fieldName)
          },
          sortOrder: 30
        },
        {
          component: { default: ProvinceAndCountry },
          props: {
            address,
            allowCountries,
            selectedCountry,
            setSelectedCountry
          },
          sortOrder: 40
        },
        {
          component: { default: Telephone },
          props: {
            address,
            getErrorMessage: (fieldName, defaultMessage) =>
              getErrorMessage(customerAddressSchema, fieldName, defaultMessage),
            isFieldRequired: (fieldName) =>
              isFieldRequired(customerAddressSchema, fieldName)
          },
          sortOrder: 50
        }
      ]}
    />
  );
}

CustomerAddressForm.propTypes = {
  address: PropTypes.shape({
    address1: PropTypes.string,
    city: PropTypes.string,
    country: PropTypes.shape({
      code: PropTypes.string
    }),
    fullName: PropTypes.string,
    postcode: PropTypes.string,
    province: PropTypes.shape({
      code: PropTypes.string
    }),
    telephone: PropTypes.string
  }),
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
  areaId: PropTypes.string,
  formId: PropTypes.string,

  customerAddressSchema: PropTypes.object.isRequired
};
