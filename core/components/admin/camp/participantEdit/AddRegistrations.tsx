import CustomerSelector from '@components/admin/camp/participantEdit/CustomerSelector';
import RegistrationSkuSelector from '@components/admin/promotion/couponEdit/RegistrationSkuSelector';
import React from 'react';
import { toast } from 'react-toastify';
import { useClient } from 'urql';
import { formatDateText, maskDateText } from '../../../../lib/util/dateText.js';

// "Add registration" on the participant page (ADR-0010): a short wizard that
// follows the storefront - product, participant, customer, then order and
// payment - and creates an order (or adds a line to an open order of the same
// customer) through POST /api/registration-orders.

interface Props {
  participantId: number;
  draftApi: string;
  addApi: string;
  /** customerOpenOrders url with "__ID__" in place of the customer id */
  openOrdersApiTemplate: string;
  closeModal: () => void;
}

interface ProductVariant {
  productVariantId: number;
  sku: string;
  title: string | null;
  isDefault: boolean;
  price: { text: string };
}

interface FieldDefinition {
  code: string;
  label: string;
  type: 'text' | 'date' | 'select';
  placeholder?: string;
  value?: string;
  hint?: string;
}

// A participant field as the storefront asks it (#225); prefilled from the
// participant, dates as YYYY-MM-DD.
interface WizardParticipantField {
  code: string;
  label: string;
  type: 'text' | 'long_text' | 'date' | 'choice' | 'yes_no';
  options: string[];
  placeholder?: string | null;
  value?: string;
}

interface WizardCustomer {
  customerId: number;
  fullName: string | null;
  email: string;
  phone: string | null;
}

interface Draft {
  participant: {
    participantId: number;
    firstName: string;
    lastName: string;
    customer: WizardCustomer | null;
  };
  variant: {
    productVariantId: number;
    productId: number;
    title: string | null;
    sku: string;
    price: number;
    memberPrice: number | null;
    freeSeats: number | null;
    full: boolean;
  } | null;
  participantFields: WizardParticipantField[];
  checkoutFields: FieldDefinition[];
  emailCustomer: WizardCustomer | null;
}

interface OpenOrder {
  orderId: number;
  orderNumber: string;
  grandTotal: number;
  currency: string;
  registrations: string[];
}

type Step = 'product' | 'variant' | 'full' | 'participant' | 'customer' | 'order';

const VariantsQuery = `
  query Query($id: ID) {
    product(id: $id) {
      name
      variants {
        productVariantId
        sku
        title
        isDefault
        price {
          text
        }
      }
    }
  }
`;

const MEMBERSHIP_NUMBER = 'membership_number';

async function getJson(url: string): Promise<any> {
  const response = await fetch(url, { credentials: 'same-origin' });
  const json = await response.json();
  if (json.error) {
    throw new Error(json.error.message || 'Something went wrong');
  }
  return json.data;
}

function withQuery(url: string, params: Record<string, string | number | null | undefined>): string {
  const search = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return search ? `${url}${url.includes('?') ? '&' : '?'}${search}` : url;
}

function WizardCard({
  title,
  step,
  children,
  onBack,
  onClose
}: {
  title: string;
  step: number;
  children: React.ReactNode;
  onBack?: () => void;
  onClose: () => void;
}) {
  return (
    <div className="card shadow p-8" style={{ maxHeight: '85vh', overflowY: 'auto' }}>
      <div className="flex justify-between items-center mb-4">
        <h3>
          {step}/4 · {title}
        </h3>
        <div className="flex gap-4">
          {onBack && (
            <a
              href="#"
              className="text-interactive"
              onClick={(e) => {
                e.preventDefault();
                onBack();
              }}
            >
              Back
            </a>
          )}
          <a
            href="#"
            className="text-interactive"
            onClick={(e) => {
              e.preventDefault();
              onClose();
            }}
          >
            Close
          </a>
        </div>
      </div>
      {children}
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  placeholder,
  hint,
  type = 'text'
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  type?: string;
}) {
  return (
    <div className="form-field-container mb-4">
      <label>{label}</label>
      <div className="field-wrapper flex flex-grow">
        <input
          type={type}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
        <div className="field-border" />
      </div>
      {hint && <p className="text-textSubdued text-sm mt-1">{hint}</p>}
    </div>
  );
}

