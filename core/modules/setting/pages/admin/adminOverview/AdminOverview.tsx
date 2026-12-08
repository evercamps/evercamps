import SettingMenu from '@components/admin/setting/SettingMenu';
import { Card } from '@components/admin/cms/Card';
import { Form } from '@components/form/Form';
import { Field } from '@components/form/Field';
import Button from '@components/form/Button';
import Pagination from '@components/grid/Pagination';
import { useModal } from '@components/modal/useModal';
import React from 'react';
import { toast } from 'react-toastify';
import { GraphQLFilter } from '../../../../../types';

interface AdminUser {
  uuid: string;
  fullName: string;
  email: string;
  status: string;
  twofaEnabled: number;
  twofaDeadline: string | null;
  twofaEnableUrl: string;
  twofaExtendUrl: string;
}

interface AdminInvitation {
  uuid: string;
  fullName: string;
  email: string;
  createdAt: string;
  expired: boolean;
  resendUrl: string;
  revokeUrl: string;
}

interface Props {
  users: {
    items: AdminUser[];
    total: number;
    currentFilters?: GraphQLFilter[];
  };
  invitations: AdminInvitation[];
  inviteAdminUserUrl: string;
}

function showInvitationResult(response: any, success: string) {
  if (response?.data?.warning) {
    toast.warning(response.data.warning, { autoClose: false });
  } else {
    toast.success(success);
  }
}

function InviteAdminUserForm({
  action,
  closeModal
}: {
  action: string;
  closeModal: () => void;
}) {
  return (
    <Card title="Invite admin user">
      <Card.Session>
        <p className="mb-4 text-textSubdued">
          They get an email with a link to set their own password. The link is
          valid for 7 days and works once.
        </p>
        <Form
          id="inviteAdminUserForm"
          action={action}
          method="POST"
          btnText="Send invitation"
          onSuccess={(response: any) => {
            if (response?.error) {
              toast.error(response.error.message || 'Failed to invite admin user');
              return;
            }
            showInvitationResult(response, 'Invitation sent');
            closeModal();
            setTimeout(() => window.location.reload(), response?.data?.warning ? 4000 : 0);
          }}
          onError={() => {
            toast.error('Something went wrong while inviting the admin user');
          }}
        >
          <Field
            type="text"
            name="full_name"
            label="Full name"
            placeholder="Full name"
            validationRules={['notEmpty']}
          />
          <Field
            type="text"
            name="email"
            label="Email"
            placeholder="Email"
            validationRules={['notEmpty', 'email']}
          />
        </Form>
        <div className="mt-2">
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              closeModal();
            }}
          >
            Cancel
          </a>
        </div>
      </Card.Session>
    </Card>
  );
}

