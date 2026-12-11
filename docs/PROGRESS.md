# Progress log

Codex appends one section per phase. Newest at the bottom. Keep each section short: it's read at the start of every later phase.

## Template

```
## Pxx — <name> (YYYY-MM-DD)
Built:
- …
Key files/modules:
- …
Decisions made (not in the spec):
- …
Deferred / follow-ups:
- …
Open questions:
- …
```

## Open questions (running list)

_None yet._

## P00 — Monorepo scaffold (2026-11-20)
Built:
- pnpm workspace, strict TypeScript, ESLint, Prettier, Vitest projects with v8 coverage, and architecture guardrails with failing fixtures.
- Express API with validated environment, database-backed health check, public errors, Prisma extension migration, and test database helpers.
- Arabic RTL React placeholder with Vite proxy; PostgreSQL 17 development Compose service and GitHub Actions CI.
- Verified install, lint, typecheck, build, 8 tests, coverage thresholds, and the dev proxy. Docker was unavailable locally, so database tests used an isolated PostgreSQL 18 instance; CI uses PostgreSQL 17.
Key files/modules:
- Root workspace/tooling configs, `docker-compose.yml`, `docker/postgres-init/`, `.github/workflows/ci.yml`.
- `apps/api/src/{app,server,config,middleware,test}/`, `apps/api/prisma/`, `apps/web/src/`, `packages/shared/src/`, `packages/shared/test/`.
Decisions made (not in the spec):
- Shared builds with `tsc` before dev/tests; package exports use built JavaScript and source TypeScript types.
- Prisma 7.10.1 is the current stable major; Prisma 8 is a release candidate. `@prisma/adapter-pg` supplies its PostgreSQL driver.
- Extra scaffold tooling: `tsx` runs API TypeScript in development, `eslint-plugin-import-x` checks import order with ESLint 10, and `@tailwindcss/vite` integrates Tailwind v4.
- Development defaults come from `apps/api/.env.example`; an optional ignored `.env` can override them. `DATABASE_URL_TEST` is required by test helpers, not by production startup.
Deferred / follow-ups:
- Domain models, authentication, UI design, and the production Docker image belong to later phases.
- Run the exact Compose command on a machine with Docker; this host has no Docker CLI.
Open questions:
- None.

## P01 — Access control core (2026-11-20)

Built the shared permission and module registries, seven access-control models, six editable seed roles, superadmin bootstrap, database sessions, scoped administration APIs and append-only audit history. Apply migrations with `pnpm --filter api prisma migrate deploy` with `DATABASE_URL` set before starting the API. The API test project deploys migrations to `DATABASE_URL_TEST` before running.

All endpoints below use the `/api/v1` prefix. Mutations require the configured public Origin, including login and logout.

| Area | Endpoints |
|---|---|
| Session | `POST /auth/login`, `POST /auth/logout`, `GET /me`, `POST /me/password` |
| Users | `GET /users`, `POST /users`, `PATCH /users/:id` (including active state), `POST /users/:id/reset-password` |
| Roles | `GET /roles`, `GET /roles/:id`, `GET /roles/assignable-keys`, `POST /roles`, `PATCH /roles/:id`, `DELETE /roles/:id` |
| Sites | `GET /sites`, `POST /sites`, `PATCH /sites/:id`, `DELETE /sites/:id` (deactivation) |
| Support | `GET /system/superadmins`, `POST /system/superadmins`, `PATCH /system/superadmins/:id`, `POST /system/superadmins/:id/reset-password` |
| Audit | `GET /system/audit-log` with `from`, `to`, `userId`, `entity`, `action`, pagination and per-row signature verification |

**Contract for later phases.** `requireSession` attaches `req.viewer = { userId: number, isSuperadmin: boolean, permissions: Set<PermissionKey>, siteScope: 'ASSIGNED' | 'ALL', siteIds: number[] }`. Use `requirePermission(...keys)` for all keys or `requireAnyPermission(keys)` for alternatives. Apply `siteWhere(viewer)` to rows with a `siteId` and `assertSiteInScope(viewer, siteId)` to individual records (404 outside scope). The role name in `/me` is for display. A superadmin has ALL scope. An ASSIGNED viewer with no sites has an empty site filter.

**Implementation decisions.** Integer IDs, normalized lowercase usernames, HMAC digests of opaque session tokens, and a 30-second permission cache that checks user and role versions on every request. Access-control writes serialize under a PostgreSQL transaction lock and recheck grants before writing. Managers can administer accounts only within their own grant and site scope, including password resets. Password changes revoke all sessions. Audit signatures cover the event timestamp, action, entity, entity ID, actor ID, actor label and client IP. PostgreSQL rejects updates and deletes of audit rows.

**Dependencies and verification.** The API uses `@node-rs/argon2` for argon2id, `helmet` for security headers and `express-rate-limit` for the per-client login limit (40 requests per 15 minutes). Shared request schemas use Zod. Lint, typecheck, API build, 20 Vitest tests and coverage gates passed on an isolated PostgreSQL 18 database. The built API also passed bootstrap, login and profile checks over HTTP.

**Deferred.** Catalog and settings seeds belong to their respective phases. Configure trusted proxy addresses at deployment so the login limiter and audit IP reflect the client behind the reverse proxy.

## P02 — Web foundation (2026-11-20)

Built the Cairo RTL theme, brand assets, three shells, login and account actions, permission guards, system pages and registry-driven home. The shared package exports Cairo formatters, namespaced Arabic copy and presentation metadata for request statuses, displayed stages, item states and urgency.

| Primitive | Main props or interface |
|---|---|
| `Logo` | Inline mark and LTR-isolated wordmark |
| `Button` | `variant`, `loading`, `iconOnly` and native button props |
| `Field` | `label`, `hint`, `error`, `required` and a render function receiving accessible control props |
| `Input`, `Textarea`, `Select`, `NumberInput` | Native props. NumberInput uses a decimal string `value` and `onValueChange`. |
| `Modal` | `open`, `title`, `onClose`, optional `description`, `icon`, `drawer` and `dismissible`. Mark an element with `data-initial-focus` to focus it on open. |
| `useConfirm`, `usePrompt` | Promise-based dialogs with a title, optional description, action label and tone. Prompts accept `mode: 'reason'` and return a string or `null`. |
| `Toast`, `Chip`, `StatusChip` | One RTL Sonner host. Chips take `tone` and `icon`, status chips take `status` and optional `count`. |
| `ChipSelect`, `SelectableCard`, `ToggleRow` | Controlled multi-select, radio selection and switch. All take labels and change handlers. |
| `Tabs` | Controlled segments with content or route links, with optional tab counts. |
| `Skeleton`, `EmptyState` | Skeleton takes a size class. EmptyState takes a title and optional description, icon and action. |
| `DataTable`, `Pagination` | Table takes a caption, columns, rows, row key, state and recovery props, optional actions and dense mode. Pagination takes page, page size, total and change handler. |
| `ActionBar`, `useLeaveGuard` | Bar takes primary, secondary and overflow actions, each with optional progress and a blocking reason. Leave guard takes the dirty flag. |

**App contract.** `SessionProvider` reads P01's `/me` endpoint and refreshes quietly on navigation at 10-second intervals. Check `useCan(key)` and `useCanOnSite(key, siteId)` before rendering controls. Routes can wrap their content in `ProtectedRoute` with an `anyOf` permission list. Login restores the original local URL. The login page includes the 15-minute wait guidance alongside P01's generic credentials error. The standard shell reserves the notification slot for the inbox phase.

**Dependencies and verification.** `@fontsource-variable/cairo` bundles Cairo locally, `lucide-react` supplies the icons, and Sonner handles toasts. `pnpm --filter web icons` uses Sharp to regenerate the PNGs from the brand SVG. Lint, typecheck, 35 Vitest tests and the production web build passed. Chromium exercised real login/logout, return URLs, admin navigation, dialogs and the gallery at 360 px and 1440 px. The production bundle excludes the gallery route.

**Deferred.** Registry destinations have guarded placeholders for later modules. The home inbox is reserved for P14.

## P03 — Admin console (2026-11-20)

Built the users, roles, role editor and settings screens in the Admin shell, plus the sites record manager at `/master-data/sites`. The account menu already called `POST /me/password`. The role editor uses the shared dependency closure and validator, and users see server guard messages with their recovery text.

- **API and shared modules.** The settings migration adds a singleton seeded on API startup. `GET /api/v1/settings` requires a session and `PUT /api/v1/settings` requires `settings.manage`. Writes validate both message templates and the aging range, and audit the update in the same transaction. `GET /api/v1/users/options` supplies scoped sites and assignability flags for the users page. Shared validation and preview substitution live in `packages/shared/src/settings.ts`.
- **Web modules.** Lazy routes in `apps/web/src/pages/admin/` use the module registry, shared Arabic copy, and existing controls. Copying a role replaces the editor's selected permissions with the source's grantable keys and retains the destination's name, description and scope. The Admin sidebar links to Sites under «التكويدات» pending the P05 hub tile.
- **Verification.** Lint, typecheck, 57 Vitest tests, coverage gates and production builds passed. Chromium at 360 px verified site creation, role creation and assignment as the seeded administrator, and settings preview and save. The assignee's existing session gained site access on its next API request. Local database verification used isolated PostgreSQL 18 because Docker's engine was unavailable.
- **Deferred.** The P05 master-data hub and P17 audit viewer remain later work. The record managers use database-assigned IDs on save. A guaranteed pre-save ID preview would require reserving an identifier when the form opens.

## P04 — Catalog API (2026-11-21)

Built the tree, attributes, units, items, and suppliers APIs in `apps/api/src/modules/`. The catalog migration adds materialized paths, per-category code sequences, trigram indexes, and the price-history table. Startup seeds the five categories and 11 units once. Every mutation writes a signed audit row in the same transaction. Shared request schemas, Arabic normalization, and Egyptian mobile helpers live in `packages/shared/src/catalog/`. No dependencies were added.

All endpoints are under `/api/v1`.

| Area | Endpoints |
|---|---|
| Tree | `GET /catalog-tree/categories`, `GET /catalog-tree/nodes/:id`, `GET /catalog-tree/nodes/:id/children`, `POST /catalog-tree/categories`, `POST /catalog-tree/nodes`, `PUT /catalog-tree/nodes/order`, `PATCH /catalog-tree/nodes/:id`, `POST /catalog-tree/nodes/:id/move`, `POST /catalog-tree/nodes/:id/deactivate`, `DELETE /catalog-tree/nodes/:id` |
| Catalog and picker | `GET /catalog/categories`, `GET /catalog/nodes/:id`, `GET /catalog/nodes/:id/children`, `GET /catalog/nodes/:id/items`, `GET /catalog/items/:id`, `GET /catalog/search?categoryId=&q=`, `POST /catalog/items`, `PATCH /catalog/items/:id`, `POST /catalog/items/:id/move`, `DELETE /catalog/items/:id` (deactivate) |
| Attributes | `GET /attributes`, `GET /attributes/:id`, `POST /attributes`, `PATCH /attributes/:id`, `POST /attributes/:id/deactivate`, `DELETE /attributes/:id` |
| Options | `POST /attributes/:id/options`, `PUT /attributes/:id/options/order`, `PATCH /attributes/:id/options/:optionId`, `POST /attributes/:id/options/:optionId/deactivate`, `DELETE /attributes/:id/options/:optionId` |
| Node defaults | `GET /nodes/:id/attributes`, `PUT /nodes/:id/attributes`, `GET /nodes/:id/effective-attributes` |
| Units | `GET /units`, `GET /units/:id`, `POST /units`, `PATCH /units/:id`, `POST /units/:id/deactivate`, `DELETE /units/:id` |
| Suppliers | `GET /suppliers` (optional `categoryId` selects active suppliers), `GET /suppliers/:id`, `POST /suppliers`, `PATCH /suppliers/:id`, `POST /suppliers/:id/deactivate`, `DELETE /suppliers/:id` |