function SelectInput({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; text: string }[];
}) {
  return (
    <div className="form-field-container dropdown mb-4">
      <label>{label}</label>
      <div className="field-wrapper flex flex-grow items-baseline">
        <select className="form-field" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">-</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.text}
            </option>
          ))}
        </select>
        <div className="field-border" />
      </div>
    </div>
  );
}

// One participant field, drawn by its type. A date is typed as DD-MM-YYYY;
// the server turns it into YYYY-MM-DD.
function ParticipantFieldInput({
  field,
  value,
  onChange
}: {
  field: WizardParticipantField;
  value: string;
  onChange: (value: string) => void;
}) {
  switch (field.type) {
    case 'date':
      return (
        <TextInput
          label={field.label}
          value={formatDateText(value)}
          placeholder={field.placeholder || 'DD-MM-YYYY'}
          onChange={(typed) => onChange(maskDateText(typed))}
        />
      );
    case 'choice':
      return (
        <SelectInput
          label={field.label}
          value={value}
          onChange={onChange}
          options={field.options.map((option) => ({ value: option, text: option }))}
        />
      );
    case 'yes_no':
      return (
        <SelectInput
          label={field.label}
          value={value}
          onChange={onChange}
          options={[
            { value: 'yes', text: 'Yes' },
            { value: 'no', text: 'No' }
          ]}
        />
      );
    default:
      return (
        <TextInput
          label={field.label}
          value={value}
          placeholder={field.placeholder ?? undefined}
          onChange={onChange}
        />
      );
  }
}

// A radio with the same look as the shared Radio field: the form styles hide
// the bare input, the span after it draws the circle.
function RadioOption({
  checked,
  onSelect,
  children
}: {
  checked: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-start cursor-pointer mb-2">
      <input type="radio" checked={checked} onChange={onSelect} />
      {checked ? (
        <span className="radio-checked shrink-0">
          <span />
        </span>
      ) : (
        <span className="radio-unchecked shrink-0" />
      )}
      <span className="pl-4 self-center">{children}</span>
    </label>
  );
}

function Actions({ children }: { children: React.ReactNode }) {
  return <div className="flex justify-end gap-4 mt-8">{children}</div>;
}

