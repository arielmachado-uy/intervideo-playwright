// Data for the fake checkout. The card numbers are the app's test cards (see "Paywall" in app/README.md).
export type CheckoutDetails = {
  nameOnCard: string;
  cardNumber: string;
  expiry: string;
  cvc: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
};

/** The app's test card that the fake payment provider always declines. */
export const DECLINED_CARD_NUMBER = '4000 0000 0000 0002';

/** Accepted by the checkout. Spread it and change one field to build a failing case. */
export const validCheckout: CheckoutDetails = {
  nameOnCard: 'Vera Viewer',
  cardNumber: '4242 4242 4242 4242',
  // Must be in the future: the checkout rejects expired cards.
  expiry: '12/40',
  cvc: '123',
  address: '123 Stream Street',
  city: 'Montevideo',
  postalCode: '11300',
  country: 'Uruguay',
};
