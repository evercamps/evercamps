import type { RouteDefinition } from '../../../lib/middleware/types.js';

export const routes: RouteDefinition[] = [
  {
    routeId: 'campSetting',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'participantEdit',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'participantGrid',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'participantNew',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'registrationGrid',
    region: 'admin',
    middleware: [
      { id: 'index', after: ['auth'], before: ['buildQuery'] },
    ],
  },

  {
    routeId: 'addCustomer',
    region: 'api',
    path: '/participants/:participantId/customer',
    methods: ['POST'],
    middleware: [
      { id: 'addCustomer', after: ['escapeHtml'], before: ['finish'] },
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'finish', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'createParticipant',
    region: 'api',
    path: '/participants',
    methods: ['POST'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'createParticipant', after: ['escapeHtml'], before: ['finish'] },
      { id: 'finish', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  // Admin registrations are orders (ADR-0010). The admin no longer creates a
  // bare registration; createRegistration (service) is kept for the importer.
  {
    routeId: 'addRegistrationAsOrder',
    region: 'api',
    path: '/registration-orders',
    methods: ['POST'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'addRegistrationAsOrder', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'takeRegistrationOff',
    region: 'api',
    path: '/registration-orders/registrations/:id',
    methods: ['DELETE'],
    middleware: [
      { id: 'takeRegistrationOff', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'takeRegistrationOffPreview',
    region: 'api',
    path: '/registration-orders/registrations/:id/take-off',
    methods: ['GET'],
    middleware: [
      { id: 'takeRegistrationOffPreview', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'registrationOrderDraft',
    region: 'api',
    path: '/registration-orders/draft',
    methods: ['GET'],
    middleware: [
      { id: 'registrationOrderDraft', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'customerOpenOrders',
    region: 'api',
    path: '/customers/:id/open-orders',
    methods: ['GET'],
    middleware: [
      { id: 'customerOpenOrders', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'deleteParticipant',
    region: 'api',
    path: '/participants/:id',
    methods: ['DELETE'],
    middleware: [
      { id: 'deleteParticipant', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'deleteRegistration',
    region: 'api',
    path: '/registrations/:id',
    methods: ['DELETE'],
    middleware: [
      { id: 'deleteRegistration', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'removeCustomer',
    region: 'api',
    path: '/participants/:participantId/customer',
    methods: ['DELETE'],
    middleware: [
      { id: 'removeCustomer', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'updateParticipant',
    region: 'api',
    path: '/participants/:id',
    methods: ['PATCH'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'updateParticipant', after: ['escapeHtml'], before: ['finish'] },
      { id: 'finish', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  // Organiser fields on Camp settings (#225): participant fields, and
  // registration fields (created with subject "registration")
  {
    routeId: 'createParticipantField',
    region: 'api',
    path: '/participantFields',
    methods: ['POST'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'createParticipantField', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'updateParticipantField',
    region: 'api',
    path: '/participantFields/:code',
    methods: ['PATCH'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'updateParticipantField', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'deleteParticipantField',
    region: 'api',
    path: '/participantFields/:code',
    methods: ['DELETE'],
    middleware: [
      { id: 'deleteParticipantField', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  {
    routeId: 'eraseParticipantFieldAnswers',
    region: 'api',
    path: '/participantFields/:code/erase',
    methods: ['POST'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'eraseParticipantFieldAnswers', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  // The participant page: the organiser edits one registration's answers to
  // the registration fields
  {
    routeId: 'updateRegistrationFields',
    region: 'api',
    path: '/registrations/:id/fields',
    methods: ['PATCH'],
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'updateRegistrationFields', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  // The account page: a customer edits their own participant's answers
  {
    routeId: 'updateMyParticipantFields',
    region: 'api',
    path: '/customer/participants/:id/fields',
    methods: ['POST'],
    access: 'public',
    middleware: [
      { id: 'bodyParser', after: ['context'], before: ['auth'] },
      { id: 'updateMyParticipantFields', after: ['escapeHtml'], before: ['apiResponse'] },
    ],
  },

  // Extra middleware on the setting module's saveSetting route (no path:
  // only orders the middleware)
  {
    routeId: 'saveSetting',
    region: 'api',
    middleware: [
      { id: 'normalizeParticipantFields', after: ['escapeHtml'], before: ['saveSetting'] },
    ],
  }
];
