export interface Price {
  value: number;
  text: string;
}

export interface CartItemRegistration {
  cartItemRegistrationId?: string;
  cartItemId?: string;
  firstName: string;
  lastName: string;
  extraData?: string;
  editApi: string;
  removeApi: string;
}

export interface CartItem {
  cartItemId: string;
  thumbnail?: string;
  qty: number;
  productName: string;
  productSku: string;
  // Title of the chosen product variant (e.g. a camp week)
  variantTitle?: string | null;
  // The variant has a member price: ask for a membership number (ADR-0006)
  hasMemberPrice?: boolean;
  // The line pays the member price; regularPrice is the variant's normal price
  memberPriceApplied?: boolean;
  regularPrice?: Price;
  regularPriceInclTax?: Price;
  productCustomOptions?: string;
  productUrl: string;
  productPrice: Price;
  productPriceInclTax: Price;
  finalPrice: Price;
  finalPriceInclTax: Price;
  lineTotal: Price;
  lineTotalInclTax: Price;
  removeApi: string;
  updateQtyApi: string;
  manageRegistrations?: number;
  registrations: CartItemRegistration[];
  errors: string[];
}

export interface ParticipantCheckoutField {
  code: string;
  label: string;
  type: 'text' | 'date' | 'select';
  required: boolean;
}

export interface CheckoutSetting {
  priceIncludingTax: boolean;
  participantCheckoutFields?: string;
}

export interface PaymentMethodOption {
  [key: string]: unknown;
  selected: boolean;
}
