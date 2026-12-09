import { AsyncLocalStorage } from 'node:async_hooks';

// The admin user behind the current request, for code that core calls
// without it (hooks such as saveAdminOrderCheckoutFields). Set by middleware
// around the route; empty everywhere else.
export const adminRequestContext = new AsyncLocalStorage<{ adminUserId: number }>();
