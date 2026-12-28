import { EvercampsRequest } from '../../../../../types/request.js';
import { setContextValue } from '../../../../graphql/services/contextHelper.js';

export default (request: EvercampsRequest) => {
  setContextValue(request, 'pageInfo', {
    title: 'Display order',
    description: 'The order of products on the storefront'
  });
};
