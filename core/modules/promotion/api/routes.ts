import type { RouteDefinition } from '../../../lib/middleware/types.js';

export const routes: RouteDefinition[] = [
  {
    routeId: 'automaticDiscountEdit',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'automaticDiscountGrid',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'automaticDiscountNew',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'couponEdit',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'couponGrid',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'couponNew',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'createAutomaticDiscount',
    region: 'api',
    path: '/automaticDiscounts',
    methods: ['POST'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'saveAutomaticDiscount', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'deleteAutomaticDiscount',
    region: 'api',
    path: '/automaticDiscounts/:id',
    methods: ['DELETE'],
    middleware: [
      { id: 'deleteAutomaticDiscount', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'updateAutomaticDiscount',
    region: 'api',
    path: '/automaticDiscounts/:id',
    methods: ['PATCH'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'saveAutomaticDiscount', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'couponApply',
    region: 'api',
    path: '/carts/:cart_id/coupons',
    methods: ['POST'],
    access: 'public',
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'validateCouponCode', after: ['escapeHtml'], before: ['apiResponse'] },
      { id: 'applyCoupon', after: ['validateCouponCode'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'createCoupon',
    region: 'api',
    path: '/coupons',
    methods: ['POST'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'createCoupon', after: ['escapeHtml'], before: ['finish'] },
      { id: 'finish', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'deleteCoupon',
    region: 'api',
    path: '/coupons/:id',
    methods: ['DELETE'],
    middleware: [
      { id: 'deleteCoupon', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'updateCoupon',
    region: 'api',
    path: '/coupons/:id',
    methods: ['PATCH'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'updateCoupon', after: ['escapeHtml'], before: ['finish'] },
      { id: 'finish', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  }
];
