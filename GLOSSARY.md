# evercamps

A platform where parents find camps, register their children and pay for them, and where organisers run the camps.

## Language

### Shop

**Storefront**:
The public part of the shop where customers browse, register and pay. The admin, where organisers manage the shop, is not part of it.
_Avoid_: Frontend, website, front store

**Offline storefront**:
A storefront the organiser has switched off, before launch or during maintenance. Visitors see only a page saying the shop is not available yet. Organisers who are logged in to the admin still see and use the real storefront.
_Avoid_: Shop in construction, maintenance mode, under construction

### Catalog

**Product**:
Something that can be booked, usually a camp. It holds what all its variants have in common, and the values a new variant starts with.
_Avoid_: Configurable product, parent product

**Display order**:
The order in which the organiser wants products to appear on the storefront. The organiser drags the products into this order, which gives each product a whole number from 0 up; lower numbers come first, and products with the same number show newest first. A product starts at 10, so the organiser can move products ahead of the rest without renumbering them. There is one display order for all products, and every storefront page that lists products follows it unless the customer sorts by something else, such as price.
_Avoid_: Position, sort order, ranking, manual sort

**Variant**:
One bookable option of a product, such as a camp week, with its own price and seats. Every product has at least one. A new variant starts with its product's values; after that it keeps its own. A variant is named by its variant attribute values, such as "Week 1 – zomer 2027"; it has no name of its own. When a product has more than one variant, each one has variant attribute values that set it apart from the others. A product's only variant may have none, and is then shown by the product's name alone.
_Avoid_: Variant group, child product, sibling product, configurable product, variant title

**Stock**:
How many more of a product's variants can still be sold. For a camp each unit is a seat, which one registration takes; for anything else, such as merchandise, each unit is one item. Only variants that are enabled and not yet past count. A product that does not manage its stock has no stock: it can be sold without limit.
_Avoid_: Inventory, qty, capacity

**Sold out**:
A product or variant that customers can't book right now, because no stock is left or because the organiser switched it off. A product is only sold out when all of its variants that can be offered are. A product whose variants are all past or disabled is not sold out; it is no longer offered, and the storefront doesn't list it. An organiser can still add registrations to a sold-out variant.
_Avoid_: Out of stock, unavailable

**Attribute group**:
A kind of product, such as "Day camp", "Overnight camp" or "Merchandise". It decides which product attributes and variant attributes a product of that kind can have. Every product belongs to exactly one.
_Avoid_: Attribute set, product type, variant group

**Variant attribute**:
An attribute whose value tells the variants of one product apart, such as week. It is never filled in on the product itself.
_Avoid_: Variant group attribute, variant option

**Product attribute**:
An attribute that describes the whole product and is the same for all of its variants. It is never used to tell variants apart.

**Age range**:
The ages a product is meant for, such as 6 to 12 years. A product says which ages it accepts; a participant of another age should not be registered.
_Avoid_: Age group, age category, age limit

**Member price**:
The price of a variant for a registration with a membership. A new variant starts with its product's member price. A variant without one costs the same for everyone.
_Avoid_: Member discount, club price

### Registration

**Customer**:
The person who books and pays, usually a parent, with or without an account. A customer is recognised by their email address and exists from their first order on, even if they never created an account. A customer manages one or more participants. A customer usually gives a phone number so the organiser can reach them about their registrations.
_Avoid_: Parent, user, member, guest

**Account**:
A customer who has set their own password and can log in to the storefront. A customer without an account gets one by setting a password through "forgot password".
_Avoid_: Login, user, registered customer

**Phone number**:
The number on which the organiser can reach a customer, for example when something urgent comes up during a camp. Every order placed in the storefront asks for one; an organiser who creates an order in the admin may leave it out.
_Avoid_: Telephone, mobile, GSM

**Participant**:
The person who attends a camp, usually a child. A participant belongs to one customer, and within that customer is recognised by first and last name: registering the same name again gives the same participant. Two customers who register the same child, such as separated parents, each have their own participant.
_Avoid_: Child, attendee, kid, surfer

**Participant field**:
Something the organiser wants to know about a participant, such as date of birth or national number, asked when the participant is registered. Each one is not asked, optional or required. Some come with evercamps or a plugin; the organiser can add their own. Some are only asked for certain camps. The answers belong to the participant, not to a camp: a customer with an account who registers one of their participants again gets them filled in, and what they then enter replaces them.
_Avoid_: Extra field, extra data, custom field, participant settings

**National number**:
The Belgian identification number of a participant or a payer, needed only for fiscal attests. Always handled as sensitive: kept no longer than needed and never shown in full except on the attests themselves.
_Avoid_: Rijksregisternummer, RRN, INSZ, NN