- **Browsing.** The picker uses `catalog.view` alone. An inactive ancestor hides its branch from the picker. Item reads accept `includeInactive=true` with `masterData.view`. Folder results count immediate groups and all items in the subtree and supply an empty `coverThumbs` array. Paginated endpoints use `page` and `pageSize`. Search matches normalized substrings in names, codes, and attribute values within the selected category.
- **Writes.** Reactivate through the resource's `PATCH` endpoint with `{ "isActive": true }`. Reorder requests send the complete sibling or option ID list, including inactive entries. `parentId: null` selects categories for reordering. Effective defaults keep the first occurrence of each active attribute from root to leaf. Item writes take `{ attributeId, value }` entries with text strings, decimal strings, or SELECT option IDs. Renaming a selected option refreshes affected search text in the same transaction.
- **Open questions.** Category deletion returns 409 while suppliers are linked. If automatic unlinking is desired for suppliers with several categories, define that rule before changing the guard. Unit labels are currently limited to NUMBER attributes.
- **Deferred.** P05 owns the UI, P06 owns images and thumbnails, and P12 writes and exposes prices. Recent items and «أخرى» conversion depend on request data. Item detail exposes a null price placeholder to callers holding `requests.viewPrices`.
- **Verification.** Lint, typecheck, 154 Vitest tests, and coverage gates passed on an isolated PostgreSQL 18 instance because the Docker engine was unavailable. The HTTP tests cover permission and validation checks for every endpoint, moves through more than six levels, and 50 concurrent creates with consecutive codes. An Arabic substring query could use the GIN trigram index on the test database's Arabic locale.

## P05 — Master data UI and explorer (2026-11-21)

- **Built.** The permission-gated hub links to the catalog, category tree, attributes, units, suppliers and the P03 Sites manager. The explorer has sticky breadcrumbs, folder rows and tiles, material swatches, category-wide search, directional view transitions and recovery states. The tree supports desktop drag reorder and phone move buttons. The item editor inherits defaults on creation and guards unsaved edits. The supplier form validates and formats Egyptian mobile numbers with the shared helpers.
- **Modules.** The explorer, item editor, node picker and catalog actions live in `apps/web/src/features/catalog/`. The hub, item detail and manager routes are in `apps/web/src/pages/master-data/`. Arabic copy lives in `packages/shared/src/i18n/ar.ts`.
- **Explorer contract for P09.** Use `<Explorer mode="pick" nodeHref={nodeHref} onPickItem={onPickItem} onAddOther={onAddOther} />` inside the request workspace. The router parameter is `:nodeId`. The caller's `nodeHref(nodeId: number): string` should build `/requests/:requestId/add/node/:nodeId`. The item callback receives the `CatalogItem` DTO from `apps/web/src/lib/api/catalog.ts`. The «أخرى» callback receives the open folder ID. The caller owns request item entry and persistence. Pick mode uses `catalog.view` with active-only data. Management mode uses `<Explorer mode="manage" />` and routes at `/catalog` and `/catalog/node/:nodeId`.
- **API and decisions.** Folder reads accept guarded `includeInactive=true`. Item lists and search accept an `active` filter before pagination. Item editor choices and supplier category choices have dedicated write-permission checks. `PATCH /catalog/items/:id/editor` saves edits, a same-category location change and active state in one transaction. Item removal uses deactivation. Empty folders can be permanently deleted. Record IDs are allocated on save, as in P03. No dependencies or database migrations were added.
- **Verification.** Lint, typecheck, 169 Vitest tests, coverage gates and the production build passed. Chromium with the real API exercised five folder levels at 360 px, sticky and collapsed breadcrumbs, backward transitions, reduced motion, both editor layouts, desktop drag reorder and phone move buttons. API verification used isolated PostgreSQL 18 because the Docker engine was unavailable.
- **Deferred.** P06 owns images and thumbnails, P09 owns request item entry, and P12 owns the latest purchase price. No new open questions.

## P06 — Catalog images (2026-11-21)

- **Storage and upload.** Local disk and R2 implement the same put, delete and URL contract. The API issues one-hour signed URLs by default. A configured `STORAGE_PUBLIC_BASE_URL` serves the public path. Local files live under `./storage` relative to the API process. Apply the catalog-images migration before starting the API.
- **API.** `POST /catalog/items/:id/images` accepts one multipart `file` per request. The editor queues multiple selections so each file gets its own progress and result. `PUT /catalog/items/:id/images/order` takes the complete ordered ID list. `PUT /catalog/items/:id/images/:imageId/cover` and `DELETE` on the image resource set cover and delete. All writes require `catalog.edit`. The server validates the image signature, enforces 15 MiB, 50 megapixels and 10 live images per item, and stores 400 px and 1600 px WebP variants without metadata or upscaling. Upload rollback cleans up written objects. If deletion of an object fails, the same DELETE can retry using the retained cleanup record.
- **Catalog and client view.** Item responses carry ordered image URLs. A single folder query collects up to three cover thumbnails per subtree. The explorer uses them for folder stacks and the item's cover for swatches. The read-only catalog is reachable from Home with `catalog.view`. The image manager, carousel, and full-screen viewer live in `apps/web/src/features/catalog/`. Client presentation includes the item name, images and active attributes explicitly marked «تظهر في عرض العميل». Existing attributes default to hidden in this mode.
- **Dependencies.** Sharp and heic-convert process images, file-type sniffs signatures, Busboy bounds multipart input, and the AWS S3 SDK and presigner implement R2. The small HEIC fixture was generated for this repository and runs through the real decoder.
- **Verification.** Lint, typecheck, production builds and 175 Vitest tests passed. The R2 contract uses a mocked client. Chromium at 360 px with touch emulation verified upload of a generated 12 megapixel HEIC to real local storage, WebP display, folder thumbnails, pinch zoom and double-tap zoom. The client view was also checked at desktop width. A physical iPhone was unavailable for verification.
- **Open questions.** O-1 remains open. The same driver supports a public R2 domain and a private bucket.

## P07 — Lifecycle core (2026-11-21)

Import the rules from `@purchasing-plus/shared/lifecycle`. `RequestState` carries the request, item flags and quantities, pricing rounds, RFQ batches and supply orders. `Viewer` accepts the P01 user ID, superadmin flag, permission set, site scope and site IDs. Creator actions still require ownership. T25 takes a null system actor.

### Commands for P08–P13

Each suffix below has two named functions. For example, `canRecordReceipt(state, viewer, input)` returns `{ ok: true }` or `{ ok: false, code, message }` with Arabic copy. `applyRecordReceipt(state, viewer, input, now)` enforces the same rules and returns `{ next, events, notify, priceRecords, copiedDraft? }`. A refusal throws `LifecycleError` with the same code and message. All commands take the expected `version`. A successful command advances it once, including when an automatic event follows the user action. Inputs and prior state remain usable after success or refusal.

| Transitions | Function suffixes | Result or inputs of interest |
|---|---|---|
| T1–T5 | `SaveDraft`, `DeleteDraft`, `Submit`, `EditBeforeApproval`, `EditQuantities` | Start with `draftState(identity)` at version 0. Edits take `fields`, `add`, `remove` and `change`. Deletion returns `next.deleted` for hard deletion. Submit takes the transaction-allocated yearly sequence and formats the number using Cairo time. |
| T6–T10 | `Approve`, `Reject`, `ReturnForEdit`, `Resubmit`, `RaiseUrgency` | Manager decisions, reasons, creator resubmission and the urgency lock. |
| T11–T14 | `Pause`, `PurchasingReturnForEdit`, `EditWhilePaused`, `Resume` | Pause metadata, edit diff, invalidated draft prices and previously sent lines. |
| T15–T16 | `CreateBatch`, `MarkBatchSent`, `SavePricingDraft`, `MarkUnavailable`, `MarkAvailable`, `SubmitPricing` | Batch and supplier selection, per-line draft or availability, and a frozen pricing round. Draft autosaves are quiet. The round event keeps its total and delivery fee separate. |
| T17–T19 | `ApprovePricing`, `MarkSupplyOrderSent`, `RejectPricing`, `PriceUnavailable` | Decide a numbered round, record catalog unit prices and supplier orders, mark an order sent, or price a newly available line for another round. |
| T20–T23 | `RecordReceipt`, `StillComing`, `RepriceRemaining`, `ResolveExternally` | Atomic receipt lines with an optional note, outstanding quantities, supplier-specific follow-up and closure. |
| T24–T26 and copy | `Cancel`, `AutoComplete`, `EditDeliveryFee`, `CopyRequest` | Cancellation retains receipts. Closing the last line automatically emits the terminal event. Copy returns a separate draft and events for both requests. |

`actions[name]` exposes the same `can` and `apply` functions. `ActionInput<Name>` gives the command-specific TypeScript input. Pass an explicit `Date` to reducers. The persistence layer owns ID allocation, current catalog snapshots at submission and edit, and active catalog lookups for copies. It must compare the stored version and persist the result, actor name and role snapshots, audit entry and notifications in one transaction. Resolve recipient rules with `matchesRecipient(intent, viewer)` and deduplicate by event and user. Publish after commit.

### Queries and events

- `availableActions(state, viewer)` returns ordered `{ action, hint }` entries for the action bar. The API can compute this before redacting sensitive fields from a response.
- `deriveStage(state)` returns the displayed stage. `stateCounts(state)` returns counts for every item state. `stageStartedAt(events)` takes events in append order and returns the current stage's entry timestamp, or null for empty and final histories. `isAging(start, now, agingDays)` compares Cairo calendar days.
- `inQueue(queue, state, viewer)` tests membership in `drafts`, `manager`, `purchasing`, `pricingApproval`, `receipt` or `paused`. `compareQueue(a, b)` orders rows with urgency and stage-start time.
- `diffRequest(before, after)` returns the typed `EDITED` payload. `eventPayloadSchemas[type]` validates each of the 30 event payloads. `describeEvent(event)` renders the Arabic timeline sentence and accepts historical actor name and role snapshots. The schemas and formatter are also exported from `@purchasing-plus/shared/events`.
- `openItem(data, lineNo)` initializes an unpriced line. `outstanding(item)` and `unitPrice(total, quantity)` return decimal strings. `sameDecimal`, `isClosed`, `isFinal`, `holds` and `inSite` return booleans. The shared package now uses the specified `decimal.js` dependency for arithmetic.

