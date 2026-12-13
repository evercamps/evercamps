import { useCancelRegistration } from '@components/admin/camp/registration/cancelRegistration';
import PropTypes from 'prop-types';
import React from 'react';

export function Name({
  name,
  productSku,
  productUrl,
  variantLabel,
  registrations = [],
  canCancelRegistrations = false
}) {
  // One registration is cancelled on a paid order, or taken off an open one
  // (GLOSSARY: Cancelled registration, ADR-0015)
  const cancel = useCancelRegistration(() => window.location.reload());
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

        {variantLabel && (
          <div className="text-gray-500">
            <span className="font-semibold">Variant: </span>
            <span>{variantLabel}</span>
          </div>
        )}

        {registrations.length > 0 && (
          <div className="mt-3">
            {registrations.map((reg, idx) => (
              <div key={idx} className="mb-2">
                <div className="font-semibold">Participant {idx + 1}:</div>
                <div className={reg.status === 'canceled' ? 'text-textSubdued' : ''}>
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
                  {reg.status === 'canceled' && (
                    <span
                      className="ml-2 text-xs border border-critical text-critical rounded px-1 whitespace-nowrap"
                      title={reg.cancelNote || undefined}
                    >
                      Cancelled{reg.cancelReason ? `: ${reg.cancelReason}` : ''}
                    </span>
                  )}
                  {canCancelRegistrations && reg.status === 'active' && reg.takeOffApi && reg.takeOffPreviewApi && (
                    <a
                      href="#"
                      className="ml-4 text-critical hover:underline"
                      title="Cancel this registration"
                      onClick={(e) => {
                        e.preventDefault();
                        cancel(reg.takeOffPreviewApi, reg.takeOffApi);
                      }}
                    >
                      Cancel
                    </a>
                  )}
                </div>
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
  variantLabel: PropTypes.string,
  canCancelRegistrations: PropTypes.bool
};
