import { defineEmailTemplate } from '../services/templateContent.js';

export default defineEmailTemplate({
  code: 'admin_invitation',
  name: 'Admin invitation',
  variables: ['store.name', 'invitee.name', 'inviter.name', 'acceptUrl', 'expiresInDays'],
  sampleData: {
    invitee: { name: 'An Peeters' },
    inviter: { name: 'Jan Janssens' },
    acceptUrl: 'https://example.com/admin/invitation?token=abc',
    expiresInDays: 7
  },
  nl: {
    subject: 'Je bent uitgenodigd voor de beheeromgeving van {{ store.name }}',
    body: `<p>Dag {{ invitee.name }},</p>
<p>{{ inviter.name }} heeft je uitgenodigd als beheerder van {{ store.name }}.</p>
<p><a href="{{ acceptUrl }}">Stel je wachtwoord in</a></p>
<p>Deze link is {{ expiresInDays }} dagen geldig en werkt één keer. Verlopen? Vraag dan een nieuwe uitnodiging aan.</p>
<p>{{ store.name }}</p>`
  },
  fr: {
    subject: "Vous êtes invité à l'administration de {{ store.name }}",
    body: `<p>Bonjour {{ invitee.name }},</p>
<p>{{ inviter.name }} vous a invité comme administrateur de {{ store.name }}.</p>
<p><a href="{{ acceptUrl }}">Choisir votre mot de passe</a></p>
<p>Ce lien est valable {{ expiresInDays }} jours et ne fonctionne qu'une fois. Expiré ? Demandez une nouvelle invitation.</p>
<p>{{ store.name }}</p>`
  },
  en: {
    subject: "You're invited to the {{ store.name }} admin",
    body: `<p>Hi {{ invitee.name }},</p>
<p>{{ inviter.name }} invited you as an admin of {{ store.name }}.</p>
<p><a href="{{ acceptUrl }}">Set your password</a></p>
<p>This link is valid for {{ expiresInDays }} days and works once. Expired? Ask for a new invitation.</p>
<p>{{ store.name }}</p>`
  }
});
