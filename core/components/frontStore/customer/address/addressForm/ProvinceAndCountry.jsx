import { Country } from '@components/frontStore/customer/address/addressForm/Country';
import { Province } from '@components/frontStore/customer/address/addressForm/Province';
import PropTypes from 'prop-types';
import React from 'react';

export function ProvinceAndCountry({
  address = {},
  allowCountries,
  selectedCountry = '',
  setSelectedCountry
}) {
  return (
    <div className="grid grid-cols-2 gap-4 mt-4">
      <Province
        allowCountries={allowCountries}
        selectedCountry={selectedCountry}
        selectedProvince={address?.province?.code}
        fieldName="address[province]"
      />
      <Country
        selectedCountry={selectedCountry}
        allowCountries={allowCountries}
        setSelectedCountry={setSelectedCountry}
        fieldName="address[country]"
      />
    </div>
  );
}

ProvinceAndCountry.propTypes = {
  address: PropTypes.shape({
    province: PropTypes.shape({
      code: PropTypes.string
    })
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
  selectedCountry: PropTypes.string,
  setSelectedCountry: PropTypes.func.isRequired
};