**Open questions and decisions.** T16 permits submission with at least one priced line. If ordinary unpriced OPEN lines remain, purchasing can finish them during fulfilment. When only OPEN lines remain, the displayed stage is AT_PURCHASING and the purchasing queue includes them. T26 treats all three final statuses as read-only for fee edits. Draft deletion yields an audit operation for the adapter, since the event model defines no draft-deletion timeline event.

**Verification.** Lint, typecheck, production builds and all 772 Vitest tests passed. The 597 new lifecycle tests cover the transition matrices, permissions, sites, event recipients, pricing and receipt sequences, Cairo midnight and DST. V8 measured 99.8% lifecycle line coverage against an enforced 95% threshold. The lifecycle tests run without a database. The existing API suite used isolated PostgreSQL 18.

## P08 — Requests API (2026-11-21)

Apply the request and event-history migrations with `pnpm --filter api prisma migrate deploy` and the target `DATABASE_URL` before starting the API. The six request models live in `apps/api/prisma/schema.prisma`. The API lives in `apps/api/src/modules/requests/` and imports request input schemas from the shared package.

All paths below are relative to `/api/v1/requests`.

| Endpoint | Input and result |
|---|---|
| `POST /` | Create a draft with `siteId`, `categoryId` and optional `urgency`, `unitOrClient`, `note`. Returns 201 and the request DTO. |
| `PATCH /:id/draft`, `PATCH /:id` | Save a draft or edit a request before manager approval. A full `items` array replaces live lines. Existing lines carry their `id` and new lines omit it. Each line sends `specs`, a decimal-string `quantity`, and either `catalogItemId` or `nodeId`, `unitId`, `otherName`. Drafts can change site and line order. Category and submitted line numbers are fixed. |
| `DELETE /:id` | Hard-delete the caller's draft with `confirm: true`. Returns 204. |
| `POST /:id/submit`, `/resubmit`, `/approve`, `/reject`, `/return`, `/urgency` | Submit or decide a request. Reject and return take `reason`. Urgency takes the higher `urgency` value. Submit refreshes catalog snapshots and uses a gap-free Cairo-year number. |
| `PATCH /:id/quantities` | Takes `lines: [{ itemId, quantity }]`. Returns the updated request. |
| `GET /`, `GET /:id`, `GET /:id/timeline` | List filters are `status`, `stage`, `siteId`, `categoryId`, `urgency`, `createdById`, `q`, `from`, `to`, `page`, `pageSize`. Dates filter creation time and date-only bounds use whole Cairo dates. Lists sort by urgency descending and stage start ascending. Timeline returns `{ items }` in append order. |
| `POST /:id/copy` | Optional `siteId` or a list of rejected `itemIds`. Returns 201 with a fresh draft and records both timeline links. |
| `POST /:id/items/:itemId/add-to-catalog` | Takes optional catalog editor fields and defaults to the line's name, unit and group. Returns the updated request with the new catalog ID and its original snapshot. Requires `catalog.create` and `requests.view`. |
| `GET /recent-items?categoryId=` | Returns `{ items }` with up to 12 distinct active items from the caller's scoped request history. Requires `requests.create` and `catalog.view`. |

**Transition contract.** Call `runTransition(ctx, requestId, action, read, prepare)` inside the authenticated `endpoint` transaction. `ctx.viewer` supplies the effective grants and `ctx.now` supplies the timestamp. `read` parses input after the scoped row lock, and `prepare(state, input)` resolves database-backed values into `{ command, state? }` for P07. Existing commands supply `version`. The runner checks it, invokes the shared guard and reducer, persists the result and any copied draft, appends actor snapshots and signed audits, and resolves active, scoped notification recipients in the same transaction. It returns the redacted DTO or null for hard deletion. Later purchasing phases can extend this path with price-history writes. P14 owns post-commit delivery.

**Read contract.** `toRequestDto` includes `displayedStage`, `stageStartedAt`, `stateCounts` and permission-aware `availableActions`. Item prices and supplier IDs follow their independent permissions. Timeline requires `requests.viewTimeline` and applies additional payload redaction, including copy links outside the viewer's scope. A scoped collection returns an empty result for a foreign site filter. Foreign individual requests return 404. Submitted removals are kept for history.

**Verification.** All 810 Vitest tests passed, including HTTP tests on isolated PostgreSQL 18 and the 30 concurrent submits. Coverage measured 96.79% lines in the requests module and 98.69% in the shared lifecycle. No new dependencies.

## P09 — Request UI (2026-11-21)

- **Engineer flow.** Home links to `/requests`. The new-request sheet skips the site choice when only one active site is in scope. It creates a draft and opens the catalog picker at `/requests/:id/add/node/:nodeId`. The picker shows recent items at the root, a sticky basket, and sheets for catalog and «أخرى» lines. Repeated catalog items with the same unit and specs can be combined using decimal arithmetic. The review route at `/requests/:id/review` autosaves after 1.5 seconds and flushes pending edits before submit. Failed saves keep the form and show retry. A 409 shows the API message and reloads the request.
- **Request detail.** `/requests/:id` shows the stage rail, items and the permission-gated timeline. The action bar uses the DTO's available actions for this phase. It supports creator revisions, manager quantity edits, approval, reason-based rejection and return, higher urgency, deletion and copying. Tapping the rail with timeline access jumps to the current stage's entry. Catalog conversion reuses the item editor and the existing atomic linking endpoint.
- **API additions.** `GET /requests/options` supplies scoped sites and category filter choices to request viewers, with active units for request creators. Catalog lines accept an optional `unitId` override that persists through submission. The creator receives `returnReason` while the request is returned. Supplier names follow the existing supplier visibility permission.
- **Verification.** Lint, typecheck, coverage gates and 818 Vitest tests passed on isolated PostgreSQL 18. In Chromium's 360 px phone emulation, a scripted engineer completed and submitted five lines in about 2 seconds. The real API also passed manager return, phone edit and resubmit, desktop approval and catalog conversion. Mobile and desktop captures were reviewed. No dependencies or migrations were added.

## P10 — Purchasing API (2026-11-21)

Apply the purchasing migration before starting the API. It replaces the empty request batch and round placeholders with relational RFQ batches, supplier send records and immutable submitted round lines. The shared package exports `buildRfqMessage`, `buildWhatsAppUrl` and `renderTemplate` for the purchasing screens. WhatsApp URLs include a `tooLong` flag above 4,000 encoded characters. Sending is manual.

| Endpoint under `/api/v1/requests/:id` | Contract |
|---|---|
| `GET /purchasing?itemIds=1,2` | Request DTO with RFQ history and active category suppliers. Optional comma-separated item IDs drive each supplier's distinct sent-item count. `pricing` contains the request total, pending total, counts and repricing blockers. The fee is separate. Supplier identity and prices follow their separate visibility keys. RFQ message text and links additionally require `purchasing.sendRfq`. |
| `POST /purchasing/batches` | Takes `itemIds`, `supplierIds` and `message`. Returns 201 with `{ version, batch }`, including each supplier's message, WhatsApp URL and length flag. A supplier must be active in the request's category. |
| `PATCH /purchasing/batches/:batchId/suppliers/:supplierId` and `POST …/sent` | Change an unsent supplier's message or record its sender and time. Repeating a recorded confirmation returns the original marker and current version, including when the retry carries the old version. |
| `PATCH /purchasing/items/:itemId/pricing` | Takes a positive decimal-string `lineTotal` and any active `supplierId`. Send both as null to clear the draft. The DTO derives unit price with half-up rounding. Draft writes are quiet on the timeline. |
| `POST` or `DELETE /purchasing/items/:itemId/unavailable` | Marks or clears unavailability with an optional `note`. In fulfilment, pricing a previously unavailable line opens it for the next round. |
| `PUT /purchasing/delivery-fee`, `POST /purchasing/submit-pricing` | Set `deliveryFee` to a decimal string or null. Submit captures the fee and priced lines in the round, leaves unavailable lines in place, and notifies scoped approvers. Final requests keep the P07 fee lock. |
| `POST /pause`, `POST /purchasing-return`, `POST /resume`, `PATCH /paused-edit` | Pause and purchasing return require `reason`. Paused edit takes `fields`, `add`, `remove` and `change: [{ itemId, fields }]`. The lifecycle determines pricing invalidation and sent-item flags. |

Mutations use `version`. `runTransition` can now dispatch between shared actions from the locked state and commit supplemental records alongside the request, audit, timeline and notifications. The pricing approval phases can load the persisted round snapshots by request ID and round number. Use `GET /api/v1/requests?queue=purchasing` for the scoped purchasing queue. It uses shared rules for open pricing work, remaining lines and unsent orders.

Lint, typecheck and all 853 Vitest tests passed. Coverage reached 96.64% lines in the purchasing API and 97.83% in the shared lifecycle. All migrations applied to an empty PostgreSQL 18 database. The upgrade also preserved the request, item and event counts in a P09 database copy.

## P11 — Purchasing UI (2026-11-21)

- **Queue.** The home module opens `/purchasing` for viewers with a purchasing key. The queue uses the API's scoped urgency and stage-time order, shows the request facts and item counts, and links directly to the request's purchasing tab.
- **Price requests.** The three bottom sheets handle supplier selection with prior-send counts, an editable message filled from `settings.rfqIntro`, and individual WhatsApp links, copy, message edits and send confirmation. Long links show a copy-and-paste instruction. Phone numbers are LTR-isolated and copyable. Line chips show distinct supplier counts and open the timestamped history. Unfinished batches can be reopened.
- **Pricing.** The request tab has per-line supplier and decimal total inputs, a derived unit price, and an availability switch with an optional note. The supplier picker starts with active category suppliers and can search all active suppliers. Quotes and fees autosave with retry, sharing a request-version queue with RFQ writes. The server supplies the pricing blocker. The confirmation shows the pending round total and the separate delivery fee.
- **Paused requests.** The action bar uses the server's available actions for pause, resume and purchasing return. The banner shows the pauser, reason and time. Viewers allowed to edit while paused use the existing request editor, which sends a diff to `/paused-edit`.
- **API support.** `GET /api/v1/requests/:id/purchasing/suppliers` provides paginated active supplier search to a pricing viewer in the request's scope. The purchasing DTO adds `pricing.submitBlocker` from the shared lifecycle guard. The request DTO includes the pauser's display name, and request options supply active units to paused editors.
- **Verification.** Lint, typecheck and both Vitest runs passed, with 861 tests and the coverage thresholds met on isolated PostgreSQL 18. Three consecutive runs against the development API used a 360 px Chromium touch viewport. Each recorded sends for three suppliers, saved five prices and a separate fee, and moved the request to pricing approval. The page, tabs and open sheets fit their containers without horizontal scrolling. WhatsApp links opened in separate tabs and were intercepted locally. Mobile and desktop captures were reviewed.

