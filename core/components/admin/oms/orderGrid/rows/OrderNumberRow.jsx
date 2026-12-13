import PropTypes from 'prop-types';
import React from 'react';


export default function OrderNumberRow({
  editUrl,
  name,
  hasCancelledRegistration = false,
  refundedWithActiveRegistrations = false
}) {
  return (
    <td>
      <div>
        <a className="hover:underline font-semibold" href={editUrl}>
          #{name}
        </a>
        {hasCancelledRegistration && (
          <span
            className="ml-2 text-xs border border-critical text-critical rounded px-1 whitespace-nowrap"
            title="A registration on this order is cancelled"
          >
            Cancelled reg.
          </span>
        )}
        {refundedWithActiveRegistrations && (
          <span
            className="ml-2 text-xs border-2 border-warning rounded px-1 whitespace-nowrap"
            title="This order is refunded, but some of its registrations are still active"
          >
            Refunded, reg. active
          </span>
        )}
      </div>
    </td>
  );
}

OrderNumberRow.propTypes = {
  editUrl: PropTypes.string.isRequired,
  name: PropTypes.string.isRequired,
  hasCancelledRegistration: PropTypes.bool,
  refundedWithActiveRegistrations: PropTypes.bool
};
