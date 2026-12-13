import { slugify } from '@components/admin/catalog/productEdit/useAutofillFromName';
import { Card } from '@components/admin/cms/Card';
import { Checkbox } from '@components/form/fields/Checkbox';
import { Input } from '@components/form/fields/Input';
import { Select } from '@components/form/fields/Select';
import '@components/form/fields/Toggle.scss';
import { useAlertContext } from '@components/modal/Alert';
import { useModal } from '@components/modal/useModal';
import React from 'react';
import { toast } from 'react-toastify';
import { useQuery } from 'urql';

// "Variants" card on the product edit page: list, add, edit and delete the
// product's variants (product_variant), e.g. the weeks/seasons of a camp.
// Adding/editing happens in a modal; a variant can be enabled/disabled
// straight from the list.
//
// The whole edit page is one <form> (the product form), so the inputs here
// have no `name` and every button is type="button": nothing in this card is
// posted with the product; it talks to its own API routes instead.
//
// A simple product (product.type = 'simple') has only its default variant,
// which is edited through the General / Inventory fields, so the card only
// offers "Add variant". Adding one makes the product configurable (server
// side); the page then reloads so General / Inventory switch mode too.

interface Option {
  attributeOptionId: number;
  optionText: string;
  startDate?: string | null;
  endDate?: string | null;
  // false = inactive option (e.g. a camp week of a past season)
  status: boolean;
}

type OptionFilter = 'active' | 'inactive' | 'all';

interface VariantAttribute {
  attributeId: number;
  attributeCode: string;
  attributeName: string;
  options: Option[];
}

interface VariantOption {
  attributeId: number;
  attributeName: string;
  optionId: number;
  optionText: string;
}

interface Variant {
  productVariantId: number;
  uuid: string;
  sku: string;
  price: { value: number; text: string };
  memberPrice: { value: number; text: string } | null;
  isDefault: boolean;
  status: boolean;
  totalSeats: number | null;
  usageCount: number;
  seatsUsed: number;
  updateApi: string;
  deleteApi: string;
  options: VariantOption[];
}

interface Draft {
  sku: string;
  price: string;
  // '' = no member price
  memberPrice: string;
  totalSeats: string;
  isDefault: boolean;
  status: boolean;
  // attributeId -> optionId ('' = none)
  options: Record<number, string>;
}

const VariantsQuery = `
  query Query($id: ID) {
    setting {
      memberPricesEnabled
    }
    product(id: $id) {
      type
      sku
      price {
        regular {
          value
        }
      }
      memberPrice {
        value
      }
      createVariantApi
      variantAttributeGroup {
        groupId
        groupName
      }
      attributeGroupLock {
        locked
        reason
      }
      variantAttributes {
        attributeId
        attributeCode
        attributeName
        options {
          attributeOptionId
          optionText
          startDate
          endDate
          status
        }
      }
      variants {
        productVariantId
        uuid
        sku
        price {
          value
          text
        }
        memberPrice {
          value
          text
        }
        isDefault
        status
        totalSeats
        usageCount
        seatsUsed
        updateApi
        deleteApi
        options {
          attributeId
          attributeName
          optionId
          optionText
        }
      }
    }
  }
`;

function emptyDraft(): Draft {
  return {
    sku: '',
    price: '',
    memberPrice: '',
    totalSeats: '0',
    isDefault: false,
    status: true,
    options: {}
  };
}

function draftFromVariant(variant: Variant): Draft {
  return {
    sku: variant.sku,
    price: String(variant.price?.value ?? ''),
    memberPrice:
      variant.memberPrice?.value === undefined || variant.memberPrice?.value === null
        ? ''
        : String(variant.memberPrice.value),
    totalSeats: String(variant.totalSeats ?? 0),
    isDefault: variant.isDefault,
    status: variant.status !== false,
    options: Object.fromEntries(variant.options.map((o) => [o.attributeId, String(o.optionId)]))
  };
}