## P12 — Fulfilment API (2026-11-21)

- **Storage and transitions.** The fulfilment migration creates `SupplyOrder`, `SupplyOrderItem`, `Receipt` and `ReceiptLine` and links catalog price records to their source request and line. `apps/api/src/modules/fulfilment/` persists P07 results through `runTransition`. A scoped request lock and version check cover the decision, order lines, receipts, prices, timeline, audit and notifications. Detail reads hold a shared lock while assembling the response.
- **Round API.** Under `/api/v1/requests/:id`, use `GET /rounds/:n`, `POST /rounds/:n/approve` or `POST /rounds/:n/reject`. The round view includes previous approved summaries and the submitted delivery fee separately from the round total. Pending rounds compare against the latest catalog unit price. A decision saves the comparison record so subsequent purchases preserve the historical comparison. A zero previous price gives a null percentage. Decisions and external resolutions use actor and role snapshots.
- **Orders and receipts.** `GET /supply-orders` returns ordered items, editable messages and WhatsApp links for the sender. `PATCH /supply-orders/:n` takes `message`, and `POST /supply-orders/:n/sent` accepts a repeated confirmation. Order numbers are local to each request. `POST /receipts` takes `lines: [{ itemId, quantity, note? }]` and an optional receipt note. Use `POST /items/:itemId/still-coming`, `/reprice` or `/resolve-externally` for follow-up, and `POST /cancel` with a reason. Mutations take the request version.
- **Request and catalog reads.** Request detail includes rounds, supply orders, receipts and outstanding quantities. Later-round pricing uses the existing pricing and submission routes. Copy accepts rejected `itemIds` and an optional `roundNo` to constrain selection. Catalog detail returns the latest purchase price to price viewers and applies supplier visibility separately.
- **Verification.** Lint, typecheck and all 888 Vitest tests passed on Node 24 with isolated PostgreSQL 18. Coverage measured 100% of fulfilment module lines and 97.51% of shared lifecycle lines. HTTP races produced one successful approval or receipt and one 409. The migration also preserved a populated pre-P12 pending round, its line total and its separate delivery fee.
- **Open question.** Catalog prices are shared master data. The API limits the source request number to viewers in the source site's scope. Confirm whether cross-site catalog price provenance needs a different display rule.
- **Deferred.** P13 owns the UI and P14 owns live delivery. No dependencies were added.

## P13 — Fulfilment UI (2026-11-21)

- The request page shows pending pricing rounds with line and unit prices, catalog comparisons, separate delivery fees and collapsed round history. Approval and rejection update the header with the actor, role and Cairo timestamp. Rejected lines show the reason and can be copied to a new draft.
- The purchasing tab groups supply orders by supplier and keeps each order's message and sent time. The receipt tab records full and partial quantities together and shows receipt history. Remaining lines can return to receipt from the same supplier, be repriced or be resolved externally. Unavailable lines can be priced for a later round. External resolution is also available on the items tab. Cancellation requires a reason and explains that recorded receipts are preserved.
- The panels and behavioural tests live in `apps/web/src/features/requests/`. They share the existing request-version queue with pricing and RFQ writes, which refreshes item chips and request counts. The approval screen can review multiple pending rounds independently. Supplier search also accepts scoped `purchasing.handleRemaining` holders with supplier-name access. The receipt quantity check and the first-round rejection consequence share the lifecycle rules. No dependencies or migrations were added.
- Lint, typecheck and all 897 Vitest tests passed on Node 24 with isolated PostgreSQL 18. Chromium at 360 px used one account per seeded role and walked a request from submission to completion. The walk recorded a mixed full and partial receipt, repriced a remaining line, resolved an unavailable line and recorded the final receipt. A separate request was cancelled through the owner account. WhatsApp link generation was checked locally.
- P14 owns the timeline redesign, notifications and inbox. No new spec questions.

## P14 — Timeline and notifications (2026-11-21)

- **Timeline.** The Arabic RTL tab groups consecutive events by displayed stage, shows the holder and duration, and scales each gap from the last event in one group to entry into the next. Rows show actor snapshots and Cairo times, with bold decision and external-resolution attribution, inline diffs, and expandable RFQ batches. Batch details retain line numbers and send marks for viewers with redacted supplier names.
- **Live delivery.** `apps/api/src/modules/events/` serves session-bound, single-use 30-second tickets, 25-second heartbeats, and scoped request changes. Transitions publish through an in-memory event bus after commit. Notification rows provide durable replay using `Last-Event-ID`. The browser carries the same cursor as `after` when opening a replacement stream with a fresh ticket. The startup job deletes notifications older than 90 days and runs daily.
- **Inbox and bell.** `GET /api/v1/inbox` returns authorized queues with totals and the first 30 requests per queue. Home shows queue tabs, request summaries, and the new-request action before the module tiles. The bell pages through 30 notifications at a time and supports individual and bulk read. Inbox rows, lists, and request headers share the Cairo aging rule and `settings.agingDays`. P14 reuses the existing database schema and dependencies.
- **Verification.** Lint, typecheck, and all 907 Vitest tests passed with file parallelism disabled against isolated PostgreSQL 18. At 360 px, separate engineer and manager browser sessions showed an engineer submission in the manager's inbox and bell in 1.05 seconds. The timeline fit the viewport with reduced motion enabled.

## P15 — Reports and records (2026-11-21)

- **Reports and logs.** The permission-gated `/reports` hub opens seven reports and the requests, receipts and approvals logs. Reports show a measure description, the applied Cairo dates, KPI time domains, and a Chart.js chart with its data table. Read-only logs have a filter strip, pagination and request links.
- **API.** `apps/api/src/modules/reports/` uses scoped SQL under `/api/v1/reports/*` and `/api/v1/records/*`. Shared report definitions, validation and date presets are in `packages/shared/src/reports.ts`. Reports default to the current Cairo calendar month and logs default to all dates. The UI starts assigned-scope viewers on their first available site. Custom end dates are inclusive in Cairo and become exclusive UTC bounds for SQL.
- **Measures.** Overview uses the first submission and counts terminal events by event date. Stage times use consecutive timeline visits, clipped to the selected period and the time of the read. Supplier counts use distinct supplier and item pairs from confirmed sends and awards. The price picker searches items with price history in the viewer's scope.
- **Spend and export.** Approved lines use their approval date and repricings use the repricing event date. Delivery fees appear separately and are counted once per request using the first eligible approved fee snapshot. `?format=xlsx` exports the visible main table, including all matching pages of a record log, with Arabic headers, an RTL worksheet and two-decimal numeric money cells. Price and supplier fields follow their visibility keys. Historical resolver and decision attribution follows timeline visibility.
- **Open question.** Confirm whether later delivery-fee edits should appear as adjustments in the spending report. The initial report keeps the approved snapshot.
- **Dependencies and verification.** Added the specified `exceljs`, `chart.js` and `react-chartjs-2`. Lint, typecheck and all 933 tests passed on Node 24 with file parallelism disabled against isolated PostgreSQL 18. The parallel run timed out in an existing RFQ UI test. Chromium at 360 and 1280 px verified tile navigation, Cairo filters, the spending and price charts, Excel download, record filtering and structural back navigation. No migrations were needed. P16 owns master-data import and export.

## P16 — Import and export (2026-11-21)

- **Admin console.** `/admin/data` has three import steps and tabs for units, sites, attributes, catalog folders, catalog items and suppliers. The page supports template download, file selection or drop, preview counts, cell-level errors with repair guidance, import and Excel export. Import and export controls follow their separate grants.
- **API.** Under `/api/v1/data`, use `GET /templates/:entity`, `POST /import/:entity/preview`, `POST /import/:entity/commit` and `GET /export/:entity`. Both POST routes take one multipart `file` up to 10 MiB, either an Excel workbook with one worksheet or UTF-8 CSV. Templates and exports use Arabic headings on row one and machine keys on row two. Preview returns `{ create, update, errors }`, with the worksheet row and machine column key on each error. Counts cover valid spreadsheet rows.
- **Matching and scope.** Names prefer an exact match and fall back to shared Arabic normalization. Site export and updates follow assigned sites. Creating sites requires all-site scope. Catalog paths create missing groups under existing categories. New items use a blank code to generate the next category code. An unknown supplied code is a row error. An item with more than 15 existing values keeps the values beyond the workbook's first 15 pairs.
- **Validation and persistence.** Per-entity definitions in `apps/api/src/modules/data/` reuse the P04 services and shared schemas. Preview exercises the same database checks within savepoints and rolls back its data changes. PostgreSQL internal identity sequences can advance during preview. The transactional catalog code counter rolls back. Commit revalidates the upload and records one signed audit entry with create and update counts in the same transaction. SELECT imports synchronize the active option list and retain inactive options for existing references.
- **Open question.** Existing supplier records can share a name. P16 reports ambiguous matches as row errors. Confirm how legacy duplicates should be identified in a future workbook format.
- **Verification.** Lint, typecheck and all 948 Vitest tests passed on Node 24 with file parallelism disabled against isolated PostgreSQL 18. HTTP tests cover both formats, all six round-trips, generated codes, missing groups, row and column errors, stale previews, a forced failure mid-commit, and permission and site scope. Chromium at 360 and 1280 px verified the template, invalid preview, corrected import, export and re-preview. No dependencies or migrations were added.

## P17 — Superadmin tools (2026-11-21)

- **Support console.** The «الدعم الفني» section links to `/admin/audit`, `/admin/maintenance` and `/admin/superadmins`. The route guards use the existing superadmin-only permission keys and the sidebar uses `isSuperadmin`.
- **Audit viewer.** `GET /api/v1/system/audit-log` returns paginated audit rows and accepts UTC time bounds, actor ID, entity and action. The page converts inclusive Cairo dates to UTC bounds. The drawer shows redacted before and after values and marks changed keys. `GET /api/v1/system/audit-log/verify?ids=...` recomputes the HMACs for the rows on screen.
- **Maintenance.** `POST /api/v1/system/maintenance/:action` requires the action's exact phrase and the current account password. The notification purge uses the existing 90-day cutoff. The catalog rebuild uses the same normalization as catalog writes, including for inactive items. Whole-log verification audits the start, then streams counts from a fixed snapshot in 250-row batches.
- **Reset scope.** The reset and its audit entry commit together. Reset clears requests, their dependent records including catalog purchase-price history, and the yearly request number counters. It preserves the audit log and master records. Database identities keep advancing so historical audit references and notification cursors remain distinct.
- **Support accounts.** The accounts page reuses the existing support-specific API and session revocation. The last-active check runs under the access-control transaction lock, and the list includes the global active count so the page can explain the restriction.
- **Verification.** Lint, typecheck and all 958 Vitest tests passed on Node 24 and isolated PostgreSQL 18 with test files run serially. HTTP checks covered all-grants denial, tampering in a multi-batch scan, the reset boundaries and both confirmation fields, and last-active protection. Chromium at 360 and 1280 px verified the support navigation, account actions, audit drawer and verification progress. No dependencies or migrations were added.

