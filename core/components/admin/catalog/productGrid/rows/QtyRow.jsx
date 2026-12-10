import PropTypes from 'prop-types';
import React from 'react';


export default function QtyRow({ qty }) {
  return (
    <td>
      <div>
        {/* No stock: the product does not manage its stock */}
        <span>{qty ?? '—'}</span>
      </div>
    </td>
  );
}

QtyRow.defaultProps = {
  qty: null
};

QtyRow.propTypes = {
  qty: PropTypes.number
};
