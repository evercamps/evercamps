import { Card } from '@components/admin/cms/Card';
import { ShowCancelledToggle } from '@components/admin/camp/registration/ShowCancelledToggle';
import { useModal } from '@components/modal/useModal';
import React from 'react';
import {
  cancelRegistration,
  confirmationText,
  fetchTakeOffPlan,
  NotCancellableNotice,
  type NotCancellableOrder,
  type TakeOffPlan
} from '@components/admin/camp/registration/cancelRegistration';
import { toast } from 'react-toastify';
import { useQuery } from 'urql';

import './Registrations.scss';
import AddRegistrations from '@components/admin/camp/participantEdit/AddRegistrations.jsx';
import Spinner from '@components/Spinner';

const RegistrationsQuery = `
  query Query($participantUuid: String!, $filters: [FilterInput!]) {
  participant(id: $participantUuid) {
    participantId
    registrations(filters: $filters) {
      total
      items {
        uuid
        productId
        name
        sku
        registrationId
        variantLabel
        registrationsUrl
        status
        canceledAt {
          text
        }
        image
        orderNumber
        orderEditUrl
        takeOffApi
        takeOffPreviewApi
      }
    }
  }
}
`;

interface Participant {
  participantId: number;
  uuid: string;
}

interface Props {
  participant: Participant;
  addRegistrationApi: string;
  registrationDraftApi: string;
  openOrdersApiTemplate: string;
}

