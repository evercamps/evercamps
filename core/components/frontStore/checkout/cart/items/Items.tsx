import { useAppDispatch } from '@components/context/app';
import ProductNoThumbnail from '@components/ProductNoThumbnail';
import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { _ } from '../../../../../lib/locale/translate/_.js';
import { ItemOptions } from './ItemOptions';
import './Items.scss';
import Quantity from './Quantity';
import EditParticipantForm from './EditParticipantForm';
import { MemberPrice, showsMemberPrice } from '../../MemberPrice';
import { useModal } from '@components/modal/useModal';
import { Form } from '@components/form/Form';
import { participantFieldAnswerLines } from '@components/common/ParticipantFieldInputs';
import type { AskedParticipantField, CartItem, CartItemRegistration, CheckoutSetting } from '../../../../../types/checkout';

interface Props {
  items: CartItem[];
  setting: CheckoutSetting;
}

function parseExtraData(extraData?: string): Record<string, unknown> {
  if (!extraData) return {};
  try {
    const parsed = JSON.parse(extraData);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

// Everything asked for an item: the participant fields (#225), then the
// registration fields. A registration's extraData holds the answers to both.
function askedFields(item: CartItem): AskedParticipantField[] {
  return [...(item.participantFields ?? []), ...(item.registrationFields ?? [])];
}

export default function Items({ items, setting: { priceIncludingTax } }: Props) {
  const AppContextDispatch = useAppDispatch();
  const modal = useModal();
  const [editingRegistration, setEditingRegistration] = useState<CartItemRegistration | null>(null);
  // The fields asked for the item being edited
  const [editingFields, setEditingFields] = useState<AskedParticipantField[]>([]);
  const [loading, setLoading] = React.useState(false);

  const updateRegistration = async (updatedRegistration: CartItemRegistration): Promise<boolean> => {
    try {
      setLoading(true);
      const response = await fetch(updatedRegistration.editApi, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedRegistration)
      });

      const json = await response.json();
      if (!json.error) {
        const url = new URL(window.location.href);
        url.searchParams.set('ajax', 'true');
        await AppContextDispatch?.fetchPageData(url);
        return true;
      }
      toast.error(json.error.message);
      return false;
    } catch (err: any) {
      toast.error(err.message);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const removeItem = async (item: CartItem) => {
    const response = await fetch(item.removeApi, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' }
    });
    if (response.ok) {
      const url = new URL(window.location.href);
      url.searchParams.set('ajax', 'true');
      await AppContextDispatch?.fetchPageData(url);
    } else {
      const data = await response.json();
      toast(data.error.message);
    }
  };

  const removeRegistration = async (registration: CartItemRegistration) => {
    const response = await fetch(registration.removeApi, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' }
    });
    if (response.ok) {
      const url = new URL(window.location.href);
      url.searchParams.set('ajax', 'true');
      await AppContextDispatch?.fetchPageData(url);
    } else {
      const data = await response.json();
      toast(data.error.message);
    }
  };

  return (
    <div id="shopping-cart-items">
      <table className="items-table listing">
        <thead>
          <tr>
            <td><span>{_('Product')}</span></td>
            <td><span>{_('Price')}</span></td>
            <td className="hidden md:table-cell"><span>{_('Quantity')}</span></td>
            <td className="hidden md:table-cell"><span>{_('Total')}</span></td>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.cartItemId}>
              <td>
                <div className="flex justify-start space-x-4 product-info">
                  <div className="product-image flex justify-center items-center">
                    {item.thumbnail ? (
                      <img className="self-center" src={item.thumbnail} alt={item.productName} />
                    ) : (
                      <ProductNoThumbnail width={40} height={40} />
                    )}
                  </div>
                  <div className="cart-tem-info">
                    <a href={item.productUrl} className="name font-semibold hover:underline">
                      {item.productName}
                    </a>
                    {item.variantLabel && (
                      <div className="text-textSubdued">{item.variantLabel}</div>
                    )}
                    {item.errors.map((e, i) => (
                      <div className="text-critical" key={i}>{e}</div>
                    ))}
                    <ItemOptions options={JSON.parse(item.productCustomOptions || '[]')} />
                    <div className="mt-2">
                      {item.manageRegistrations !== 1 && (
                        <a
                          onClick={async (e) => { e.preventDefault(); await removeItem(item); }}
                          href="#"
                          className="text-textSubdued underline"
                        >
                          <span>{_('Remove')}</span>
                        </a>
                      )}
                      {item.registrations.length > 0 && (
                        <div className="mt-2">
                          {item.registrations.map((reg, idx) => (
                            <div key={idx} className="mb-2">
                              <div className="font-semibold">Participant {idx + 1}:</div>
                              <div>Name: {reg.firstName} {reg.lastName}</div>
                              {participantFieldAnswerLines(
                                askedFields(item),
                                parseExtraData(reg.extraData)
                              ).map((line) => (
                                <div key={line.code}>
                                  {line.label}: {line.text}
                                </div>
                              ))}
                              <div className="flex space-x-4 mt-1">
                                <a
                                  onClick={async (e) => { e.preventDefault(); await removeRegistration(reg); }}
                                  href="#"
                                  className="text-textSubdued underline"
                                >
                                  <span>{_('Remove Participant')}</span>
                                </a>
                                <a
                                  href="#"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    setEditingRegistration(reg);
                                    setEditingFields(askedFields(item));
                                    modal.openModal();
                                  }}
                                  className="text-textSubdued underline"
                                >
                                  {_('Edit')}
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </td>
              <td>
                {showsMemberPrice(item, item.finalPrice) && (
                  <MemberPrice
                    item={item}
                    paid={priceIncludingTax ? item.finalPriceInclTax : item.finalPrice}
                    priceIncludingTax={priceIncludingTax}
                  />
                )}
                {!showsMemberPrice(item, item.finalPrice) && item.finalPrice.value < item.productPrice.value && (
                  <div>
                    <span className="regular-price">
                      {priceIncludingTax ? item.productPriceInclTax.text : item.productPrice.text}
                    </span>{' '}
                    <span className="sale-price">
                      {priceIncludingTax ? item.finalPriceInclTax.text : item.finalPrice.text}
                    </span>
                  </div>
                )}
                {!showsMemberPrice(item, item.finalPrice) && item.finalPrice.value >= item.productPrice.value && (
                  <div>
                    <span className="sale-price">
                      {priceIncludingTax ? item.finalPriceInclTax.text : item.finalPrice.text}
                    </span>
                  </div>
                )}
                <div className="md:hidden mt-2 flex justify-end">
                  <Quantity qty={item.qty} api={item.updateQtyApi} disabled={item.manageRegistrations === 1} />
                </div>
              </td>
              <td className="hidden md:table-cell">
                <Quantity qty={item.qty} api={item.updateQtyApi} disabled={item.manageRegistrations === 1} />
              </td>
              <td className="hidden md:table-cell">
                <span>{priceIncludingTax ? item.lineTotalInclTax.text : item.lineTotal.text}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {modal.state.showing && editingRegistration && (
        <div className={modal.className} onAnimationEnd={modal.onAnimationEnd}>
          <div
            className="modal-wrapper flex self-center justify-center items-center"
            tabIndex={-1}
            role="dialog"
          >
            <div className="modal">
              <Form
                id="editParticipantForm"
                action={editingRegistration.editApi}
                method="PATCH"
                submitBtn={false}
                onSuccess={() => {
                  modal.closeModal();
                  setEditingRegistration(null);
                }}
                onStart={() => setLoading(true)}
                onComplete={() => setLoading(false)}
                onError={(e: any) => { toast.error(e.message); }}
                isJSON
              >
                <EditParticipantForm
                  registration={editingRegistration}
                  setRegistration={(updated) => setEditingRegistration(updated)}
                  loading={loading}
                  onCancel={() => {
                    modal.closeModal();
                    setEditingRegistration(null);
                  }}
                  onSubmit={async () => {
                    // Checked again by the server (#225); on an error the
                    // modal stays open so the parent can correct it.
                    if (await updateRegistration(editingRegistration)) {
                      modal.closeModal();
                      setEditingRegistration(null);
                    }
                  }}
                  fields={editingFields}
                />
              </Form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