function payloadFromDraft(draft: Draft) {
  return {
    sku: draft.sku,
    price: draft.price === '' ? 0 : draft.price,
    member_price: draft.memberPrice.trim() === '' ? null : draft.memberPrice,
    total_seats: draft.totalSeats === '' ? 0 : draft.totalSeats,
    is_default: draft.isDefault,
    status: draft.status,
    options: Object.entries(draft.options)
      .filter(([, optionId]) => optionId !== '')
      .map(([attributeId, optionId]) => ({
        attribute_id: parseInt(attributeId, 10),
        option_id: parseInt(optionId, 10)
      }))
  };
}

async function callApi(url: string, method: string, body?: unknown): Promise<boolean> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'include'
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.error) {
    toast.error(json.error?.message || 'Something went wrong');
    return false;
  }
  return true;
}

// A variant is named by its options (see variantLabel.ts on the server, which
// joins them the same way). A variant without options can't be told apart from
// the others, e.g. the old default variant of a product that just became
// configurable: it has to get its options before another variant can be added.
function needsOptions(variant: Variant): boolean {
  return variant.options.length === 0;
}

function variantLabel(variant: Variant): string {
  return variant.options.map((o) => o.optionText).join(' – ') || variant.sku;
}

function optionPeriod(option: Option): string {
  return option.startDate && option.endDate ? ` (${option.startDate} – ${option.endDate})` : '';
}

// Name of a new variant, from its chosen options (in attribute order).
function draftLabel(draft: Draft, attributes: VariantAttribute[]): string {
  return attributes
    .map(
      (attribute) =>
        attribute.options.find(
          (option) => String(option.attributeOptionId) === draft.options[attribute.attributeId]
        )?.optionText
    )
    .filter(Boolean)
    .join(' – ');
}

// SKU of a new variant: product SKU + slug of the variant's name.
function autoSku(productSku: string, label: string): string {
  const slug = slugify(label);
  if (!slug) return '';
  return productSku ? `${productSku}-${slug}` : slug;
}

// Options shown in a variant's attribute dropdown for the chosen filter. The
// option the variant already has is always kept, so editing a variant never
// silently drops an inactive option.
function visibleOptions(options: Option[], filter: OptionFilter, selected: string): Option[] {
  return options.filter((option) => {
    if (String(option.attributeOptionId) === selected) return true;
    if (filter === 'all') return true;
    return filter === 'active' ? option.status !== false : option.status === false;
  });
}