export default function AdminOverview({
  users: { items: users, total, currentFilters = [] },
  invitations = [],
  inviteAdminUserUrl
}: Props) {
  const modal = useModal();
  const page = currentFilters.find((filter) => filter.key === 'page')
    ? parseInt(currentFilters.find((filter) => filter.key === 'page')!.value, 10)
    : 1;
  const limit = currentFilters.find((filter) => filter.key === 'limit')
    ? parseInt(
        currentFilters.find((filter) => filter.key === 'limit')!.value,
        10
      )
    : 20;
  const currentSearch = currentFilters.find((f) => f.key === 'full_name')?.value || '';

  const pendingInvitations = invitations.filter((invitation) =>
    invitation.fullName.toLowerCase().includes(currentSearch.toLowerCase())
  );

  const handleResend = async (invitation: AdminInvitation) => {
    try {
      const res = await fetch(invitation.resendUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (data.error) {
        toast.error(data.error.message || 'Failed to resend the invitation');
        return;
      }
      showInvitationResult(data, `Invitation resent to ${invitation.email}`);
      setTimeout(() => window.location.reload(), data.data?.warning ? 4000 : 1000);
    } catch {
      toast.error('Something went wrong while resending the invitation');
    }
  };

  const handleRevoke = async (invitation: AdminInvitation) => {
    try {
      const res = await fetch(invitation.revokeUrl, { method: 'DELETE' });
      const data = await res.json();
      if (data.error) {
        toast.error(data.error.message || 'Failed to revoke the invitation');
        return;
      }
      window.location.reload();
    } catch {
      toast.error('Something went wrong while revoking the invitation');
    }
  };

  const handleEnable2FA = async (url: string) => {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();

      if (data.success) {
        window.location.reload();
      } else {
        toast.error('Failed to enable 2FA');
      }
    } catch (err) {
      toast.error('Something went wrong while enabling 2FA');
      console.error(err);
    }
  };

  const handleExtend2FA = async (url: string) => {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();

      if (data.success) {
        window.location.reload();
      } else {
        toast.error('Failed to extend 2FA');
      }
    } catch (err) {
      toast.error('Something went wrong while extending 2FA');
      console.error(err);
    }
  };

  return (
    <div className="main-content-inner">
      <div className="grid grid-cols-6 gap-x-8 grid-flow-row">
        <div className="col-span-2">
          <SettingMenu />
        </div>

        <div className="col-span-4">
          {modal.state.showing && (
            <div className={modal.className} onAnimationEnd={modal.onAnimationEnd}>
              <div
                className="modal-wrapper flex self-center justify-center items-center"
                tabIndex={-1}
                role="dialog"
              >
                <div className="modal">
                  <InviteAdminUserForm
                    action={inviteAdminUserUrl}
                    closeModal={() => modal.closeModal()}
                  />
                </div>
              </div>
            </div>
          )}
          <Card
            title="Admin users"
            actions={[
              { name: 'Invite admin user', onAction: () => modal.openModal() }
            ]}
          >
            <Card.Session title={
                <Form submitBtn={false} id="adminUserSearch">
                  <Field
                    type="text"
                    id="full_name"
                    name="full_name"
                    placeholder="Search by name"
                    value={currentSearch}
                    onKeyPress={(e: React.KeyboardEvent) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const url = new URL(document.location.href);
                        const name = (document.getElementById('full_name') as HTMLInputElement)?.value;
                        if (name) {
                          url.searchParams.set('full_name[operation]', 'like');
                          url.searchParams.set('full_name[value]', name);
                        } else {
                          url.searchParams.delete('full_name[operation]');
                          url.searchParams.delete('full_name[value]');
                        }
                        window.location.href = url.href;
                      }
                    }}
                  />
                </Form>
              }
              actions={[
                {
                  variant: 'interactive',
                  name: 'Clear search',
                  onAction: () => {
                    const url = new URL(document.location.href);
                    url.search = '';
                    window.location.href = url.href;
                  }
                }
              ] as any}
            />
            <table className="listing sticky">
              <thead>
                <tr>
                  <th>Full Name</th>
                  <th>Email</th>
                  <th>2FA Status</th>
                  <th>2FA Deadline</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pendingInvitations.map((invitation) => (
                  <tr key={invitation.uuid}>
                    <td>{invitation.fullName}</td>
                    <td>{invitation.email}</td>
                    <td colSpan={2}>
                      <span className={invitation.expired ? 'text-critical' : 'text-textSubdued'}>
                        {invitation.expired ? 'Expired' : 'Pending'}
                      </span>
                      {' '}
                      <span className="text-textSubdued">
                        (invited {new Date(invitation.createdAt).toLocaleDateString()})
                      </span>
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <Button title="Resend" onAction={() => handleResend(invitation)} />
                        <Button
                          title="Revoke"
                          variant="critical"
                          onAction={() => handleRevoke(invitation)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
                {users.map((user) => (
                  <tr key={user.uuid}>
                    <td>{user.fullName}</td>
                    <td>{user.email}</td>
                    <td>{user.twofaEnabled === 1 ? 'Enabled' : 'Disabled'}</td>
                    <td>{user.twofaDeadline ? new Date(parseInt(user.twofaDeadline, 10)).toLocaleDateString() : 'N/A'}</td>
                    <td>
                    {!user.twofaEnabled && (
                      <>
                        {!user.twofaDeadline ? (
                          <Button
                            title="Enable"
                            onAction={() => handleEnable2FA(user.twofaEnableUrl)}
                          />
                        ) : (
                          <Button
                            title="Extend"
                            onAction={() => handleExtend2FA(user.twofaExtendUrl)} />
                        )}
                      </>
                    )}
                  </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {users.length === 0 && pendingInvitations.length === 0 && (
              <div className="flex w-full justify-center p-4">
                No admin users to display.
              </div>
            )}
            <Pagination total={total} limit={limit} page={page} />
          </Card>
        </div>
      </div>
    </div>
  );
}

export const query = `
  query Query($filters: [FilterInput]) {
  users: adminUsers(filters: $filters) {
    total
    items {
      uuid
      fullName
      email
      status
      twofaEnabled
      twofaDeadline
      twofaEnableUrl
      twofaExtendUrl
    }
    currentFilters {
      key
      operation
      value
    }
  }
  invitations: adminInvitations {
    uuid
    fullName
    email
    createdAt
    expired
    resendUrl
    revokeUrl
  }
  inviteAdminUserUrl: url(routeId: "inviteAdminUser")
}
`;

export const variables = `
{
  filters: getContextValue("filtersFromUrl")
}
`;

export const layout = { areaId: "content", sortOrder: 20 };