function AddRegistrations({ participantId, draftApi, addApi, openOrdersApiTemplate, closeModal }: Props) {
  const client = useClient();
  const [step, setStep] = React.useState<Step>('product');
  const [busy, setBusy] = React.useState(false);

  // 1. Product
  const [product, setProduct] = React.useState<{ productId: number; name: string } | null>(null);
  const [variants, setVariants] = React.useState<ProductVariant[]>([]);
  const [variantId, setVariantId] = React.useState<number | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);

  // 2. Participant
  const [participantValues, setParticipantValues] = React.useState<Record<string, string>>({});

  // 3. Customer
  const [customerMode, setCustomerMode] = React.useState<'participant' | 'existing' | 'new'>('participant');
  const [existingCustomer, setExistingCustomer] = React.useState<WizardCustomer | null>(null);
  const [selectingCustomer, setSelectingCustomer] = React.useState(false);
  const [newCustomer, setNewCustomer] = React.useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address1: '',
    postcode: '',
    city: '',
    country: ''
  });
  const [takenBy, setTakenBy] = React.useState<WizardCustomer | null>(null);
  const [customerPhone, setCustomerPhone] = React.useState('');

  // 4. Order and payment
  const [openOrders, setOpenOrders] = React.useState<OpenOrder[]>([]);
  const [target, setTarget] = React.useState<'new' | number>('new');
  const [price, setPrice] = React.useState('');
  const [priceTouched, setPriceTouched] = React.useState(false);
  const [paymentState, setPaymentState] = React.useState<'unpaid' | 'paid_offline'>('unpaid');
  const [checkoutFields, setCheckoutFields] = React.useState<FieldDefinition[]>([]);
  const [checkoutValues, setCheckoutValues] = React.useState<Record<string, string>>({});
  const [notify, setNotify] = React.useState(true);

  const ownCustomer = draft?.participant.customer ?? null;
  const orderCustomerId =
    ownCustomer?.customerId ?? (customerMode === 'existing' ? existingCustomer?.customerId : null) ?? null;

  const loadDraft = async (productId: number, chosenVariantId: number | null, extra: Record<string, any> = {}) =>
    (await getJson(
      withQuery(draftApi, {
        participant_id: participantId,
        product_id: productId,
        variant_id: chosenVariantId,
        ...extra
      })
    )) as Draft;

  const chooseVariant = async (productId: number, chosenVariantId: number | null) => {
    setBusy(true);
    try {
      const d = await loadDraft(productId, chosenVariantId);
      setDraft(d);
      setVariantId(d.variant?.productVariantId ?? chosenVariantId);
      const values: Record<string, string> = {};
      d.participantFields.forEach((f) => {
        values[f.code] = f.value ?? '';
      });
      setParticipantValues(values);
      setCustomerMode(d.participant.customer ? 'participant' : 'existing');
      setStep(d.variant?.full ? 'full' : 'participant');
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const onSelectProduct = async (_sku: string, _uuid: string, productId: number) => {
    const result = await client.query(VariantsQuery, { id: productId }).toPromise();
    const list: ProductVariant[] = result.data?.product?.variants || [];
    setProduct({ productId, name: result.data?.product?.name ?? '' });
    setVariants(list);
    if (list.length <= 1) {
      // A product with one variant skips the variant choice
      await chooseVariant(productId, list[0]?.productVariantId ?? null);
    } else {
      setStep('variant');
    }
  };

  const catalogPrice = React.useCallback((): number => {
    const v = draft?.variant;
    if (!v) return 0;
    const membership = (participantValues[MEMBERSHIP_NUMBER] || '').trim();
    return membership !== '' && v.memberPrice !== null ? v.memberPrice : v.price;
  }, [draft, participantValues]);

  const goToOrderStep = async () => {
    setBusy(true);
    try {
      // Checkout fields for this customer, and its open orders
      if (product) {
        const d = await loadDraft(product.productId, variantId, { customer_id: orderCustomerId });
        setCheckoutFields(d.checkoutFields);
        const values: Record<string, string> = {};
        d.checkoutFields.forEach((f) => {
          values[f.code] = f.value ?? '';
        });
        setCheckoutValues(values);
      }
      const orders: OpenOrder[] = orderCustomerId
        ? await getJson(openOrdersApiTemplate.replace('__ID__', String(orderCustomerId)))
        : [];
      setOpenOrders(orders);
      setTarget('new');
      if (!priceTouched) {
        setPrice(String(catalogPrice()));
      }
      setStep('order');
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const checkNewCustomerEmail = async (): Promise<boolean> => {
    if (!product) return false;
    const { firstName, lastName, email } = newCustomer;
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      toast.error('First name, last name and email are required');
      return false;
    }
    const d = await loadDraft(product.productId, variantId, { email: email.trim() });
    if (d.emailCustomer) {
      setTakenBy(d.emailCustomer);
      return false;
    }
    setTakenBy(null);
    return true;
  };

  const customerPayload = () => {
    if (ownCustomer) return { type: 'participant' };
    if (customerMode === 'existing' && existingCustomer) {
      return { type: 'existing', customerId: existingCustomer.customerId };
    }
    const c = newCustomer;
    const hasAddress = [c.address1, c.postcode, c.city].some((v) => v.trim() !== '');
    return {
      type: 'new',
      firstName: c.firstName,
      lastName: c.lastName,
      email: c.email,
      phone: c.phone || null,
      address: hasAddress
        ? { address1: c.address1, postcode: c.postcode, city: c.city, country: c.country }
        : null
    };
  };

  const submit = async () => {
    if (!product) return;
    setBusy(true);
    try {
      const response = await fetch(addApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          participantId,
          productId: product.productId,
          variantId,
          price: price.trim() === '' ? null : price,
          participantFields: participantValues,
          checkoutFields: target === 'new' ? checkoutValues : {},
          customer: customerPayload(),
          customerPhone: customerPhone || null,
          target: target === 'new' ? { type: 'new' } : { type: 'open', orderId: target },
          paymentState,
          notifyCustomer: notify
        })
      });
      const json = await response.json();
      if (json.error) {
        if (json.error.code === 'EMAIL_TAKEN') {
          setTakenBy(json.error.details?.customer ?? null);
          setStep('customer');
        }
        toast.error(json.error.message || 'Could not add the registration');
        return;
      }
      toast.success(`Registration added to order #${json.data.order.orderNumber}`);
      if (!ownCustomer) {
        // The participant got a customer: the customer card must show it
        window.location.reload();
        return;
      }
      closeModal();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  // --- 1. Product ---------------------------------------------------------
  if (step === 'product') {
    return (
      <RegistrationSkuSelector
        onSelect={onSelectProduct}
        closeModal={closeModal}
        // A participant can be registered for several variants (weeks) of
        // the same product; duplicates are refused when the order is made.
        selectedChecker={() => false}
        onUnSelect={() => {}}
      />
    );
  }

  if (step === 'variant' && product) {
    return (
      <WizardCard title={`Choose a variant of ${product.name}`} step={1} onBack={() => setStep('product')} onClose={closeModal}>
        <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
          {variants.map((variant) => (
            <div key={variant.productVariantId} className="grid grid-cols-8 gap-8 py-4 border-divider items-center">
              <div className="col-span-6">
                <h4>{variant.title || variant.sku}</h4>
                <p className="text-textSubdued">
                  {variant.sku} · {variant.price?.text}
                </p>
              </div>
              <div className="col-span-2 text-right">
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => chooseVariant(product.productId, variant.productVariantId)}
                >
                  Choose
                </button>
              </div>
            </div>
          ))}
        </div>
      </WizardCard>
    );
  }

  if (step === 'full' && product && draft?.variant) {
    return (
      <WizardCard title="This variant is full" step={1} onBack={() => setStep(variants.length > 1 ? 'variant' : 'product')} onClose={closeModal}>
        <p className="mb-4">
          {product.name}
          {draft.variant.title ? ` - ${draft.variant.title}` : ''} has no free seats
          {draft.variant.freeSeats !== null && draft.variant.freeSeats < 0
            ? ` (already ${-draft.variant.freeSeats} over capacity)`
            : ''}
          . If you book anyway, the participant takes a seat over capacity.
        </p>
        <Actions>
          <button type="button" className="button secondary" onClick={() => setStep(variants.length > 1 ? 'variant' : 'product')}>
            Choose another
          </button>
          <button type="button" className="button primary" onClick={() => setStep('participant')}>
            Book anyway
          </button>
        </Actions>
      </WizardCard>
    );
  }

  // --- 2. Participant -----------------------------------------------------
  if (step === 'participant' && draft) {
    return (
      <WizardCard
        title={`Participant: ${draft.participant.firstName} ${draft.participant.lastName}`}
        step={2}
        onBack={() => setStep(variants.length > 1 ? 'variant' : 'product')}
        onClose={closeModal}
      >
        {draft.participantFields.length === 0 && <p className="mb-4">No participant fields are asked.</p>}
        {draft.participantFields.length > 0 && (
          <p className="text-textSubdued mb-4">Filled in from the participant. Nothing is required here.</p>
        )}
        {draft.participantFields.map((field) => (
          <ParticipantFieldInput
            key={field.code}
            field={field}
            value={participantValues[field.code] ?? ''}
            onChange={(value) => setParticipantValues({ ...participantValues, [field.code]: value })}
          />
        ))}
        <Actions>
          <button type="button" className="button primary" onClick={() => setStep('customer')}>
            Next
          </button>
        </Actions>
      </WizardCard>
    );
  }

  // --- 3. Customer --------------------------------------------------------
  if (step === 'customer' && draft) {
    if (selectingCustomer) {
      return (
        <CustomerSelector
          onSelect={async (customer) => {
            setExistingCustomer({ customerId: customer.customerId, fullName: customer.name, email: customer.email, phone: null });
            setCustomerMode('existing');
            setSelectingCustomer(false);
          }}
          onUnSelect={async () => setExistingCustomer(null)}
          selectedChecker={(customer) => existingCustomer?.customerId === customer.customerId}
          closeModal={() => setSelectingCustomer(false)}
        />
      );
    }
    return (
      <WizardCard title="Customer" step={3} onBack={() => setStep('participant')} onClose={closeModal}>
        {ownCustomer ? (
          <div>
            <p className="mb-4">
              <strong>{ownCustomer.fullName || ownCustomer.email}</strong>
              <br />
              {ownCustomer.email}
              {ownCustomer.phone && (
                <>
                  <br />
                  {ownCustomer.phone}
                </>
              )}
            </p>
            <p className="text-textSubdued mb-4">
              The participant&apos;s customer is used for the order. To register this child for another
              customer, create a participant with the same name under that customer.
            </p>
            {!ownCustomer.phone && (
              <TextInput label="Phone number (optional)" value={customerPhone} onChange={setCustomerPhone} />
            )}
          </div>
        ) : (
          <div>
            <p className="mb-4">This participant has no customer yet. Select one or create one.</p>
            {/* Tabs, not radios: the form styles hide a bare radio input */}
            <div className="flex border-b border-divider mb-6" role="tablist">
              {(
                [
                  ['existing', 'Existing customer'],
                  ['new', 'New customer']
                ] as const
              ).map(([mode, text]) => {
                const active = customerMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCustomerMode(mode)}
                    className={`px-6 py-3 -mb-px border-b-2 ${
                      active
                        ? 'border-interactive text-interactive font-semibold'
                        : 'border-transparent text-textSubdued hover:text-secondary hover:border-divider'
                    }`}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
            {customerMode === 'existing' && (
              <div className="mb-4">
                {existingCustomer ? (
                  <p>
                    <strong>{existingCustomer.fullName || existingCustomer.email}</strong> ({existingCustomer.email}){' '}
                    <a href="#" className="text-interactive" onClick={(e) => { e.preventDefault(); setSelectingCustomer(true); }}>
                      Change
                    </a>
                  </p>
                ) : (
                  <button type="button" className="button secondary" onClick={() => setSelectingCustomer(true)}>
                    Select a customer
                  </button>
                )}
                {existingCustomer && (
                  <TextInput label="Phone number (optional)" value={customerPhone} onChange={setCustomerPhone} />
                )}
              </div>
            )}
            {customerMode === 'new' && (
              <div>
                <div className="grid grid-cols-2 gap-4">
                  <TextInput label="First name" value={newCustomer.firstName} onChange={(v) => setNewCustomer({ ...newCustomer, firstName: v })} />
                  <TextInput label="Last name" value={newCustomer.lastName} onChange={(v) => setNewCustomer({ ...newCustomer, lastName: v })} />
                </div>
                <TextInput
                  label="Email"
                  type="email"
                  value={newCustomer.email}
                  onChange={(v) => {
                    setNewCustomer({ ...newCustomer, email: v });
                    setTakenBy(null);
                  }}
                />
                {takenBy && (
                  <div className="border border-critical rounded p-4 mb-4">
                    <p className="mb-2">
                      {takenBy.email} already belongs to {takenBy.fullName || 'a customer'}. A customer is
                      recognised by their email.
                    </p>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setExistingCustomer(takenBy);
                        setCustomerMode('existing');
                        setTakenBy(null);
                      }}
                    >
                      Select this customer
                    </button>
                  </div>
                )}
                <TextInput label="Phone number (optional)" value={newCustomer.phone} onChange={(v) => setNewCustomer({ ...newCustomer, phone: v })} />
                <TextInput label="Address (optional)" value={newCustomer.address1} onChange={(v) => setNewCustomer({ ...newCustomer, address1: v })} />
                <div className="grid grid-cols-3 gap-4">
                  <TextInput label="Postcode" value={newCustomer.postcode} onChange={(v) => setNewCustomer({ ...newCustomer, postcode: v })} />
                  <TextInput label="City" value={newCustomer.city} onChange={(v) => setNewCustomer({ ...newCustomer, city: v })} />
                  <TextInput label="Country code" value={newCustomer.country} placeholder="BE" onChange={(v) => setNewCustomer({ ...newCustomer, country: v })} />
                </div>
                <p className="text-textSubdued text-sm">
                  The customer gets no welcome email; they can set a password with &quot;forgot password&quot;.
                </p>
              </div>
            )}
          </div>
        )}
        <Actions>
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={async () => {
              if (!ownCustomer && customerMode === 'existing' && !existingCustomer) {
                toast.error('Select a customer');
                return;
              }
              if (!ownCustomer && customerMode === 'new' && !(await checkNewCustomerEmail())) {
                return;
              }
              await goToOrderStep();
            }}
          >
            Next
          </button>
        </Actions>
      </WizardCard>
    );
  }

  // --- 4. Order and payment -----------------------------------------------
  if (step === 'order' && draft) {
    const v = draft.variant;
    return (
      <WizardCard title="Order and payment" step={4} onBack={() => setStep('customer')} onClose={closeModal}>
        <h4 className="mb-2">Order</h4>
        <div className="mb-4">
          <RadioOption checked={target === 'new'} onSelect={() => setTarget('new')}>
            New order
          </RadioOption>
          {openOrders.map((order) => (
            <RadioOption key={order.orderId} checked={target === order.orderId} onSelect={() => setTarget(order.orderId)}>
              Add to open order #{order.orderNumber} ({order.grandTotal.toFixed(2)} {order.currency})
              <br />
              <span className="text-textSubdued text-sm">{order.registrations.join(', ')}</span>
            </RadioOption>
          ))}
        </div>

        <TextInput
          label="Price"
          type="number"
          value={price}
          onChange={(value) => {
            setPrice(value);
            setPriceTouched(true);
          }}
          hint={
            v
              ? `Variant price ${v.price.toFixed(2)}${v.memberPrice !== null ? `, member price ${v.memberPrice.toFixed(2)}` : ''}. Set 0 for a free place.`
              : undefined
          }
        />

        <h4 className="mb-2">Payment</h4>
        <div className="flex gap-8 mb-4">
          <RadioOption checked={paymentState === 'unpaid'} onSelect={() => setPaymentState('unpaid')}>
            Unpaid
          </RadioOption>
          <RadioOption checked={paymentState === 'paid_offline'} onSelect={() => setPaymentState('paid_offline')}>
            Paid offline{target !== 'new' ? ' (pays the whole order)' : ''}
          </RadioOption>
        </div>

        {target === 'new' && checkoutFields.length > 0 && (
          <div className="mb-4">
            <h4 className="mb-2">Checkout fields</h4>
            {checkoutFields.map((field) => (
              <TextInput
                key={field.code}
                label={`${field.label} (optional)`}
                value={checkoutValues[field.code] ?? ''}
                placeholder={field.placeholder}
                hint={field.hint}
                onChange={(value) => setCheckoutValues({ ...checkoutValues, [field.code]: value })}
              />
            ))}
          </div>
        )}

        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          <span>Notify customer (order confirmation)</span>
        </label>

        <Actions>
          <button type="button" className="button primary" disabled={busy} onClick={submit}>
            {target === 'new' ? 'Create order' : 'Add to order'}
          </button>
        </Actions>
      </WizardCard>
    );
  }

  return null;
}

export default AddRegistrations;
