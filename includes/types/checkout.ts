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
  // Name of the chosen product variant, its options (e.g. "Week 1 – zomer 2027")
  variantLabel?: string | null;
  // The participant fields asked for this item's variant (#225)
  participantFields?: AskedParticipantField[];
  // The registration fields asked, after the participant fields
  registrationFields?: AskedParticipantField[];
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

// A participant field asked when a participant is registered (#225,
// ADR-0009), as GraphQL's AskedParticipantField gives it.
export interface AskedParticipantField {
  code: string;
  label: string;
  type: 'text' | 'long_text' | 'date' | 'choice' | 'yes_no';
  options: string[];
  placeholder?: string | null;
  required: boolean;
  // The plugin draws the input: core only places an Area
  drawnByPlugin: boolean;
}

export interface CheckoutSetting {
  priceIncludingTax: boolean;
}

export interface PaymentMethodOption {
  [key: string]: unknown;
  selected: boolean;
}
