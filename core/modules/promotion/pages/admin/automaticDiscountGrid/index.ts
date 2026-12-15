import { EvercampsRequest } from '../../../../../types/request.js';
import { setContextValue } from '../../../../graphql/services/contextHelper.js';

export default (request: EvercampsRequest) => {
  setContextValue(request, 'pageInfo', {
    title: 'Automatic discounts',
    description: 'Automatic discounts'
  });
};
