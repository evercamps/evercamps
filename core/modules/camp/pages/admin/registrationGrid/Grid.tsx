import { ExportRegistrations } from '@components/admin/camp/registration/ExportRegistrations';
import { ShowCancelledToggle } from '@components/admin/camp/registration/ShowCancelledToggle';
import { Card } from '@components/admin/cms/Card';
import Area from '@components/Area';
import { Field } from '@components/form/Field';
import { Checkbox } from '@components/form/fields/Checkbox';
import { Form } from '@components/form/Form';
import SortableHeader from '@components/grid/headers/Sortable';
import Pagination from '@components/grid/Pagination';
import Filter from '@components/list/Filter';
import { useAlertContext } from '@components/modal/Alert';
import { useModal } from '@components/modal/useModal';
import axios from 'axios';
import React, { useState } from 'react';
import { _ } from '../../../../../lib/locale/translate/_.js';
import { GraphQLFilter } from '../../../../../types';

export const query = `
  query Query($filters: [FilterInput]) {
  setting {
    memberPricesEnabled
  }
  registrations(filters: $filters) {
    total
    items {
      uuid
      name
      registrationId
      variantLabel
      variantSku
      status
      canceledAt {
        text
      }
      participant {
        firstName
        lastName
        membershipNumber
        editUrl
      }
      deleteApi
    }
    currentFilters {
      key
      operation
      value
    }
  }
  products {
    items {
      uuid
      name
      variants {
        uuid
        sku
        label
      }
    }
  }
}
`;

export const variables = `
{
  filters: getContextValue('filtersFromUrl')
}`;

export const layout = { areaId: "content", sortOrder: 20 };

interface Registration {
  uuid: string;
  name: string;
  registrationId: number;
  variantLabel: string | null;
  variantSku: string | null;
  // 'canceled' for a cancelled registration (shown with "Show cancelled")
  status: string | null;
  canceledAt: { text: string } | null;
  participant: {
    firstName: string;
    lastName: string;
    membershipNumber?: string | null;
    editUrl: string;
  };
  deleteApi: string;
}

const isCancelled = (registration: Registration) => registration.status === 'canceled';

interface ProductVariant {
  uuid: string;
  sku: string;
  label: string;
}

interface Product {
  uuid: string;
  name: string;
  variants: ProductVariant[];
}

interface ActionsProps {
  registrations: Registration[];
  selectedIds: string[];
}

function Actions({ registrations = [] as Registration[], selectedIds = [] as string[] }: ActionsProps) {
  const { openAlert, closeAlert } = useAlertContext();
  const [isLoading, setIsLoading] = useState(false);

  const deleteRegistrations = async () => {
    setIsLoading(true);
    const promises = registrations
      .filter((registration) => selectedIds.includes(registration.uuid))
      .map((registration) => axios.delete(registration.deleteApi));
    await Promise.all(promises);
    setIsLoading(false);
    window.location.reload();
  };

  const actions = [
    {
      name: 'Delete',
      onAction: () => {
        openAlert({
          heading: `Delete ${selectedIds.length} registrations`,
          content: <div>Can&apos;t be undone</div>,
          primaryAction: {
            title: 'Cancel',
            onAction: closeAlert,
            variant: 'primary'
          },
          secondaryAction: {
            title: 'Delete',
            onAction: async () => {
              await deleteRegistrations();
            },
            variant: 'critical',
            isLoading
          }
        });
      }
    }
  ];

  return (
    <tr>
      {selectedIds.length === 0 && null}
      {selectedIds.length > 0 && (
        <td style={{ borderTop: 0 }} colSpan={100}>
          <div className="inline-flex border border-divider rounded justify-items-start">
            <a href="#" className="font-semibold pt-3 pb-3 pl-6 pr-6">
              {selectedIds.length} selected
            </a>
            {actions.map((action, index) => (
              <a
                key={index}
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  action.onAction();
                }}
                className="font-semibold pt-3 pb-3 pl-6 pr-6 block border-l border-divider self-center"
              >
                <span>{action.name}</span>
              </a>
            ))}
          </div>
        </td>
      )}
    </tr>
  );
}