function VariantForm({
  heading,
  draft,
  setDraft,
  attributes,
  onSave,
  onCancel,
  saving,
  showMemberPrice,
  autofill = null
}: {
  heading: string;
  draft: Draft;
  setDraft: (draft: Draft) => void;
  attributes: VariantAttribute[];
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  // Member prices switched on in Camp settings (#210)
  showMemberPrice: boolean;
  // Set when adding a variant: the SKU is always product SKU + slug of the
  // variant's name (its options). The SKU is never editable here; an existing
  // variant keeps its SKU.
  autofill?: { productSku: string } | null;
}) {
  const update = (next: Draft) => {
    if (!autofill) {
      setDraft(next);
      return;
    }
    setDraft({ ...next, sku: autoSku(autofill.productSku, draftLabel(next, attributes)) });
  };

  const [optionFilter, setOptionFilter] = React.useState<OptionFilter>('active');
  const hasInactiveOptions = attributes.some((a) => a.options.some((o) => o.status === false));

  // Same form components as the rest of the product page (Input / Select /
  // Checkbox: label, border, dropdown arrow). They get no `name`, so nothing
  // here is posted with the product form.
  const cell = (key: string, content: React.ReactNode) => <div key={key}>{content}</div>;

  return (
    // The modal is rendered inside the product <form>: Enter in an input would
    // submit the product, so it saves the variant instead.
    <div
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
          e.preventDefault();
          if (!saving) onSave();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
    >
      <Card title={heading}>
        <div className="modal-content">
          <Card.Session>
            {attributes.length > 0 && (
              <div className="flex justify-end mb-4">
                <div className="w-1/3">
                  <Select
                    label="Show options"
                    value={optionFilter}
                    disableDefaultOption
                    placeholder="Show options"
                    options={[
                      { value: 'active', text: 'Active' },
                      { value: 'inactive', text: 'Inactive' },
                      { value: 'all', text: 'All' }
                    ]}
                    onChange={(e) => setOptionFilter(e.target.value as OptionFilter)}
                    instruction={hasInactiveOptions ? undefined : 'No inactive options'}
                  />
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              {attributes.map((attribute) =>
                cell(
                  `attribute-${attribute.attributeId}`,
                  <Select
                    label={attribute.attributeName}
                    value={draft.options[attribute.attributeId] ?? ''}
                    disableDefaultOption={false}
                    placeholder="—"
                    options={visibleOptions(
                      attribute.options,
                      optionFilter,
                      draft.options[attribute.attributeId] ?? ''
                    ).map((option) => ({
                      value: option.attributeOptionId,
                      text: `${option.optionText}${optionPeriod(option)}${
                        option.status === false ? ' (inactive)' : ''
                      }`
                    }))}
                    onChange={(e) =>
                      update({
                        ...draft,
                        options: { ...draft.options, [attribute.attributeId]: e.target.value }
                      })
                    }
                  />
                )
              )}
              {cell(
                'sku',
                <Input
                  label="SKU"
                  disabled
                  instruction={
                    autofill
                      ? draft.sku
                        ? 'Product SKU + options'
                        : 'Choose an option'
                      : undefined
                  }
                  value={draft.sku}
                />
              )}
              {cell(
                'price',
                <Input
                  label="Price"
                  value={draft.price}
                  onChange={(e) => update({ ...draft, price: e.target.value })}
                />
              )}
              {showMemberPrice &&
                cell(
                  'memberPrice',
                  <Input
                    label="Member price"
                    value={draft.memberPrice}
                    placeholder="Same as price"
                    instruction="For a participant with a membership number. Leave empty for no member price."
                    onChange={(e) => update({ ...draft, memberPrice: e.target.value })}
                  />
                )}
              {cell(
                'seats',
                <Input
                  label="Seats"
                  value={draft.totalSeats}
                  onChange={(e) => update({ ...draft, totalSeats: e.target.value })}
                />
              )}
            </div>
            <div className="mt-4">
              <Checkbox
                label="Default variant (used when no variant is chosen)"
                isChecked={draft.isDefault}
                onChange={(e) => update({ ...draft, isDefault: e.target.checked })}
              />
            </div>
            <div className="mt-2">
              <Checkbox
                label="Enabled (bookable in the shop). A disabled variant keeps its registrations."
                isChecked={draft.status}
                onChange={(e) => update({ ...draft, status: e.target.checked })}
              />
            </div>
          </Card.Session>
        </div>
        <Card.Session>
          <div className="flex justify-end gap-4">
            <button type="button" className="button secondary" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="button primary" disabled={saving} onClick={onSave}>
              {saving ? 'Saving…' : 'Save variant'}
            </button>
          </div>
        </Card.Session>
      </Card>
    </div>
  );
}

// Inline enable/disable switch for a row. Uses the look of the shared Toggle
// field, but not the field itself: that renders a named hidden input, which
// would be posted with the product form.
function StatusToggle({
  enabled,
  busy,
  onToggle,
  title
}: {
  enabled: boolean;
  busy: boolean;
  onToggle: () => void;
  title?: string;
}) {
  return (
    <a
      href="#"
      role="switch"
      aria-checked={enabled}
      title={title ?? (enabled ? 'Enabled - click to disable' : 'Disabled - click to enable')}
      className={`toggle ${enabled ? 'enabled' : 'disabled'} ${busy ? 'opacity-50 pointer-events-none' : ''}`}
      onClick={(e) => {
        e.preventDefault();
        if (!busy) onToggle();
      }}
    >
      <span />
    </a>
  );
}

interface VariantsProps {
  product?: { productId: number } | null;
}

export default function Variants({ product }: VariantsProps) {
  const [result, reexecute] = useQuery({
    query: VariantsQuery,
    variables: { id: product?.productId },
    pause: !product?.productId,
    requestPolicy: 'network-only'
  });
  // 'new' = adding, a uuid = editing that variant (in the modal)
  const [editing, setEditing] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Draft>(emptyDraft());
  const [saving, setSaving] = React.useState(false);
  // uuids of the variants whose status is being saved
  const [toggling, setToggling] = React.useState<string[]>([]);
  // "Show disabled": off every time the page opens, like "Show cancelled"
  // on the registrations
  const [showDisabled, setShowDisabled] = React.useState(false);
  const modal = useModal();
  const { openAlert, closeAlert } = useAlertContext();

  if (!product?.productId) {
    return null;
  }

  const data = result.data?.product;
  // Hidden while member prices are switched off (#210); the values stay and
  // are still sent when a variant is saved.
  const showMemberPrices = result.data?.setting?.memberPricesEnabled === true;
  // Alphabetical by the label shown in the list; numeric-aware, so
  // "Week 2 zomer 2027" comes before "Week 10 zomer 2027".
  const variants: Variant[] = [...(data?.variants ?? [])].sort((a: Variant, b: Variant) =>
    variantLabel(a).localeCompare(variantLabel(b), 'nl', { numeric: true, sensitivity: 'base' })
  );
  const shownVariants = showDisabled ? variants : variants.filter((v) => v.status !== false);
  const disabledCount = variants.length - variants.filter((v) => v.status !== false).length;
  const attributes: VariantAttribute[] = data?.variantAttributes ?? [];
  const simple = data?.type === 'simple';
  const refresh = () => reexecute({ requestPolicy: 'network-only' });

  const openForm = (target: string, initial: Draft) => {
    setDraft(initial);
    setEditing(target);
    modal.openModal();
  };

  const closeForm = () => {
    modal.closeModal();
  };

  const toggleStatus = async (variant: Variant) => {
    const status = variant.status === false;
    setToggling((current) => [...current, variant.uuid]);
    const ok = await callApi(variant.updateApi, 'PATCH', { status });
    setToggling((current) => current.filter((uuid) => uuid !== variant.uuid));
    if (ok) {
      toast.success(status ? 'Variant enabled' : 'Variant disabled');
      refresh();
    }
  };

  const editingVariant = variants.find((v) => v.uuid === editing);

  const save = async () => {
    setSaving(true);
    const payload = payloadFromDraft(draft);
    const ok =
      editing === 'new'
        ? await callApi(data.createVariantApi, 'POST', payload)
        : editingVariant
          ? await callApi(editingVariant.updateApi, 'PATCH', payload)
          : false;
    if (ok && simple && editing === 'new') {
      // The product is configurable now: reload so General / Inventory
      // (rendered server side) switch to configurable mode as well.
      window.location.reload();
      return;
    }
    setSaving(false);
    if (ok) {
      toast.success('Variant saved');
      closeForm();
      refresh();
    }
  };

  const remove = (variant: Variant) => {
    openAlert({
      heading: `Delete variant ${variantLabel(variant)}`,
      content: <div>Can&apos;t be undone</div>,
      primaryAction: {
        title: 'Cancel',
        onAction: closeAlert,
        variant: 'primary'
      },
      secondaryAction: {
        title: 'Delete',
        variant: 'critical',
        onAction: async () => {
          closeAlert();
          if (await callApi(variant.deleteApi, 'DELETE')) {
            toast.success('Variant deleted');
            refresh();
          }
        }
      }
    });
  };

  return (
    <Card
      title="Variants"
      actions={[
        {
          name: 'Add variant',
          // New variant: price and member price taken over from the product.
          onAction: () =>
            openForm('new', {
              ...emptyDraft(),
              price:
                data?.price?.regular?.value === undefined || data?.price?.regular?.value === null
                  ? ''
                  : String(data.price.regular.value),
              memberPrice:
                data?.memberPrice?.value === undefined || data?.memberPrice?.value === null
                  ? ''
                  : String(data.memberPrice.value)
            })
        }
      ]}
    >
      {!simple && data?.variantAttributeGroup && (
        <Card.Session title="Attribute group">
          <div>
            <span className="font-semibold">{data.variantAttributeGroup.groupName}</span>
            {attributes.length > 0 && (
              <span className="text-textSubdued">
                {' '}
                – variant attributes: {attributes.map((a) => a.attributeName).join(', ')}
              </span>
            )}
          </div>
          <div className="text-textSubdued text-sm">
            {data.attributeGroupLock?.locked
              ? `Locked: ${data.attributeGroupLock.reason}. The attribute group can't change any more.`
              : 'The attribute group decides which variant attributes the variants can use. It locks once a variant uses one.'}
          </div>
        </Card.Session>
      )}
      {modal.state.showing && (
        <div className={modal.className} onAnimationEnd={modal.onAnimationEnd}>
          <div
            className="modal-wrapper flex self-center justify-center items-center"
            tabIndex={-1}
            role="dialog"
          >
            <div className="modal">
              <VariantForm
                heading={
                  editingVariant ? `Edit variant ${variantLabel(editingVariant)}` : 'Add variant'
                }
                draft={draft}
                setDraft={setDraft}
                attributes={attributes}
                onSave={save}
                onCancel={closeForm}
                saving={saving}
                showMemberPrice={showMemberPrices}
                autofill={editing === 'new' ? { productSku: data?.sku ?? '' } : null}
              />
            </div>
          </div>
        </div>
      )}
      <Card.Session>
        {result.fetching && !data && <div>Loading variants…</div>}
        {result.error && <div className="text-critical">Could not load variants.</div>}

        {simple && (
          <div className="text-textSubdued">
            This product has no variants. Price, SKU and seats are edited in General / Inventory.
            Adding a variant turns it into a product with variants (this can&apos;t be undone
            automatically). Save your other changes first: the page reloads.
          </div>
        )}

        {data && !simple && variants.length === 0 && <div>This product has no variants yet.</div>}

        {!simple && variants.length > 0 && (
          <div className="flex justify-end mb-4">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <StatusToggle
                enabled={showDisabled}
                busy={false}
                title={showDisabled ? 'Hide disabled variants' : 'Show disabled variants'}
                onToggle={() => setShowDisabled(!showDisabled)}
              />
              <span>
                Show disabled{disabledCount > 0 ? ` (${disabledCount})` : ''}
              </span>
            </div>
          </div>
        )}

        {!simple && variants.length > 0 && shownVariants.length === 0 && (
          <div className="text-textSubdued">Every variant is disabled.</div>
        )}

        {!simple && shownVariants.length > 0 && (
          <table className="listing">
            <thead>
              <tr>
                <th>Variant</th>
                <th>SKU</th>
                <th>Price</th>
                {showMemberPrices && <th>Member price</th>}
                <th>Seats</th>
                <th>Used</th>
                <th>Enabled</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shownVariants.map((variant) => (
                <tr key={variant.uuid}>
                  <td>
                    <div>
                      {variantLabel(variant)}
                      {variant.isDefault && (
                        <span className="ml-2 text-xs border border-divider rounded px-1">
                          default
                        </span>
                      )}
                      {needsOptions(variant) && variants.length > 1 && (
                        <span className="ml-2 text-xs border border-critical text-critical rounded px-1">
                          choose this variant&apos;s options
                        </span>
                      )}
                      {variant.status === false && (
                        <span className="ml-2 text-xs border border-critical text-critical rounded px-1">
                          disabled
                        </span>
                      )}
                    </div>
                    {variant.options.length > 0 && (
                      <div className="text-textSubdued text-sm">
                        {variant.options
                          .map((o) => `${o.attributeName}: ${o.optionText}`)
                          .join(' · ')}
                      </div>
                    )}
                  </td>
                  <td>{variant.sku}</td>
                  <td>{variant.price?.text}</td>
                  {showMemberPrices && <td>{variant.memberPrice?.text ?? '—'}</td>}
                  <td>{variant.totalSeats ?? 0}</td>
                  <td>{variant.seatsUsed}</td>
                  <td>
                    <StatusToggle
                      enabled={variant.status !== false}
                      busy={toggling.includes(variant.uuid)}
                      onToggle={() => toggleStatus(variant)}
                    />
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <a
                      href="#"
                      className="text-interactive hover:underline mr-4"
                      onClick={(e) => {
                        e.preventDefault();
                        openForm(variant.uuid, draftFromVariant(variant));
                      }}
                    >
                      Edit
                    </a>
                    {variant.usageCount === 0 && variants.length > 1 && (
                      <a
                        href="#"
                        className="text-critical hover:underline"
                        onClick={(e) => {
                          e.preventDefault();
                          remove(variant);
                        }}
                      >
                        Delete
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card.Session>
    </Card>
  );
}

export const layout = {
  areaId: 'leftSide',
  sortOrder: 20
};

export const query = `
  query Query {
    product(id: getContextValue("productId", null)) {
      productId
    }
  }
`;
