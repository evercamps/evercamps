import PropTypes from 'prop-types';
import React from 'react';
import { CancelRegistrationLink } from '@components/admin/camp/registration/CancelRegistrationLink';

export function Name({ name, productSku, productUrl, variantTitle, registrations = [] }) {
  return (
    <td>
      <div className="product-column">
        <div>
          <span className="font-semibold">
            <a href={productUrl}>{name}</a>
          </span>
        </div>
        <div className="text-gray-500">
          <span className="font-semibold">SKU: </span>
          <span>{productSku}</span>
        </div>

        {variantTitle && (
          <div className="text-gray-500">
            <span className="font-semibold">Variant: </span>
            <span>{variantTitle}</span>
          </div>
        )}

        {registrations.length > 0 && (
          <div className="mt-3">
            {registrations.map((reg, idx) => (
              <div key={idx} className="mb-2">
                <div className="font-semibold">Participant {idx + 1}:</div>
                <div>
                  <span className="font-semibold">Name: </span>
                  {reg.participant?.editUrl ? (
                    <a
                      href={reg.participant.editUrl}
                      className="hover:underline"
                    >
                      {reg.firstName} {reg.lastName}
                    </a>
                  ) : (
                    <span>
                      {reg.firstName} {reg.lastName}
                    </span>
                  )}
                </div>
                {reg.registration?.status === 'canceled' && (
                  <div className="text-critical font-semibold">Cancelled</div>
                )}
                {reg.registration && reg.registration.status !== 'canceled' && (
                  <div>
                    <CancelRegistrationLink
                      takeOffApi={reg.registration.takeOffApi}
                      takeOffPreviewApi={reg.registration.takeOffPreviewApi}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </td>
  );
}

Name.propTypes = {
  name: PropTypes.string.isRequired,
  productSku: PropTypes.string.isRequired,
  productUrl: PropTypes.string.isRequired,
  variantTitle: PropTypes.string
};
