# 12 — Direct purchases and site costs

Built in P22. Screens «شراء مباشر» (section المشتريات › شراء خامة) and «مصاريف وتقارير المواقع» (section المواقع). Rules agreed with the product owner on 2026-12-11.

## Cost

- **SC-1** A cost belongs to one site and is paid by one `SITE_COST` movement of the cash ledger (spec 11). The amount, the payer and the recorder live on the movement. The cost adds the site, the type, what was bought, the spending date, and optional items and photos.
- **SC-2** The type is «خامات» or an expense type from the editable list in التكويدات (يوميات عمال، نقل and نثريات at first).
- **SC-3** «اشتريت إيه ومنين» is required. Catalog items are optional and only for «خامات». Each item has a quantity and a line total, its name and unit are kept as they were that day, and the amount is then the sum of the lines.
- **SC-4** The spending date is today or earlier in Cairo. Periods and the history use it. The ledger keeps the recording time.
- **SC-5** Nobody approves a cost. It leaves the عهدة or the treasury as soon as it is recorded. A عهدة may go negative, a treasury may not.
- **SC-6** A cost is corrected by reversing its movement (`treasuries.reverse`). It then leaves every total and stays in the history, marked «اتعكس».
- **SC-7** Invoice photos are optional, up to five per cost. They can be added later by the person whose عهدة paid or by `siteCosts.record` holders. They can't be removed. A failed upload never undoes the cost.

## Screens

- **شراء مباشر.** The person records a cost from their own عهدة for a site in their scope, sees their balance, and sees every cost paid from their عهدة, including those accounting recorded.
- **مصاريف وتقارير المواقع.** Lists the sites in scope with what was spent on each. A site answers, for all time or any period: the total, who paid it (each person's عهدة and each treasury, with amount and number of operations), what it was spent on, and the full history, filterable by payer. `siteCosts.record` holders record a cost there from a treasury or from anyone's عهدة.
- **Priced requests** appear beside the total and never inside it, with their delivery fees on a separate line, because requests have no supplier invoices until P23. They need `requests.view` and `requests.viewPrices`, and use the spending report's rules.

## Permissions

| Key | Allows | Requires |
|---|---|---|
| `directPurchases.view` | Open شراء مباشر and record from one's own عهدة | — |
| `siteCosts.view` | See the costs of the sites in scope and who paid them | — |
| `siteCosts.record` | Record a cost from a treasury or anyone's عهدة | `siteCosts.view`, `treasuries.view`, `custodies.view`, `custodies.viewAll` |
| `expenseTypes.view` / `.create` / `.edit` / `.delete` | The expense types list | `masterData.view`, and `.view` for the others |

## API

Under `/api/v1`: `GET|POST /direct-purchases`, `GET /direct-purchases/options`, `POST /direct-purchases/:id/images`, `GET /site-costs/sites`, `GET /site-costs/sites/:id`, `GET /site-costs/sites/:id/entries`, `GET /site-costs/options`, `GET /site-costs/people`, `POST /site-costs`, `POST /site-costs/:id/images`, and `/expense-types` with the same routes as `/units` except reading one record.
