# A customer updates their own participant's answers when registering

ADR-0009 let an answer only fill the participant's when that was still empty, so the organiser's edits win. Since then, a customer with an account can overwrite those answers on the account page anyway, and the product page now prefills the answers of a participant the customer picks. If registering only filled empty answers, a changed answer, such as new allergies, would reach the registration but not the participant, and the next registration would prefill the old one. So when a logged-in customer places an order for one of their own participants, the answers they entered replace the stored ones. A field asked for that camp and left empty clears the stored answer, because it was prefilled. Fields not asked for that camp stay as they are. When one order registers the same participant more than once, the last registration wins. A hidden field, such as the national number, that is posted unchanged as shown keeps what is stored.

Guest orders and orders an organiser creates in the admin still only fill empty answers. A guest is recognised only by the email address they type, so anyone could otherwise overwrite another family's data.

## Considered Options

- **Keep "fill only when empty" for everyone (ADR-0009).** Rejected: prefilled answers would go stale, and it didn't protect anything the customer couldn't already change on the account page.
- **A "save to my participant" checkbox, like a saved address in checkout.** Rejected: an extra choice on every registration, while the answers are about the participant and not about one camp.
- **Update at add-to-cart.** Rejected: an abandoned cart would change the participant.