**Sensitive field**:
A participant field too private to leave the shop, such as a child's national number. The organiser sees and edits it on the participant, but it is never offered in an export. The field itself says whether it is sensitive; fields the organiser adds never are.
_Avoid_: Private field, hidden field, protected field

**Checkout field**:
Something asked once per order about the customer, such as the payer's national number. Unlike a participant field it is not about the participant, and only a plugin can add one.
_Avoid_: Participant field, payer field

**Registration**:
A participant's place on one variant, such as a specific camp week. Every registration comes from an order, also when an organiser adds it in the admin; a free place is an order with nothing to pay.
_Avoid_: Booking, enrolment, inscription

**Cancelled registration**:
A registration that no longer holds a place. Either its order was cancelled, so it was never paid, or its order was paid and the organiser cancelled it on its own, for example when a child falls ill. A registration on an order that isn't paid yet is not cancelled on its own: the organiser cancels the order, or takes it off an open order. Refunding an order never cancels its registrations, and cancelling a registration never cancels its order or refunds it. It is kept, together with its participant and the reason it was cancelled, so the order still shows who it was for. A cancelled registration is never restored: a participant who should get the place again gets a new registration through a new order.
_Avoid_: Deleted registration, removed registration, no-show

### Orders

**New order**:
An order that is placed but not paid yet. Its registrations already hold their seats.
_Avoid_: Pending order

**Open order**:
A new order the organiser created in the admin. The organiser can still add registrations for the same customer to it, or take one off, which changes what is owed. Once it is paid or cancelled it is no longer open.
_Avoid_: Draft order, pending order, admin cart

**Processing order**:
An order that is paid and still has something to ship, such as merchandise. An order with only registrations never is one.

**Completed order**:
An order that is paid in full, and shipped when it had something to ship. It stays completed when money is refunded; the refund shows in its payment status.
_Avoid_: Closed order

**Cancelled order**:
An order that was never paid and owes nothing, because the payment was abandoned, expired or cancelled, or because the organiser cancelled it. Its registrations are cancelled with it. A paid order is never cancelled, only refunded. A cancelled order is never reopened.
_Avoid_: Closed order, void order

**Refund**:
Money paid back on a completed order, in part or in full. It changes neither the order's status nor its registrations. It is never more than what is left: what was paid minus earlier refunds. A refund through a payment provider that confirms it later, such as Mollie, is pending until then and pays nothing back yet. An admin order is refunded outside the app, in cash or by bank transfer, and the refund is only recorded.

**Membership**:
A participant's membership of the organiser's club for one calendar year, shown by the membership number the customer enters when registering the participant. The organiser checks it.
_Avoid_: Member, lid, subscription

### Promotions

**Coupon**:
A discount a customer gets by entering its code in the storefront.
_Avoid_: Voucher, promo code, discount code

**Automatic discount**:
A discount the organiser sets up that applies without a code, as soon as an order meets its conditions. Never applied to an order the organiser creates in the admin.
_Avoid_: Cart rule, price rule, promotion rule

### Running a camp

**Camp day**:
One day between a variant's start date and end date on which the camp takes place.
_Avoid_: Session, date, occurrence

**Monitor**:
A staff member who runs a camp on site and takes attendance. A monitor is not an organiser and cannot manage the catalog or orders.
_Avoid_: Instructor, leader, teacher, coach

**Attendance**:
Whether a participant with a registration was present or absent on one camp day, recorded by a monitor.
_Avoid_: Presence, check-in, RSVP, tinker

**Absence notice**:
A customer telling the organiser in advance that a participant will not be there on a camp day.
_Avoid_: Sick note, cancellation, RSVP

### Admin

**Admin user**:
An organiser's login to the admin. Every admin user can do everything in the admin, except what needs Fiscal data.
_Avoid_: Staff account, backend user

**Fiscal data**:
The permission to produce full national numbers: export the Belcotax file, download attest PDFs, create corrections and read the audit log. Only the admin users on its list have it, and only they can change the list; while nobody is on it, nobody has it and any admin user can add the first person.
_Avoid_: Fiscal role, attest permission, GDPR role

**Audit log**:
The record of who exported, downloaded, edited or cleared national numbers, when, and whose they were, never the number itself. Only admin users and the system are logged, not customers changing their own. Only admin users with Fiscal data can read it, and it is cleared together with the people it is about.
_Avoid_: History, activity log, access log

**Admin invitation**:
An email inviting someone to become an admin user, with a link to set their own password. The link works once and expires after 7 days; an admin can resend it (a new link, valid 7 more days) or revoke it. The admin user only exists once the invitation is accepted.
_Avoid_: Admin registration, user signup