export default function Registrations({
  participant,
  addRegistrationApi,
  registrationDraftApi,
  openOrdersApiTemplate
}: Props) {
  const [keyword, setKeyword] = React.useState('');
  const [page, setPage] = React.useState(1);
  // "Show cancelled": off every time the page opens (GLOSSARY: Cancelled registration)
  const [showCancelled, setShowCancelled] = React.useState(false);
  const [removing, setRemoving] = React.useState<string[]>([]);
  const [notCancellable, setNotCancellable] = React.useState<NotCancellableOrder[]>([]);
  const modal = useModal();

  const [result, reexecuteQuery] = useQuery({
    query: RegistrationsQuery,
    variables: {
      filters: [
        { key: 'page', operation: 'eq', value: page.toString() },
        { key: 'limit', operation: 'eq', value: '10' },
        ...(keyword ? [{ key: 'keyword', operation: 'eq', value: keyword }] : []),
        ...(showCancelled ? [{ key: 'cancelled', operation: 'eq', value: '1' }] : [])
      ],
      participantUuid: participant.uuid
    },
    pause: true
  });

  React.useEffect(() => {
    reexecuteQuery({ requestPolicy: 'network-only' });
  }, []);

  const closeModal = () => {
    reexecuteQuery({ requestPolicy: 'network-only' });
    modal.closeModal();
  };

  React.useEffect(() => {
    const timer = setTimeout(() => {
      reexecuteQuery({ requestPolicy: 'network-only' });
    }, 1500);

    return () => clearTimeout(timer);
  }, [keyword]);

  React.useEffect(() => {
    if (result.fetching) {
      return;
    }
    reexecuteQuery({ requestPolicy: 'network-only' });
  }, [page, showCancelled]);

  // The bin (ADR-0010): preview, confirmation naming every registration that
  // is cancelled with it, then cancel. A paid order is not cancelled here:
  // the organiser is sent to the order page.
  const removeRegistration = async (previewApi: string, api: string, uuid: string) => {
    let plan: TakeOffPlan;
    try {
      plan = await fetchTakeOffPlan(previewApi);
    } catch (e: any) {
      toast.error(e.message);
      return;
    }
    if (plan.mode === 'order_not_cancellable') {
      setNotCancellable([{ orderNumber: plan.order?.orderNumber ?? '', editUrl: plan.order?.editUrl }]);
      return;
    }
    if (!window.confirm(confirmationText([plan]))) {
      return;
    }
    setRemoving([...removing, uuid]);
    const outcome = await cancelRegistration(api);
    setRemoving(removing.filter((r) => r !== uuid));
    if (outcome.notCancellable) {
      setNotCancellable([outcome.notCancellable]);
      return;
    }
    if (!outcome.ok) {
      toast.error(outcome.error);
      return;
    }
    setPage(1);
    reexecuteQuery({ requestPolicy: 'network-only' });
  };

  const { data, fetching, error } = result;

  if (error) {
    return (
      <p>
        Oh no...
        {error.message}
      </p>
    );
  }

  if (data || fetching) {
    return (
      <Card
        title="Registrations"
        actions={[
          {
            name: 'Add registration',
            onAction: () => {
              modal.openModal();
            }
          }
        ]}
      >
        {modal.state.showing && (
          <div
            className={modal.className}
            onAnimationEnd={modal.onAnimationEnd}
          >
            <div
              className="modal-wrapper flex self-center justify-center items-center"
              tabIndex={-1}
              role="dialog"
            >
              <div className="modal">
                <AddRegistrations
                  addApi={addRegistrationApi}
                  draftApi={registrationDraftApi}
                  openOrdersApiTemplate={openOrdersApiTemplate}
                  participantId={participant.participantId}
                  closeModal={closeModal}
                />
              </div>
            </div>
          </div>
        )}
        <Card.Session>
          <div>
            <NotCancellableNotice orders={notCancellable} onClose={() => setNotCancellable([])} />
            <div className="flex items-center gap-8 mb-8">
              <div className="border rounded border-divider flex-grow">
                <input
                  type="text"
                  value={keyword}
                  placeholder="Search registrations"
                  onChange={(e) => setKeyword(e.target.value)}
                />
              </div>
              <ShowCancelledToggle
                name="participantShowCancelled"
                checked={showCancelled}
                onChange={(checked) => {
                  setPage(1);
                  setShowCancelled(checked);
                }}
              />
            </div>
            {data && (
              <>
                {data.participant.registrations?.length === 0 && (
                  <div>No product to display.</div>
                )}
                <div className="flex justify-between">
                  <div>
                    <i>{data.participant.registrations.total} items</i>
                  </div>
                  <div>
                    {data.participant.registrations.total > 10 && (
                      <div className="flex justify-between gap-4">
                        {page > 1 && (
                          <a
                            className="text-interactive"
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              setPage(page - 1);
                            }}
                          >
                            Previous
                          </a>
                        )}
                        {page < data.participant.registrations.total / 10 && (
                          <a
                            className="text-interactive"
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              setPage(page + 1);
                            }}
                          >
                            Next
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <div className="divide-y">
                  {data.participant.registrations.items.map((r: any) => {
                    const p = r;
                    // A cancelled registration is read-only: no Cancel
                    const cancelled = r.status === 'canceled';
                    return (
                      <div
                        key={r.registrationId}
                        className={`grid grid-cols-8 gap-8 py-4 border-divider items-center${
                          cancelled ? ' text-textSubdued' : ''
                        }`}
                      >
                        <div className="grid-thumbnail text-border border border-divider p-3 rounded flex justify-center col-span-1">
                          {p?.image ? (
                            <img className="self-center" src={p.image.url} alt="" />
                          ) : (
                            <svg
                              className="self-center"
                              xmlns="http://www.w3.org/2000/svg"
                              width="2rem"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                              />
                            </svg>
                          )}
                        </div>
                        <div className="col-span-5">
                          <a
                            href={p?.registrationsUrl || ''}
                            className="font-semibold hover:underline"
                            title="Registrations of this product and variant"
                          >
                            {p?.name}
                          </a>
                          {cancelled && (
                            <span className="ml-2 text-xs border border-critical text-critical rounded px-1 whitespace-nowrap">
                              Cancelled{p?.canceledAt?.text ? ` ${p.canceledAt.text}` : ''}
                            </span>
                          )}
                          <div>
                            {p?.sku}
                            {p?.variantLabel && (
                              <span> — {p.variantLabel}</span>
                            )}
                          </div>
                          <div>{p?.price?.regular?.text}</div>
                          <div className="text-textSubdued">
                            {p?.orderNumber ? (
                              <a href={p.orderEditUrl || '#'} className="hover:underline">
                                Order #{p.orderNumber}
                              </a>
                            ) : (
                              'No order'
                            )}
                          </div>
                        </div>
                        <div className="col-span-2 text-right">
                          {!cancelled && (
                          <a
                            href="#"
                            title="Cancel this registration"
                            onClick={async (e) => {
                              e.preventDefault();
                              if (removing.includes(r.uuid)) return;
                              await removeRegistration(r.takeOffPreviewApi, r.takeOffApi, r.uuid);
                            }}
                            className="text-critical hover:first-letter:"
                          >
                            Cancel
                          </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {fetching && (
              <div className="p-3 border border-divider rounded flex justify-center items-center">
                <Spinner width={25} height={25} />
              </div>
            )}
          </div>
        </Card.Session>
      </Card>
    );
  }

  return null;
}

export const layout = {
  areaId: 'rightSide',
  sortOrder: 15
};

export const query = `
  query Query {
    participant(id: getContextValue("participantUuid", null)) {
      participantId
      uuid
    }
    addRegistrationApi: url(routeId: "addRegistrationAsOrder")
    registrationDraftApi: url(routeId: "registrationOrderDraft")
    openOrdersApiTemplate: url(routeId: "customerOpenOrders", params: [{key: "id", value: "__ID__"}])
  }
`;
