import { Field } from '@components/form/Field';
import { Form } from '@components/form/Form';
import React from 'react';
import '../adminLogin/LoginForm.scss';

interface Props {
  invitation: { email: string; fullName: string } | null;
  acceptUrl: string;
  dashboardUrl: string;
  loginUrl: string;
}

export default function AcceptInvitationForm({
  invitation,
  acceptUrl,
  dashboardUrl,
  loginUrl
}: Props) {
  const [error, setError] = React.useState<string | null>(null);
  const [token, setToken] = React.useState('');

  React.useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('token') || '');
  }, []);

  if (!invitation) {
    return (
      <div className="admin-login-form">
        <h1>Invitation</h1>
        <p className="text-center">
          This invitation is no longer valid, ask an admin to resend it.
        </p>
        <p className="text-center mt-4">
          <a className="text-interactive" href={loginUrl}>
            Go to login
          </a>
        </p>
      </div>
    );
  }

  const onSuccess = (response: any) => {
    if (response.error) {
      setError(response.error.message);
    } else if (response.data?.loginRequired) {
      window.location.href = loginUrl;
    } else {
      window.location.href = dashboardUrl;
    }
  };

  return (
    <div className="admin-login-form">
      <h1>Welcome, {invitation.fullName}</h1>
      <p className="text-center mb-8">Set a password for {invitation.email}</p>
      {error && <div className="text-critical py-4">{error}</div>}
      <Form
        action={acceptUrl}
        method="POST"
        id="acceptInvitationForm"
        isJSON
        onSuccess={onSuccess}
        btnText="SET PASSWORD"
      >
        <input type="hidden" name="token" value={token} />
        <Field
          type="password"
          name="password"
          label="Password"
          placeholder="At least 8 characters"
          validationRules={['notEmpty']}
        />
        <Field
          type="password"
          name="confirm_password"
          label="Repeat password"
          placeholder="Repeat password"
          validationRules={['notEmpty']}
        />
      </Form>
    </div>
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 10
};

export const query = `
  query Query($token: String) {
    invitation: adminInvitationByToken(token: $token) {
      email
      fullName
    }
    acceptUrl: url(routeId: "adminInvitationAcceptJson")
    dashboardUrl: url(routeId: "dashboard")
    loginUrl: url(routeId: "adminLogin")
  }
`;

export const variables = `
{
  token: getContextValue("invitationToken")
}
`;