interface RegistrationGridProps {
  registrations: {
    items: Registration[];
    total: number;
    currentFilters: GraphQLFilter[];
  };
  products: {
    items: Product[];
  };
  // Member prices switched on in Camp settings (#210)
  setting?: {
    memberPricesEnabled?: boolean;
  };
}

export default function RegistrationGrid({
  registrations: { items: registrations, total, currentFilters = [] },
  products: { items: products },
  setting
}: RegistrationGridProps) {
  // The membership number column is hidden while member prices are off (#210)
  const showMembershipNumber = setting?.memberPricesEnabled === true;
  const page = currentFilters.find((filter) => filter.key === 'page')
    ? parseInt(currentFilters.find((filter) => filter.key === 'page')!.value, 10)
    : 1;
  const limit = currentFilters.find((filter) => filter.key === 'limit')
    ? parseInt(
        currentFilters.find((filter) => filter.key === 'limit')!.value,
        10
      )
    : 20;
  const selectedValue = currentFilters.find((f) => f.key === 'product_uuid')?.value;
  const selectedOption = products.find((p) => p.uuid === selectedValue);
  const selectedVariantValue = currentFilters.find((f) => f.key === 'variant_uuid')?.value;
  // Only offer the variants of the selected product.
  const variantOptions = selectedOption?.variants || [];
  const selectedVariant = products
    .flatMap((p) => p.variants || [])
    .find((v) => v.uuid === selectedVariantValue);
  const showCancelled = currentFilters.some((f) => f.key === 'cancelled' && f.value === '1');
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  // The registrations export (#228): the ticked rows, or else the filter
  const exportModal = useModal();
  const selectedRegistrationIds = registrations
    .filter((r) => selectedRows.includes(r.uuid))
    .map((r) => r.registrationId);

  return (
    <Card>
      <ExportRegistrations
        modal={exportModal}
        currentFilters={currentFilters}
        registrationIds={selectedRegistrationIds}
      />
      <Card.Session
        title={
          <Form submitBtn={false} id="registrationGridFilter">
            <div className="flex gap-8 justify-center items-center">
              <Area
                id="orderGridFilter"
                noOuter
                coreComponents={[
                  {
                    component: {
                      default: () => (
                        <Field
                          type="text"
                          id="name"
                          name="name"
                          placeholder="Search"
                          value={currentFilters.find((f) => f.key === 'name')?.value}
                          onKeyPress={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter') {
                              const url = new URL(document.location.href);
                              const name = (document.getElementById('name') as HTMLInputElement)?.value;
                              if (name) {
                                url.searchParams.set('name[operation]', 'like');
                                url.searchParams.set('name[value]', name);
                              } else {
                                url.searchParams.delete('name[operation]');
                                url.searchParams.delete('name[value]');
                              }
                              window.location.href = url.href;
                            }
                          }}
                        />
                      )
                    },
                    sortOrder: 5
                  },
                  {
                    component: {
                      default: () => (
                        <Filter
                          options={products.map((product) => ({
                            label: product.name,
                            value: product.uuid,
                            onSelect: () => {
                              const url = new URL(document.location.href);
                              url.searchParams.set('product_uuid', product.uuid);
                              // A variant belongs to one product; drop it when the product changes.
                              url.searchParams.delete('variant_uuid');
                              window.location.href = url.href;
                            }
                          }))}
                          selectedOption={selectedOption?.name}
                          title="Product"
                        />
                      )
                    },
                    sortOrder: 10
                  },
                  {
                    component: {
                      default: () =>
                        variantOptions.length > 0 ? (
                          <Filter
                            options={variantOptions.map((variant) => ({
                              label: variant.label,
                              value: variant.uuid,
                              onSelect: () => {
                                const url = new URL(document.location.href);
                                url.searchParams.set('variant_uuid', variant.uuid);
                                window.location.href = url.href;
                              }
                            }))}
                            selectedOption={
                              selectedVariant
                                ? selectedVariant.label
                                : undefined
                            }
                            title="Variant"
                          />
                        ) : null
                    },
                    sortOrder: 15
                  },
                  {
                    component: {
                      // Cancelled registrations are left out unless ticked
                      // (GLOSSARY: Cancelled registration). Not in the export.
                      default: () => (
                        <ShowCancelledToggle
                          name="showCancelled"
                          checked={showCancelled}
                          onChange={(checked) => {
                            const url = new URL(document.location.href);
                            if (checked) {
                              url.searchParams.set('cancelled', '1');
                            } else {
                              url.searchParams.delete('cancelled');
                            }
                            url.searchParams.delete('page');
                            window.location.href = url.href;
                          }}
                        />
                      )
                    },
                    sortOrder: 20
                  }
                ]}
              />
            </div>
          </Form>
        }
        actions={[
          {
            variant: 'interactive',
            name: _('Export to Excel'),
            onAction: () => {
              exportModal.openModal();
            }
          },
          {
            variant: 'interactive',
            name: 'Clear filter',
            onAction: () => {
              const url = new URL(document.location.href);
              url.search = '';
              window.location.href = url.href;
            }
          }
        ]}
      />
      <table className="listing sticky">
        <thead>
          <tr>
            <th>
              <Checkbox
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setSelectedRows(
                    // A cancelled registration has no actions: never selected
                    e.target.checked
                      ? registrations.filter((r) => !isCancelled(r)).map((r) => r.uuid)
                      : []
                  )
                }
              />
            </th>
            <SortableHeader
              title="First Name"
              name="firstName"
              currentFilters={currentFilters}
            />
            <SortableHeader
              title="Last Name"
              name="lastName"
              currentFilters={currentFilters}
            />
            <SortableHeader
              title="Product"
              name="product"
              currentFilters={currentFilters}
            />
            <SortableHeader
              title="Variant"
              name="variantLabel"
              currentFilters={currentFilters}
            />
            {showMembershipNumber && <th>Membership number</th>}
          </tr>
        </thead>
        <tbody>
          <Actions
            registrations={registrations}
            selectedIds={selectedRows}
          />
          {registrations.map((r) => (
            <tr key={r.uuid} className={isCancelled(r) ? 'text-textSubdued' : undefined}>
              <td style={{ width: '2rem' }}>
                {!isCancelled(r) && (
                  <Checkbox
                    isChecked={selectedRows.includes(r.uuid)}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                      if (e.target.checked)
                        setSelectedRows(selectedRows.concat([r.uuid]));
                      else
                        setSelectedRows(selectedRows.filter((uuid) => uuid !== r.uuid));
                    }}
                  />
                )}
              </td>
              {/* The names open the participant */}
              <td>
                <a href={r.participant.editUrl} className="hover:underline">
                  {r.participant.firstName}
                </a>
              </td>
              <td>
                <a href={r.participant.editUrl} className="hover:underline">
                  {r.participant.lastName}
                </a>
              </td>
              <td>
                {r.name}
                {isCancelled(r) && (
                  <span className="ml-2 text-xs border border-critical text-critical rounded px-1 whitespace-nowrap">
                    Cancelled{r.canceledAt?.text ? ` ${r.canceledAt.text}` : ''}
                  </span>
                )}
              </td>
              {/* A variant without options has no name: the admin shows its sku */}
              <td>{r.variantLabel || r.variantSku || '—'}</td>
              {showMembershipNumber && <td>{r.participant.membershipNumber || '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {registrations.length === 0 && (
        <div className="flex w-full justify-center">
          No registrations to display.
        </div>
      )}
      <Pagination total={total} limit={limit} page={page} />
    </Card>
  );
}
