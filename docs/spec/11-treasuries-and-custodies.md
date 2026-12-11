# 11 — Treasuries and عهدات

Built in P21. Section «الخزن والعهدات» of spec 10. Rules agreed with the product owner on 2026-12-11.

## Ledger

- **CA-1** Every movement of money is one `CashMovement` row with an amount, a source and a destination. Each side is a treasury, a person's عهدة, or empty when money enters or leaves the company. The database checks that each movement type has its allowed shape.
- **CA-2** Balances are never stored. A balance is the sum of the rows that touch the account.
- **CA-3** Rows are append-only, enforced by a database trigger. A mistake is corrected with a reversing movement that requires a reason. A movement can be reversed once, and a reversal can't be reversed.
- **CA-4** A treasury never goes below zero, whichever movement would cause it. Money writes hold the exclusive access lock, so two simultaneous withdrawals can't spend the same money.
- **CA-5** A عهدة may go negative. The company then owes the person the difference. The screens say it in words («معاه» / «ليه عند الشركة»), never with a minus sign alone.
- **CA-6** Each form sends a `requestKey`. Resending the same key and details returns the first movement. The same key with other details is refused (409).

| Type | From | To |
|---|---|---|
| `OPENING` رصيد افتتاحي | — | treasury |
| `DEPOSIT` إيداع | — | treasury |
| `WITHDRAWAL` سحب | treasury | — |
| `TRANSFER` تحويل | treasury | treasury |
| `CUSTODY_HANDOVER` تسليم عهدة | treasury | person |
| `CUSTODY_RETURN` تصفية, the person returns the remainder | person | treasury |
| `CUSTODY_PAYOUT` تصفية, the company pays the difference | treasury | person |
| `SITE_COST` شراء مباشر or مصروف موقع (spec 12) | treasury or person | — |
| `REVERSAL` عكس حركة | the original's destination | the original's source |

Deposits and withdrawals require a «البيان» that says where the money came from or went.

## Treasuries

- A treasury has a unique name, an optional opening balance and an active flag. It is never deleted.
- Only an empty treasury can be stopped. A stopped treasury accepts no movement, reversals included, until it is restarted.

## عهدات

- Each person has one running عهدة. Anyone with an active account can receive one, except support accounts.
- **Handover (تسليم).** The accountant picks the person, the treasury and the amount. The money leaves the treasury and enters the عهدة in the same movement.
- **Settlement (تصفية).** Brings the عهدة to zero through a treasury the accountant picks: the person returns what they hold, or is paid what they are owed. The request carries the balance shown on screen and is refused if it has changed since.
- A stopped account can't receive a handover. Its عهدة can still be settled.
- A عهدة is spent on sites through direct purchases and site costs (spec 12).

## Permissions

| Key | Allows | Requires |
|---|---|---|
| `treasuries.view` | Treasuries, balances and movements | — |
| `treasuries.manage` | Add, rename, stop and restart | `treasuries.view` |
| `treasuries.move` | Deposit, withdraw, transfer | `treasuries.view` |
| `treasuries.reverse` | Reverse any cash movement | `treasuries.view` |
| `custodies.view` | The screen, showing the person's own عهدة | — |
| `custodies.viewAll` | Everyone's عهدة | `custodies.view` |
| `custodies.handOver` | تسليم عهدة | `custodies.view`, `custodies.viewAll`, `treasuries.view` |
| `custodies.settle` | تصفية عهدة | `custodies.view`, `custodies.viewAll`, `treasuries.view` |

Treasuries and عهدات belong to the company, so site scope doesn't apply to them. Someone else's عهدة returns 404 without `custodies.viewAll`. A treasury's log names the people it paid, and a person's own log names the treasuries. Neither shows the other account's balance.

## API

Under `/api/v1`: `GET|POST /treasuries`, `GET|PATCH /treasuries/:id`, `GET /treasuries/:id/movements`, `POST /treasuries/movements`, `POST /treasuries/movements/:id/reverse`, `GET /custodies`, `GET /custodies/people`, `GET /custodies/me`, `GET /custodies/me/movements`, `GET /custodies/:id`, `GET /custodies/:id/movements`, `POST /custodies/:id/handovers`, `POST /custodies/:id/settlements`.