## P18 — Production deployment (2026-11-21)

- **Container.** The root Dockerfile builds the three workspaces with pinned pnpm and a frozen lockfile. It runs the pruned Node 24 slim image as the `node` user. Startup validates the environment, applies Prisma migrations, and runs the existing transactional bootstrap and seed before listening. Tini forwards stop signals and the image probes `/api/health`.
- **HTTPS and SPA.** The API serves deep links, immutable Vite assets and revalidated HTML and manifest. Express negotiates gzip and Brotli. Production trusts a single Traefik hop, validates mutation origins against `PUBLIC_ORIGIN`, and marks session cookies secure. The image CSP permits the selected R2 origin. Event streams stay uncompressed and send a 25-second heartbeat.
- **Storage and operations.** Private R2 with one-hour presigned URLs is the deployment default. A public custom domain is also supported. Health checks PostgreSQL and storage configuration. The non-root container can run `pnpm --filter api storage:check` to upload, read and delete a disposable WebP. `docs/DEPLOY.md` covers Dokploy HTTPS, daily backups with 14 retained copies, recovery and rollback. CI builds the image on pull requests without publishing it.
- **Dependencies.** Added `compression` and its types for HTTP encoding, kept Prisma CLI in the runtime for migrations, and added Tini for signal forwarding. Scoped overrides update Effect and UUID to address the Prisma and ExcelJS audit findings.
- **Verification.** Lint, typecheck, all 965 Vitest tests and `pnpm audit` passed. Vitest ran serially on isolated PostgreSQL 18 after the Docker Desktop connection hit HTTP test deadlines. The final image built and started on PostgreSQL 17, passed a non-root Sharp round trip, and restarted without duplicating the seed. HTTPS through local Traefik passed the cookie, Origin, client IP, cache and 25-second SSE checks. Chromium at 360 px passed an authenticated deep-link reload. A local PostgreSQL dump restored into a fresh database with matching seed, audit and migration counts. Live R2 transfers and the Dokploy backup schedule still need verification in the target environment.

## P19 — Hardening (2026-11-21)

- **Workflow and access.** Added real-PostgreSQL HTTP scenarios in `apps/api/src/test/scenarios.test.ts`. They cover both pricing-round outcomes, both return paths, paused edits after a confirmed RFQ, partial and final receipts, external resolution, copying and cancellation from every eligible request status. Each step checks committed event types, actors and exact recipient IDs, including quiet edits and system completion. The route manifest and matrix account for 148 mounted methods and paths, exercise independently required grants and alternative grants, and check all 39 request-specific routes against an existing foreign-site request.
- **Visibility and security.** Checked detail, purchasing, round, timeline, list and inbox payloads with populated sensitive fields. Workbooks for all seven reports and three logs are decoded and checked with restricted grants. The activity report now excludes support accounts for ordinary viewers, including in aggregates and exports. Versioned API responses use private, no-store caching. Audit sanitization covers credentials in nested headers and connection settings. Startup and purge failures omit driver error text. Checked CSP, production cookies and renewal, Origin enforcement, login rate limiting and lockout, revocation, image signatures, workbook/CSV validation, upload size limits and parameterized SQL. `pnpm audit` reported no known vulnerabilities.
- **Catalog and accessibility.** The item page now shows the latest purchase price, date, permitted supplier and in-scope request number. Folder and search cards show the permitted price using a batched lookup. The request item heading follows the page title without skipping a level. Added the requested `vitest-axe` as a web test dependency. Axe passed on login, home, request detail, a populated explorer and the role editor. Chromium at 360 × 800 also checked real layout, contrast, accessible names, visible keyboard focus and 44 px hit areas, including the purchasing queue, pricing and receipt tabs. Status chips carry text and symbols.
- **Performance.** `apps/api/src/test/query-plans.ts` uses PostgreSQL `auto_explain` with actual rows and buffer counts on the application queries. It rolls back a fixture of 100 sites, 20,000 requests, 50,000 request items and 10,000 catalog items. The original single-site list scan discarded 2,913 rows to return 30. The new site/urgency/stage-time/ID index read the page in order. On the final local run, the main list, manager inbox and catalog search statements took 0.15, 0.19 and 0.38 ms respectively. The catalog search used its trigram index. All seven reports and three record logs ran through their repositories. The slowest individual report statement took 8.23 ms. These are single-site SQL measurements on synthetic data. Renaming a catalog option now refreshes search text in batches of 250, replacing the per-item update loop. The overview query filters terminal events before aggregation.
- **Verification.** Node 24 and a separate PostgreSQL 18 cluster. Tests run serially by default because HTTP suites share and reset one database. Lint, typecheck, production build, all 1,198 tests and configured coverage gates passed. Vitest resolves the shared public entry points to their TypeScript sources so HTTP and component tests contribute to the same coverage counters as unit tests. Line coverage reached 99.11% for shared, 99.82% for lifecycle and 96.88% for API service modules. The lowest individual service measured 82.93%.

### P19 gaps

| Spec sections | Severity | Finding or remaining decision |
|---|---|---|
| 00 / 06 — growth, reports and import/export | Medium | XLSX exports assemble all matching rows and the workbook in memory. Some pickers, including request options, fetch complete reference lists. Large deployments need streamed exports and paginated choices. Supplier imports continue to reject ambiguous legacy names. |
| 01 / 05 — access, history, notifications and inbox | Fixed | Closed the support-account activity-report exposure. Verified site isolation, notification recipients and actor exclusion. Spec 03 requires decision and resolution attribution on the request itself. Timeline access still requires its own key. |
| 02 / 03 — lifecycle and purchasing | Low, product decision | An ordinary unpriced OPEN line can carry into fulfilment when another line is submitted. The purchasing queue retains it. Final requests lock the delivery fee. The spending report uses the approved fee snapshot. These P07/P15 interpretations still need product confirmation. |
| 04 / 07 — catalog and UI | Low, product decision | Catalog prices are shared across sites, while provenance follows source-site scope. Linked suppliers block category deletion, and unit labels apply to numeric attributes. Pre-save IDs remain unreserved. Physical iPhone verification remains open. |
| 08 — architecture and deployment | Low, implementation | Existing quantity columns use Decimal(14,2) where the architecture outline specifies Decimal(12,2). Narrowing them needs a stored-data range check and migration decision. Forms use React state with shared validation, and business-date helpers use Intl, in place of the libraries listed in the architecture outline. The pinned PostgreSQL driver also warns about simultaneous queries on one transaction connection. |
| 08 / 09 — deployment and O-1 | Medium, deployment verification | Live R2 object transfer and the Dokploy backup schedule still require target-environment access. Private presigned R2 remains the deployment default pending the public-domain decision. |

## P06 follow-up — Catalog card image crop (2026-11-25)

- The item editor previews each selected picture before upload and lets editors drag, zoom, reset and skip. Editors can also adjust the crop of an uploaded picture. The chosen square applies to item cards in the explorer and search. Item, zoom and client views still use the full image.
- The catalog image API produces an oriented WebP preview without persisting it, accepts an optional crop with multipart uploads, and audits edits through `PATCH /api/v1/catalog/items/:id/images/:imageId/crop`. The migration adds nullable crop coordinates and a database bounds check. Existing files, cover selections and order stay intact. No dependencies or storage settings were added.
- Lint, typecheck, production build and all 1,204 Vitest tests passed with PostgreSQL 17. Chromium verified touch at 360 px and desktop at 1280 px, portrait preview, HEIC upload, editing an existing image and matching the saved card to its preview. Production deployment remains pending.

## Change — Site engineers, all-state purchasing workspace and catalog unit price (2026-11-25)

