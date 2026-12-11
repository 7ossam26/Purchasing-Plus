# 10 — ERP structure: sections inside sections

Agreed with the product owner on 2026-12-11. Purchasing+ grows from one purchase-request cycle into a contractor ERP. This file fixes **where everything lives** and records the business rules agreed so far. P20 builds the structure only; each later phase fills one part of it.

## The tree

The user opens the system, picks a section, then keeps choosing until reaching a screen. `packages/shared/src/permissions/sections.ts` is the only definition of this tree. Hubs, route guards and breadcrumbs are derived from it.

| Section | Holds | Path | State |
|---|---|---|---|
| **المشتريات** | | `/procurement` | hub |
| ├ شراء خامة | | `/procurement/materials` | hub |
| │ ├ طلبية | The request cycle of specs 02 and 03, unchanged | `/requests` | working |
| │ └ شراء مباشر | A purchase without a request (spec 12) | `/procurement/materials/direct` | working |
| ├ توريد | Direct agreements with suppliers | `/procurement/supply` | planned |
| └ توريد وتركيب | Agreements that include installation | `/procurement/supply-install` | planned |
| **المخزون** | | `/inventory` | hub |
| ├ الأصناف | The catalog (spec 04) | `/catalog` | working |
| ├ الأرصدة والأماكن | Quantities per place | `/inventory/stock` | planned |
| └ نقل وتأكيد استلام | Transfers between places | `/inventory/transfers` | planned |
| **مستخلصات الموردين والمقاولين** | Invoices, payments and balances | `/supplier-accounts` | planned |
| **الخزن والعهدات** | | `/finance` | hub |
| ├ الخزن | Company cash accounts (spec 11) | `/finance/treasuries` | working |
| └ العهدات | Cash held by a person (spec 11) | `/finance/custodies` | working |
| **المواقع** | | `/sites` | hub |
| ├ بيانات المواقع | The sites record manager | `/master-data/sites` | working |
| └ مصاريف وتقارير المواقع | Cost per site and who paid it (spec 12) | `/sites/costs` | working |
| **التقارير** | Spec 06 | `/reports` | working |
| **التكويدات** | Spec 04 | `/master-data` | working |
| **الإدارة** | Users, roles, settings, data, support tools | `/admin` | hub |

Rules:

- **ST-1** A hub has no permission key. It appears, and its URL opens, for anyone who can open at least one screen below it.
- **ST-2** Every screen, planned ones included, has its own `.view` key. Whoever is granted a screen can open it; nobody else sees it (AC-8).
- **ST-3** A planned screen shows «قريبًا» on its tile. A hub shows it too while nothing inside it works. The screen's page says what it will hold. It has no buttons and no sample data.
- **ST-4** URLs of working screens don't change when they move in the tree, so notifications and saved links keep working.
- **ST-5** Home shows the heading row, then the sections, then «محتاج مني».
- **ST-6** The purchasing workspace (`/purchasing`) is a tab beside the requests list, for holders of a `purchasing.*` key. It has no tile.
- **ST-7** Hubs, planned screens, the requests list and the purchasing workspace show a breadcrumb back to every parent hub.

## Agreed business rules

These guide the phases. P20 implements none of them. الخزن والعهدات were built in P21 (spec 11), and شراء مباشر and site costs in P22 (spec 12).

- **Three ways to buy.** شراء خامة is usually paid in full, but not always. توريد and توريد وتركيب are paid in parts against a running supplier account, following ERP-V2's supplier accounts.
- **شراء مباشر.** A person, such as a site engineer, buys without submitting a request. The amount is deducted from that person's عهدة and counted as a cost of the site.
- **توريد** starts with a direct agreement with the supplier. It needs no engineer request.
- **Order and invoice are different documents.** A purchase order says what was asked for. A purchase invoice records what is owed. Debt and percentages come from the invoice, never from the order.
- **Percentage.** Paid percentage = paid ÷ invoice total. Example: goods worth 100,000 on site X with 50,000 paid is 50%, with 50,000 remaining. Each payment raises it until 100%. توريد وتركيب uses the same rule; the progress of the work is not recorded.
- **الخزن والعهدات.** Every movement of money goes through a treasury or a عهدة. Decided on 2026-12-11:
  - A عهدة can go negative: a person may spend more than they hold, and the company then owes them the difference.
  - The accountant hands over a عهدة and picks the treasury it comes from. The amount leaves that treasury and is added to the person's عهدة. In code this is a permission key, never a role name (AC-1).
  - The accountant also settles it. What the person still holds returns to a treasury the accountant picks, and a negative عهدة is paid from one.
  - A treasury can't go below zero.
- **المخزون.** A place is a store, an office or a site. A transfer is not complete until the receiver confirms it. A site is the last stop: goods confirmed there have arrived for good.
- **المواقع.** Each site shows what was spent on it and its own reports.

## Decisions for the coming phases

Answered by the product owner on 2026-12-11.

**P23 — توريد, purchase invoices and supplier accounts**

- Accounting records a request's invoice. The amount is prefilled from the supply order and can be changed.
- Anyone who holds the توريد screen's key can record a supply agreement, whether purchasing or an engineer. It needs no approval.
- One agreement can be delivered in several batches with several invoices.
- A down payment can be made before any invoice exists. The percentage is then paid ÷ agreement total, and invoices absorb the down payment as they arrive.
- A supplier is paid from a treasury or from a عهدة.
- A supplier can have an opening balance for debts older than the system.
- The invoice amount is final and includes discounts and tax. A return reduces the supplier's account.

**P24 — توريد وتركيب**

- Postponed by the owner until its requirements are ready. Its place in the tree and its `supplyInstall.view` key stay. P23 must leave room for it: an agreement and a supplier account shouldn't assume materials only.

**P25 — المخزون**

- When less arrives than was sent, the receiver records what arrived and the difference stays open on the sender until it is resolved.
- Goods confirmed at a site count as spent on it and are not tracked there. A surplus can return to a store.
- A purchase can go to a store or an office instead of a site. The place is chosen when buying.
- Each store and office names the people who confirm receipt there. At a site, its engineers confirm.
- Each place can start with an opening count.

**P26 — Site reports**

- At any time, a site must show its total and a history of who spent what, from which عهدة or treasury. P22 covers direct costs. Supplier invoices and transfers join the same answer in P23 and P25.
- Goods moved from a store to a site are charged at their actual purchase price, whether they came from a direct purchase or a request.
- Delivery fees are charged to the site on a separate line.
- A site can have an optional budget, with a warning as spending approaches it.