- **Site engineers.** The sites record manager (`/master-data/sites`, also opened from Home's add-site action) now creates and edits a site together with its engineers. The dialog's searchable multi-select shows current assignments as removable chips and search results as toggle buttons that list each engineer's other sites. `POST /api/v1/sites` takes optional `engineerIds`. `PATCH /api/v1/sites/:id` takes optional `engineers: { add, remove }`, a diff, so a concurrent edit to other engineers survives. The site row, the `UserSite` inserts and deletes for that site only, and one signed audit row with before and after `engineerIds` commit in the endpoint transaction. Any refused engineer rolls back a new site. `GET /api/v1/sites/engineers?search=&page=&pageSize=` lists assignable engineers. `GET /api/v1/sites/:id/engineers` lists the current ones with `canManage`. Site logic moved from the routes into `apps/api/src/modules/sites/service.ts`.
- **Who counts and who may assign.** An engineer is an active non-support account whose ASSIGNED-scope role holds `siteEngineerKey` (`requests.create`, exported from the permission registry). Changing assignments requires `users.manage` plus `sites.create` or `sites.edit`. It reuses the users editor's guards: the viewer must be able to grant the engineer's role and must reach every site the engineer holds, and AC-15 still blocks changes to the viewer's own sites. Only all-site viewers can assign engineers while creating a site, because a new site is outside an assigned scope. Inactive sites accept removals but not additions. Repeating an add or a remove that already took effect is a no-op. Non-engineer assignments, such as site managers, stay with the users editor and are never touched. Site IDs are read live on every request, so changes apply on the next request.
- **Purchasing workspace.** `GET /api/v1/requests?workspace=purchasing` requires any `purchasing.*` key (403 otherwise) and lists every lifecycle state in the viewer's site scope, from DRAFT through the final statuses. `queue=purchasing`, `stage` and `status` still narrow it. `/purchasing` opens on «كل الطلبات» with a stage filter and a «محتاج إجراء» tab that keeps the previous queue. Drafts show «مسودة» in place of a number, and every row shows its lifecycle stage chip. Rows in the purchasing queue statuses (AT_PURCHASING, FULFILMENT) open on the purchasing tab, and the rest open on their items. DTO redaction, `availableActions`, transition guards and the inbox queue are unchanged.
- **Catalog unit price.** Migration `20261125000000_catalog_item_unit_price` adds nullable `CatalogItem.unitPrice` `Decimal(14,2)` with a non-negative check. Existing items stay NULL, meaning not set, which stays distinct from `"0.00"`. Item create, edit, editor save and «أخرى» coding accept `unitPrice` through the shared `catalogUnitPrice`: a decimal string with up to two places, or null to clear. Omitting it leaves the stored value. Item DTOs carry it only with `requests.viewPrices`, and writing it without that key returns 403. The item editor shows «سعر الوحدة (ج.م)» to price viewers, and the item page lists it beside «آخر سعر شراء». It is reference data only: price records, rounds, comparisons, supply orders and totals never read it.
- **Tests.** New API suites `sites/sites.test.ts` and `requests/workspace.test.ts`, unit-price cases in the catalog and requests suites, shared `site-price-inputs.test.ts`, and web tests for the site dialog, the purchasing page and the item editor. The route manifest lists the two new site routes. The existing purchasing web test asserted the old default request (`queue=purchasing`). It now asserts the new all-state default (`workspace=purchasing` without `queue`), as this change requires.
- **Deferred.** Data import and export don't carry the unit price, and catalog cards don't show it. Open event streams keep the site list captured at connection until they reconnect, as they already do after a users-editor change. No dependencies were added.
- **Open questions.** (1) The engineer rule is `requests.create` on an ASSIGNED role. Confirm whether site managers or other assigned roles should also be assignable from the site form. (2) Since P07, T26 lets `purchasing.price` edit the separate delivery fee in DRAFT, AWAITING_MANAGER and RETURNED. The workspace now surfaces those requests, so confirm whether fee edits should start at AT_PURCHASING. (3) The entered unit price doesn't prefill or compare against quotations. Confirm whether pricing should use it.
- **Verification.** `pnpm lint`, `pnpm typecheck` and `pnpm test` passed: 43 files and all 1,232 Vitest tests, 33 more than P19. Test files ran serially against an isolated local PostgreSQL 18 cluster with the new migration applied. The local Node was 25.2.1 (the engines field specifies 24). Coverage gates and a Chromium walk-through were not run for this change.

## Change — Direct receipt after pricing, stakeholder visibility (2026-11-25)

**Workflow.** The manager review before purchasing is unchanged. Pricing approval is removed. Saving a price or a partial draft (`savePricingDraft`, T15) leaves the request in pricing with no event, round, order or notification. The final action is now labelled «إرسال للمهندس للاستلام», and its confirmation sheet explains that pricing goes straight to the site engineer. Submitting pricing (T16) creates the next round with the new status `SUBMITTED` and moves priced lines straight to `AWAITING_RECEIPT`. In the same transition it appends the catalog price records (source `SUBMITTED`) and creates one supply order per supplier. Unavailable lines stay `UNAVAILABLE` and unpriced lines stay `OPEN`, both with purchasing. The new `PRICING_SENT_FOR_RECEIPT` event notifies the creator (the responsible engineer), `receipt.record` holders and `purchasing.sendSupplyOrder` holders in the site's scope. The request appears in the engineer's «بانتظار الاستلام» queue and stays there until a `receipt.record` holder on that site records the delivery. Partial receipts, «لسه جاي», re-pricing, external resolution and completion work as before. Later rounds (for example a previously unavailable line) take the same path.

**Removed from the active workflow.** The `approvePricing` and `rejectPricing` actions, `POST /requests/:id/rounds/:n/approve|reject`, the «بانتظار اعتمادي» queue, and the approval buttons and dialogs are gone. The `pricing.approve` and `pricing.reject` keys were removed from the registry; they are listed as `retiredPermissionKeys`, and the role editor and seeds no longer offer them. The registry area is now «الاستلام». The stage rail has six steps: مسودة → بانتظار موافقة المدير → عند المشتريات → بانتظار الاستلام → بنود متبقية → مكتمل. `AWAITING_APPROVAL`, `PENDING`, `APPROVED` and `REJECTED` stay in the types and enums for history only. Stage filters list `activeStages`, which leaves out `AWAITING_APPROVAL`.

**Pricing history.** The former approval panel is now a read-only «جولات التسعير» list for `requests.viewPrices` holders, newest first, with each round's outcome. `GET /requests/:id/rounds/:n` now requires `requests.viewPrices`. Supplier names still follow their own key. A submitted round freezes its catalog price comparison when it is created. Decisions recorded before the change keep their «اعتمد بواسطة» or «رفض بواسطة» header and timeline events. Historically rejected lines can still be copied to a new draft.

**Stakeholders.** Anyone holding `requests.view` with the site in scope can list and open a request from its first saved draft through review, return, pricing, receipt and completion. This includes accounting and the owner (both ALL scope). The API already allowed this; it is now covered by tests and stated in spec 02. Viewing gives no actions. Prices, supplier names and the timeline follow their own keys, the return reason is shown to the creator only, and other sites' requests are never listed and return 404.

**One-time migration.** Migration `20261125100000_direct_receipt` adds `SUBMITTED` to `PricingRoundStatus` and `CatalogPriceSource`. `migrateToDirectReceipt` (`apps/api/src/modules/fulfilment/migration.ts`) runs at every API start after bootstrap. It can also be run by hand with `pnpm --filter api migrate:direct-receipt`. It takes three steps:
1. It finds each `FULFILMENT` request with a `PENDING` round. In that request's own transaction it applies the shared system transition `releasePendingPricing` through the new `runSystemTransition`. The round becomes `SUBMITTED`, its lines move from `AWAITING_APPROVAL` to `AWAITING_RECEIPT`, and the same price records and supply orders as a submission are written, together with a system `PRICING_RELEASED` event, notifications to the same recipients, and a signed audit row. Live signals publish after the commit. Line totals, the fee snapshot, approved or rejected rounds, receipts, received quantities and earlier events are left untouched.
2. It marks unread notifications that asked for the removed approval as read, with one audit row.
3. It strips the retired keys from stored roles, with one signed audit row per role.
Each step only touches leftovers, so a rerun writes no orders, events, notifications or audit rows. A request whose pending lines are no longer `AWAITING_APPROVAL` is refused, left untouched and reported. Cancelled requests keep their pending round, shown as «من غير قرار».

**Reports.** Spending and supplier wins include `SUBMITTED` rounds, dated by submission. Historical `APPROVED` rounds stay dated by their decision. User activity counts `PRICING_SENT_FOR_RECEIPT` as a pricing submission. The approvals log shows only historical decisions.

**Key files.** Shared: `lifecycle/purchasing.ts` (`submitPricing`, `releasePendingPricing`, `pendingRounds`), `lifecycle/engine.ts` (recipients, system notifications), `lifecycle/model.ts` (`roundStatuses`, `activeStages`), `lifecycle/events.ts`, `lifecycle/derive.ts`, `permissions/registry.ts`, `i18n/ar.ts`. API: `requests/service.ts` (`runSystemTransition`), `requests/repo.ts`, `purchasing/repo.ts` (comparison freeze), `fulfilment/{migration,routes,service,repo}.ts`, `roles/repo.ts`, `reports/purchasing-repo.ts`, `access/seed.ts`, `server.ts`, `commands/direct-receipt-migration.ts`. Web: `features/requests/pricing-rounds.tsx` (was `pricing-approval.tsx`), `detail.tsx`, `summary.tsx`, `purchasing-pricing.tsx`, `timeline.tsx`, request, purchasing and report filters. Specs 00–06 and 09 and `docs/DEPLOY.md` describe the new flow.

**Tests.** New suites: shared lifecycle cases for partial pricing, final submission, engineer receipt and the release transition; API `fulfilment/direct-receipt.test.ts` covering every stage from draft for stakeholders, site isolation, redaction, receipt permission and scope, and partial delivery; API `fulfilment/migration.test.ts` covering release, preserved history, rerun with unchanged counts, and skipping a request in an unexpected state; and a reports case for submitted rounds. Web tests cover the read-only pricing history, a stakeholder opening someone else's draft, the six-step rail and the submit dialog. Existing tests that asserted the approval step now assert the direct-receipt behaviour; tests of approve and reject were replaced, because those routes no longer exist (they now return 404). Two API suites now seed the settings row that startup always creates, because submission reads `supplyOrderIntro`.

**Decisions.**
- New round status `SUBMITTED` (decision fields null) rather than an automatic `APPROVED`, so history never shows an approval that did not happen.
- A new event type rather than rewording `PRICING_SUBMITTED`, so old events keep saying «للاعتماد».
- `REJECTED_AUTO` and item `REJECTED` are now reachable only from history.

**Open questions.** All four were answered in the follow-up below: the keys are retired with no replacement duty, released rounds keep their original submission date for spending, the default supply-order wording changed, and pending rounds on cancelled requests stay as history.

**Verification.** `pnpm lint`, `pnpm typecheck` and `pnpm test` passed: all 45 files and 1,213 Vitest tests. That is 19 fewer than the previous change's 1,232. The generated lifecycle matrix lost its per-status, identity and item-state cases for the two removed approval actions, which were larger than the cases added for the one system release action. Approve and reject UI and API tests were also replaced by fewer read-only history tests. Tests ran serially against a throwaway local PostgreSQL 18 cluster with both migrations applied, because the project's port-5433 development cluster was not running. Local Node was 25.2.1 (engines specify 24). Coverage gates and a Chromium walk-through were not run for this change.

## Follow-up — Stakeholder verification and supply-order wording (2026-11-25)

**Decisions confirmed.**
- `pricing.approve` and `pricing.reject` are retired with no replacement duty. Roles simply lose them.
- Spending counts a released round on its original pricing submission date. The migration keeps `submittedAt` and leaves `decidedAt` null.
- Undecided rounds on cancelled requests stay `PENDING` as history, shown as «من غير قرار».

Each decision is pinned by a test in `fulfilment/migration.test.ts`. The spending test reads the report for both 2026-11-20 and the migration day.

**Supply-order wording.** The default `supplyOrderIntro` is now «السلام عليكم، تم إصدار أمر توريد للطلب {requestNumber}. برجاء توريد الآتي إلى موقع {siteName} – {siteAddress}:». The former default is exported as `previousSupplyOrderIntros`. The idempotent direct-receipt migration now has a fourth step: a stored template still exactly equal to the former default moves to the new one, with a signed `settings.update` audit row. Any other text is a custom template and is kept. Supply-order messages already written keep their text, and historical approval records are untouched. A rerun writes nothing. Spec 03 states the new default.

**Stakeholder experience, verified in a browser.**
- **Setup.** The work used the `direct-receipt-workflow` branch and a production web build (`pnpm --filter web build`). A launcher ran the real API with the same bootstrap and migration as `src/server.ts`, served the built SPA, and listened on `http://localhost:3100`. It used a separate `purchasing_verify` database on a throwaway local PostgreSQL 18 cluster. Ports 3000 and 5173 were already in use by other local processes, which were left running, and the project's port-5433 cluster was down.
- **Seed data.** Everything was seeded through the HTTP API only, as superadmin: sites «موقع الشرق» and «موقع الغرب»; a role holding only `requests.view` (ASSIGNED) for user `viewer` on the east site; engineers per site; a manager; a buyer; and a supplier.
- **Requests.** An east request and a west request were each submitted, approved and priced with a fee, so both were awaiting receipt. A west draft was also saved.
- **Browser.** Playwright-core 1.65.1, installed outside the repo, drove Chromium 1248 headless at 360×800 and 1280×800.

**Observed in both runs (17 checks each).**
- **Home.** After signing in through the login form, Home showed the «الطلبات» tile and no purchasing, catalog-management or admin entries. On the 360px screenshot «محتاج مني» was still showing its loading skeleton; the code renders «مفيش حاجة مستنياك دلوقتي.» for a user with no queues.
- **New draft reached the open list.** Opening the tile showed the east request. With the list open, the east engineer saved a new draft through the API. It appeared in the open list without a reload, labelled «مسودة» with site, category and creator.
- **Filters.** The site filter offered only «كل المواقع» and «موقع الشرق». The stage filter included «مسودة» and no longer offered «بانتظار اعتماد التسعير». Filtering by «مسودة» listed only drafts.
- **Draft details.** Opening the draft showed the «مسودة» heading, creator, item and specs, and the six-step rail. There were no action buttons, and the page stayed read-only with no redirect to the editor.
- **Priced east request.** It showed «بانتظار الاستلام» on the rail directly after purchasing. Its page text did not contain the line total, fee, supplier name or phone. There were no purchasing, receipt or timeline tabs and no pricing history.
- **Other site.** The west request and the west draft never appeared in the list. Opening them by URL showed «السجل غير موجود» (API 404).
- **Network and console.** The only failed API calls were the pre-login `401 /api/v1/me` session probe and the expected west 404s.

**Navigation and list query.** No fix was needed. The API, route guards and the Home tile were already permission-based, and the list query sends no status or stage filter. A web regression test in `pages/home.test.tsx` now pins this path: a `requests.view`-only user goes from the Home tile to the list, whose request carries no status, stage, queue or creator filter, then opens someone else's draft read-only and sends no write request.

**Pre-existing issue seen, not changed.** When the API serves the built SPA under its production CSP (`style-src 'self'`), Chromium blocks the `<style>` element that Sonner injects for toast styles. It logs a CSP error per page load, so toasts would be unstyled in that setup. This change touches neither the toast component nor the CSP. It needs its own fix, for example importing Sonner's stylesheet as a file or allowing that style.

**Verification.** `pnpm lint`, `pnpm typecheck` and `pnpm test` passed: all 45 files and 1,216 Vitest tests. The three new tests are the default-wording case in shared `settings.test.ts`, the former-default migration case in API `migration.test.ts`, and the Home stakeholder path in web `home.test.tsx`. Tests ran serially on the same throwaway PostgreSQL 18 cluster with Node 25.2.1. Coverage gates were not run.

## UI polish — light and dark themes, PLACES logo, purchase-critical hierarchy (2026-11-25)

**Audit (360 px and 1280 px, seeded requests in every state).** Highest-impact findings, each fixed in place: (1) request items showed quantity and unit as small inline text and line totals inline after a variable-width supplier name, so totals never lined up and quantities were easy to misread; (2) the delivery fee looked like another line total («رسوم التوصيل (منفصلة عن الإجمالي) 350.00» in the same style); (3) site, category and creator ran together in lists and headers (site names contain dashes); (4) secondary buttons had a 1.4:1 border and read as panels in daylight; (5) the selected tab was only a faint wash; (6) the primary action in the sticky bar kept its text width on phones; (7) disclosures had no or the default marker. No workflow, field order, permission or lifecycle code changed.

**Built.**
- **Themes.** `apps/web/src/styles/tokens.css` keeps the spec's light values and re-tunes the same semantic tokens under `:root[data-theme='dark']` (all text pairs ≥ 5:1, status chips ≥ 7.5:1). New roles: `console`/`console-fg` for the admin sidebar and drawer, `switch-off`/`switch-knob` so an off switch never reads as on in dark. `apps/web/src/lib/theme.ts` is the store: follows the device until an explicit choice, remembers it in `localStorage` (`purchasing-plus.theme`), follows device changes while on «حسب الجهاز», syncs across tabs, sets `color-scheme` and `theme-color`, and cross-fades 180 ms unless reduced motion is on. `public/theme-init.js` applies the theme before first paint (an external file because the production CSP is `script-src 'self'`). Sonner toasts and Chart.js colours follow the tokens.
- **Theme control.** «المظهر» (حسب الجهاز، فاتح، داكن) in the account menu «حسابك», between the identity and the existing actions, via a new `SegmentedChoice` primitive (native radios, arrow keys work).
- **Logo.** `assets/brand/places-logo.svg`: the PLACES wordmark traced from the supplied raster (kept as `places-logo-supplied.png`) with the baked grid background keyed out and the cropped tagline removed; the mark uses the exact geometry of `logo.svg`. `Logo` renders it in `currentColor` with the accessible name «PLACES»; the top bar adds "Purchasing+" after a divider from `sm`, the login card always.
- **Hierarchy.** Item rows: quantity and unit as one tabular block at the row end, line totals end-aligned in one column, the fee in its own dashed row with a truck icon and the amount in the same column. Round history and buyer pricing use tabular, end-aligned amounts; the fee stays beside, never inside, the total. Facts carry MapPin/Layers/User glyphs. Request numbers are bold in lists. Selected tabs add a 3 px `ppr` edge, bold text and a filled count. Primary buttons are bold and fill the free width of the action bar on phones. Fields show a `ppr` border on focus.
- **Motion.** 150 ms colour transitions on interactive controls, a 0.98 press scale on buttons, 150 ms chevron rotation on every disclosure, the theme cross-fade. All instant under reduced motion.

**Spec changes (product decision in the request).** Spec 00 listed dark mode as out of scope and spec 07 allowed exactly two kinds of motion and the "Purchasing+" wordmark logo. The request asked for a dark theme, interaction feedback motion and the PLACES logo, so 00 no longer excludes dark mode and 07 now documents the themes, the PLACES lockup and a third motion kind (interaction feedback, 120–200 ms). DESIGN_SYSTEM §21 item 7 is satisfied: the dark theme ships with its switch.

**Files.** Web: `styles/tokens.css`, `styles/base.css`, `lib/theme.ts` (new), `public/theme-init.js` (new), `index.html`, `main.tsx`, `components/ui/{button,choice,field,logo,modal,tabs,toast}.tsx`, `components/shared/action-bar.tsx`, `app/shells/{account-menu,admin,standard}.tsx`, `pages/{home,login,purchasing,requests}.tsx`, `features/inbox/home-inbox.tsx`, `features/reports/chart.tsx`, `features/requests/{forms,pricing-rounds,purchasing-pricing,summary,timeline}.tsx`. Shared: `i18n/ar.ts` (`brandName`, `appearance`). Assets: `assets/brand/places-logo.svg`, `assets/brand/places-logo-supplied.png`. Docs: specs 00 and 07.

**Tests.** `apps/web/src/app/shells/theme.test.tsx` drives the account menu: follows the device on first use, remembers an explicit choice across navigation and a reload and ignores device changes, and returns to following the device. `apps/web/src/lib/theme.test.ts` covers resolution, the reduced-motion rule, unavailable storage and cross-tab sync. A deliberate break of persistence made two of the menu tests fail with the expected assertions. No existing assertion changed.

**Dependencies.** None added. The logo was traced once with `potrace` installed outside the repo.

**Verification.** `pnpm lint`, `pnpm typecheck` and `pnpm test` passed on the final code: 47 files and all 1,228 Vitest tests, run serially against a throwaway local PostgreSQL 18 cluster (Node 25.2.1; engines specify 24). On this Windows host Vitest must start from an upper-case `C:\` working directory; a lower-case `c:\` cwd loads Vitest twice and every file fails with "failed to find the current suite". The generated Prisma client was stale (missing the crop columns) and was regenerated with `prisma generate`. `pnpm --filter web build` passed and ships `theme-init.js`. Chromium 1248 (Playwright) captured 360 px touch and 1280 px screens in both themes against the real API with seeded data: login (with error), home, request list, review, request detail (priced, receipt, purchasing, returned), pricing, purchasing queue, admin users and drawer, account menu, logout confirm and toast, notifications, a report chart, the loading skeleton, a filtered-to-nothing list and keyboard focus. Coverage gates were not run.

**Deferred / limitations.**
- The wordmark is traced from a 319×74 raster; replace its paths with the brand owner's vector master when available (the SVG says so in a comment). The favicon and PWA icons still use the mark alone.
- Native `<select>` text truncates at 360 px for the longest options («كل درجات الاستعجال»), unchanged.
- Physical iPhone/Android checks, Windows high-contrast mode and screen-reader passes were not run.

**Open questions.** (1) Confirm the product name "Purchasing+" should stay next to the PLACES logo from `sm` up (hidden on phones to keep the bar uncrowded). (2) Confirm the light theme keeps pure black `ink` for body text (spec value) rather than a softer near-black.

## Follow-up — green primary actions, home greeting and theme shortcut (2026-11-25)

**Built.**
- **Green primary actions.** New semantic tokens `action`, `action-hover` and `action-fg` in `apps/web/src/styles/tokens.css`. Light: `#146B48` with a white label (6.5:1; hover `#0F5739`, 8.6:1). Dark: `#63CA95` with `#0B0D0A` (9.7:1; hover `#7FD6A9`, 11.2:1). The `primary` button variant uses them, so every primary (including «طلب جديد», the action bars and dialogs) changed at once. The pressed state uses the hover fill plus the existing 0.98 scale. Focus stays the `ppr` ring (4.7:1 on light plaster, 6.7:1 on dark). Selected tabs keep the pale tint and underline, completed rail stages their checkmarks, status chips their glyphs. Headings, the current rail stage and the PLACES logo stay `ink`.
- **Greeting.** The visible home heading «محتاج مني» is now `Welcome {label}` (template `liveUi.welcome` in `ar.ts`, intentionally English). `{label}` is the signed-in account's `user.username` from `/me`, else `user.name`, else the plain `Welcome` (`liveUi.welcomeFallback`). The greeting reads the session profile directly, so nothing is cached between accounts. It is a left-to-right `bdi` with the label in its own `bdi`, right-aligned and wrapping inside the heading. The inbox region keeps the accessible name «محتاج مني» and so do its tabs. The spaces sit outside the `lang="en"` span because jsdom's accessible-name computation trimmed them («Welcomesuperadmin»).
- **Theme shortcut.** `components/ui/theme-toggle.tsx` is a neutral outlined icon button: moon «تفعيل الوضع الداكن» in light, sun «تفعيل الوضع الفاتح» in dark (`appearance.switchToDark` / `switchToLight`). One tap saves the opposite of the displayed theme as an explicit choice through the existing `lib/theme.ts` store, so it agrees with «المظهر» in the account menu, reloads and other tabs.
- **Heading row.** A grid with left-to-right order «طلب جديد» → toggle → greeting. «إضافة موقع» (for `sites.create`) keeps its place beside «طلب جديد», to its left from `sm` up. On phones it drops under «طلب جديد» so the greeting keeps the width.

**Decisions.** The label is the username, the account identifier the app exposes (the bootstrap superadmin's is `admin`). The greeting never reads roles or permissions. The second home action stays in the row on wide screens rather than moving elsewhere.

**Specs.** 07 now states "green acts, labels confirm", adds the `action` token row and dark values, and says one primary (solid `action` green) per action bar. 05 describes the heading row, the greeting and the shortcut.

**Tests.** New `apps/web/src/features/inbox/greeting.test.tsx` (5 tests): username greeting replacing the old heading while the region keeps its name, fallback to display name and then `Welcome`, long Latin and Arabic labels kept whole and isolated, the row's source order, and a real sign-out and sign-in as another account with the second `/me` held open (the first account's label never appears). `app/shells/theme.test.tsx` gains 3 toggle tests: one-tap switch and save with the menu agreeing, «حسب الجهاز» to the opposite explicit choice and back to following the device, and sync across navigation, reload and another tab. Swapping username and display-name priority made 4 greeting tests fail. No existing assertion changed.

**Verification.** Chromium at 360 px and 1280 px in both themes with the same seeded data for `eng`, `admin`, a superadmin named `superadmin` and `procurement.coordinator.new-cairo` (Arabic display name «م. عبد الرحمن محمد إبراهيم الشناوي»). At 360 px the row measured «طلب جديد» 16–147, toggle 155–199 (44 px), greeting 207–344, with no horizontal overflow (also none at 320 px, where «superadmin» breaks inside the word). Keyboard focus and hover were checked on the toggle and «طلب جديد».

**Not committed.** The user asked not to commit this follow-up.

## P09 follow-up — Draft review context and product covers (2026-12-02)

- The draft review page shows the site, category and request creator above the item list. Each line shows its catalog cover beside the product name, with a placeholder when the image is unavailable.
- Request details and draft saves resolve the cover key from the saved line snapshot through the existing storage driver after the request scope check. The picker shows the cover during the first autosave. URLs are display-only. No workflow, migration or dependency changes were needed.
- The request API and web suites passed all 41 tests. Lint passed, and all three workspace typechecks and the production web build passed with only the review changes in a separate worktree. The full working-tree Vitest run passed 1,223 tests and failed one existing data-import UI test. That test passed when rerun in the separate worktree. The working-tree typecheck also reports errors in the existing import changes.

## P09 follow-up — Readable long text across the web UI (2026-12-02)

- Long text wraps in the shared UI, site choices, catalog folders, search results, recent items, report text columns and request rows. Descriptions and specifications keep their line breaks and the product picker now shows the catalog description. Default multiline fields grow with their content in browsers that support field sizing.
- Catalog swatch names keep the specified two-line preview, with the full name available on opening the item. The account trigger uses the icon on all screen sizes and shows the full account name inside its menu. No API calls, data or dependencies were added.
- Lint, typecheck and the production web build passed in the isolated worktree. All 37 targeted tests passed. Chromium at 360 and 1280 px verified long Arabic and mixed-direction text in the catalog, product picker, draft review and report table. The full Vitest run was stopped at the user's request.

## Merge — UI polish branch with main (2026-12-10)

- Merged `ui-polish-themes-logo` (themes, PLACES logo, green primary actions, greeting) with `main` (readable long text, draft review covers, data import repair). Conflicts in `choice.tsx`, `modal.tsx`, `forms.tsx`, `summary.tsx` and this file were resolved by keeping both sides. The item quantity block keeps its tinted style and now wraps long units within 40% of the row. The drawer keeps the `console` tokens.
- Lint passed and 1,238 of 1,239 Vitest tests passed. The failing test (`pages/admin/data.test.tsx`, "previews the selected entity…") and the typecheck errors in `modules/data/files.ts` and `features/admin/data-transfer.tsx` also occur on `main` at `64749e1` without this merge. They were left unchanged and need a follow-up.

## P20 — ERP structure: sections inside sections (2026-12-11)

- **Built.** Home now opens with the sections, and each section opens the ones inside it: Home › المشتريات › شراء خامة › طلبية. `packages/shared/src/permissions/sections.ts` holds the tree. Home, the hubs (`/procurement`, `/procurement/materials`, `/inventory`, `/finance`, `/sites`, `/admin`), their route guards and the breadcrumbs are derived from it. Adding a screen to a hub is one line there plus its module entry. Spec 10 records the tree, the agreed ERP rules and the open questions for P21–P26.
- **Existing screens.** They keep their URLs and behaviour. The requests list and the purchasing workspace are now route tabs of طلبية, the second for `purchasing.*` holders only. Users, roles, settings, data and the support tools moved under الإدارة. Closing the sites manager returns to the hub it was opened from.
- **Planned screens.** Nine modules carry `planned: true` and one `.view` key each. They open a «قريبًا» page without actions or sample data. A hub shows «قريبًا» while nothing inside it works. Existing roles receive none of these keys; new databases seed them to the owner and admin roles. On an existing deployment a superadmin must grant them to the client's admin role first (AC-14).
- **Home order.** Heading row, sections, then «محتاج مني» with its own visible heading. `HomeHeader` was split out of `HomeInbox`.
- **Tests.** New `packages/shared/test/sections.test.ts` and `apps/web/src/pages/sections.test.tsx`. Three Home tests (administration tile, stakeholder path, catalog-only engineer) now go through the hubs. The greeting test asserted that no «محتاج مني» heading exists; it now asserts the order greeting, sections, inbox.
- **Verification.** Lint passed. 1,262 of 1,263 Vitest tests passed on a throwaway PostgreSQL 18 cluster with Node 26.12.1 (engines specify 24). The failing test (`pages/admin/data.test.tsx`, "previews the selected entity…") fails the same way on `main`. Two long fulfilment tests hit the 5-second limit while builds and a browser ran beside them. They take about 3 seconds with and without this change, and passed in the final run. Chromium at 360 and 1280 px, light and dark, walked every permitted section as a superadmin, engineer, site manager and buyer without overflow or page errors. A new role holding only `treasuries.view` saw that branch alone.
- **Known issue on `main`, unchanged.** Type errors in `modules/data/files.ts` and `features/admin/data-transfer.tsx` make `pnpm typecheck` and `pnpm build` fail. The browser checks used `vite build` directly. Fix these before the next deployment.
- **Deferred.** Everything inside the planned screens. No dependencies, migrations or API routes were added.

## Fix — Production build and the import test (2026-12-11)

- `pnpm build` and `pnpm typecheck` pass again. They had failed since the data-repair change (`64749e1`). `modules/data/files.ts` sorts a copy instead of calling `toSorted`, which the ES2022 library types lack. `modules/data/exceljs.d.ts` declares the `dataValidations` range API that ExcelJS 4.4 ships without types. `data-transfer.tsx` states that every entity has a first column. Runtime behaviour is unchanged.
- The failing import test in `pages/admin/data.test.tsx` mocked the API response from before the repair feature. Its mocks now match `DataDraftPreview`, and its second drop targets «replace file», the label shown once a file is selected. No assertion changed.
- Lint, typecheck, the full build and all 1,263 Vitest tests passed. This closes the known issue listed under P20 and the follow-up listed under the 2026-12-10 merge. The Docker image was not built because the Docker engine was not running.

## P21 — Treasuries and عهدات (2026-12-11)

- **Built.** `/finance/treasuries` lists treasuries with balances and the company total. A treasury page records deposits, withdrawals and transfers, and shows its log. `/finance/custodies` lists everyone's عهدة for `custodies.viewAll` holders, and opens the person's own one for everyone else. The accountant hands over and settles from there. Spec 11 holds the rules, permissions and API.
- **Ledger.** Migration `20261211000000_cash_ledger` adds `Treasury` and the append-only `CashMovement`. Balances are always summed from movements. Checks enforce the shape of each movement type and a trigger refuses updates and deletes. `apps/api/src/modules/cash/service.ts` has one function, `record`, that moves money. Later phases should extend it with new movement types and not write movements elsewhere.
- **Decisions agreed with the owner.** A عهدة can go negative and a treasury can't. Handover and settlement are done by the accountant, who picks the treasury.
- **Decisions made here.** Deposits, withdrawals and reversals require a statement. Only an empty treasury can be stopped. A resent form is recorded once through its `requestKey`. Settlement is always for the whole balance and is refused if the balance changed. Site scope doesn't apply to money accounts. The maintenance reset now clears cash movements and keeps the treasuries, and its confirmation text says so.
- **Permissions.** Six new keys beside the two from P20. New databases give all eight to the accountant role, viewing to the owner, and `custodies.view` to engineers, site managers and purchasing. The admin role no longer gets the treasury and عهدات view keys on new databases. On existing databases a superadmin grants them (AC-4, AC-14).
- **Verification.** Lint, typecheck, `pnpm build` and all 1,316 Vitest tests passed on a throwaway PostgreSQL 18 cluster with Node 26.12.1. New tests cover simultaneous withdrawals, resent forms, reversals, negative عهدات, database constraints and visibility. Chromium at 360 and 1280 px walked handover, settlement, a reversal that left a negative عهدة, and a refused overdraft, as the accountant, an engineer and the owner.
- **Deferred.** Spending from a عهدة (P22), backdated movements, notifying a person about a handover, and cash reports or Excel export. No dependencies were added.

## P22 — Direct purchases and site costs (2026-12-11)

- **Built.** `/procurement/materials/direct` lets a person record a purchase or an expense from their own عهدة for a site in their scope, with optional catalog items and invoice photos. `/sites/costs` lists the sites with what was spent on each. A site shows its total, who paid (each عهدة and treasury), what it went on, and the full history for any period, filterable by payer. Accounting records costs there from a treasury or anyone's عهدة. `/master-data/expense-types` manages the expense types. Spec 12 holds the rules, permissions and API.
- **Data.** Migration `20261211100000` adds the `SITE_COST` ledger type alone, because PostgreSQL can't use a new enum value in the transaction that adds it. `20261211100100` adds `ExpenseType` with three starters, `SiteCost`, `SiteCostItem` and `SiteCostImage`, and rebuilds the ledger's shape check, which now refuses unknown types. The amount and payer live only on the cash movement, so reversing it voids the cost everywhere.
- **Shared code.** `recordMovement` in the cash service is the one way to move money. Photos reuse the catalog image pipeline under the `site-costs/` storage prefix. Priced requests use `committedTotal`, built on the spending report's query.
- **Decisions agreed with the owner.** No approval, optional photos, a written description with optional items, and editable expense types paid from a عهدة or a treasury. Spec 10 records the owner's answers for P23, P25 and P26. P24 is postponed.
- **Decisions made here.** With items, the amount is their sum. The spending date can't be in the future. Priced requests are shown beside a site's total and not inside it until invoices exist in P23. Photos can be added later and not removed. The maintenance reset also clears costs and their photos, and its confirmation text says so.
- **Bug found by a test and fixed before release.** A malformed item amount reached the decimal sum in the shared schema and would have returned 500. It now returns 422.
- **Verification.** Lint, typecheck, `pnpm build` and all 1,367 Vitest tests passed on a throwaway PostgreSQL 18 cluster with Node 26.12.1. Chromium at 360 and 1280 px walked an engineer's purchase with an item and a photo, a عهدة going negative, accounting costs from a treasury and a عهدة, a reversal that reduced the site total, and a site manager limited to their site.
- **Deferred.** Excel export and site budgets (P26). Direct purchase prices don't update the catalog's «آخر سعر شراء», whose records require a supplier and a request. P25 needs both sources for valuation. If `STORAGE_PUBLIC_BASE_URL` is set, invoice photos are public to anyone with their unguessable link, as catalog images are. No dependencies were added.
