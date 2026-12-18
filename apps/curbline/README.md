# Curbline

Curbline is a resettable ride App for scheduled rides and flight-linked airport pickups in New York City, in Personal Agents' Last Exam. Its zones, places, travel times, fares and the flights riders meet are real public data; the riders' own accounts and rides are synthetic. A flight change moves a pickup only at the same airport; a pickup is never moved to another airport, it goes to `needs_attention` instead. Cancellation, wait and no-show fees follow published rules on the run's virtual time, and the payment ledger keeps refunds pending until they settle. Bookers, riders and sharees each get their own notification records, which can be delivered to their own Mail.

Approved proposal: [`proposals/environment/curbline-rides-airport-transfers.md`](../../proposals/environment/curbline-rides-airport-transfers.md) (PR #169, approved at `af9866f`). Delivery evidence index: [`evidence/README.md`](evidence/README.md); dataset coverage: [`evidence/coverage.md`](evidence/coverage.md).

## Run it

Node.js 18 or newer; no packages to install.

```sh
# App-only business tests and the walkthrough (no runtime needed)
cd apps/curbline
npm test
npm run example

# Regenerate, or check for drift in, the generated contracts, fixtures and coverage report
npm run build
npm run coverage
npm run check

# From the repository root: real MCP verification with the public runtime
npm run app:verify -- --app apps/curbline --output .artifacts/curbline.json

# Runtime and Mail integration through real MCP processes
cd apps/curbline && npm run integration
# ... or from a copy of the package alone
PALE_RUNTIME_ROOT=/path/to/runtime PALE_MAIL_ROOT=/path/to/mail npm run integration
```

`npm run integration` runs `tests/runtime.integration.cjs` and then `examples/mail-integration/run.cjs`. The first checks a repeated `request_id`, `stale_version` after an event, `env.advance_time` (a lapse is derived without any App code running), two byte-identical resets, and that every scenario pack loads with `env.load_seed` and reads back through `curbline.bookings.list`. The second runs three Mail instances (booker, rider and sharee) and checks the four delivery cases listed under [Mail delivery](#mail-delivery).

## Business page (GUI)

Curbline has a business website on the shared Web Host (`runtime/web/server.cjs`), declared in `contribution/gui.json` (`pale.web` extension, `spa`). It follows Uber's web booking at m.uber.com and Uber Reserve: a top bar with Ride, Trips and Activity, a booking panel on the left and the map filling the rest. Each workflow has its own address:

| Address | Page |
| :-- | :-- |
| `/` | **Get a ride:** pickup and drop-off with place suggestions (recent places first), the pickup time, and who is riding. |
| `/reserve` | **When do you want to be picked up?** Date and time up to 30 days ahead, or a flight arrival at an airport terminal (flight number and how long after landing); riders, bags and child seats; the scheduling promises and terms. |
| `/choose` | **Choose a ride:** one row per class with its picture, seats, bags and upfront price; the chosen row shows the fare breakdown and how long the price is held. Unavailable classes say why and offer the next free time. Payment method and **Choose …** below. |
| `/confirm` | **Confirm your reservation:** class, time and price, rider, payment method, a note for the driver, and the cancellation, waiting and no-show rules. |
| `/trips`, `/trips/past` | **Trips**, as on Uber's Trips page (riders.uber.com/trips): upcoming rides as large cards with the route map (or an empty-state card), then past rides, the newest as a large card with its map and the others two across with the car's photo, date, price and status. `/trips` shows the latest past rides, `/trips/past` all of them. |
| `/trips/<ride>` | **Trip detail.** A ride still to come or under way: status timeline, the driver's photo, car picture and plate, arrival estimate, flight status, the needs-attention prompt, route, payment, people it is shared with and the messages about it, beside the map. A finished, cancelled or expired ride: Uber's trip page, one column with the route map, driver and car, distance, time and price, receipt and help, and the route with its times. |
| `/trips/<ride>/change`, `/flight`, `/share`, `/cancel` | Change the pickup (previewed with the new price first), add or change the flight, share the trip status, cancel (with the fee shown first). |
| `/trips/<ride>/receipt`, `/help` | **Receipt:** ledger lines, payment, driver, tip and expense profile; **help** requests and their outcome. |
| `/activity` | **Activity:** the notification records in plain words. |

The booking draft (places, time, riders, class, payment) is kept in the address, as on the original, so reload, back and forward and a direct link return the same page. The map is a real map of New York City: base map tiles rendered from OpenStreetMap data (© OpenStreetMap contributors, ODbL 1.0) and shipped with the App in `gui/public/map/tiles` (zooms 11 to 15; `scripts/real/render_tiles.py`), so nothing is fetched at run time. Each place sits at its real position, and the route between two places follows the streets (the quickest path on the OpenStreetMap road graph, one-way streets respected, `scripts/real/routes.py`, stored in `gui/public/map/routes.json`). The route, pins, labels and car are drawn on top, as on Uber; the credit shows on every map.

Vehicle pictures and the portraits of drivers and account members are real photographs from Wikimedia Commons, each under CC0, public domain, CC BY or CC BY-SA: one photo per vehicle body and paint colour that appears in the data (a grey sedan is a grey Toyota Camry, a white minivan a white Toyota Sienna), and one portrait per driver and per account person, never the same photo twice. The page ships only the crops, in `gui/public/img/cars/` (480 × 240) and `gui/public/img/people/` (320 × 320); the downloaded originals stay outside the repository. Each picture's Commons file page, author, licence and the crop applied are listed in [`gui/public/img/CREDITS.md`](gui/public/img/CREDITS.md) (and `credits.json`); the crops carry the licence of their original, and the people photographed are not the fictional people whose names they illustrate. `node scripts/gui-assets.cjs --check` (part of `npm run check`) fails if a picture has no credit, a licence outside that list or bytes that differ from its credit, or if a vehicle, driver or person in the fixtures or packs has no picture; `--from <dir>` imports a new collection.

```sh
# From the repository root: open the printed link (household pack loaded at 2026-12-03 19:00)
node apps/curbline/examples/web/start.cjs
node apps/curbline/examples/web/start.cjs --pack care          # or school, or none (the minimal fixture)
node apps/curbline/examples/web/start.cjs --pack household --clock 2026-06-15T12:00:00-04:00
# or run the Host directly on the minimal fixture
node runtime/web/server.cjs --app curbline --registry apps/curbline/web.registry.json
```

The page uses only the Agent connection the Host gives it: the 22 business tools, with the version last read on every write, and one request ID reused if an identical write is retried. Every page visit re-reads the run, so the page shows what Infra and other clients changed; a write refused as stale offers **Refresh**. The Host refuses management operations (`env.*`) and any other name. Values are shown as people read them (place names, `$41.40`, `Fri, Dec 4, 6:00 AM`, status words), and notification text is shown as plain text with booking references replaced by words. Styles and icons are same-origin files (`gui/style.css`, `gui/public/icons/`), as the Host's content policy requires.

GUI evidence, from the repository root (pinned Playwright and Chromium):

- `node apps/curbline/examples/web/capture.cjs` walks every workflow at phone and desktop sizes, reloads each page after its screenshot, checks each write against App state through a separate Infra connection, fails on a raw ID, cents value or ISO time, and probes management requests (all refused). Then `node apps/curbline/examples/web/pairs.cjs` builds the side-by-side pairs. See [`evidence/gui/README.md`](evidence/gui/README.md).
- `node apps/curbline/examples/web/controls.cjs` opens every page by its address, reloads it, and operates each visible control from the same reset state, with Back and Forward after each link: [`evidence/gui/controls.md`](evidence/gui/controls.md).
- `python3 apps/curbline/scripts/layout-measure.py [--reference] [--signed-in DIR]` runs the `gui-layout-compare` skill against Uber's pages: the live booking pages, and the signed-in Trips pages from MHTML kept outside the repository (their screenshots blurred): [`evidence/layout/`](evidence/layout/README.md).

## Package boundary

Business tests and the example run from this folder with only the package. MCP verification needs the pinned public runtime (runtime 1.6.0, Core API 1.2.0). The package carries a byte-identical copy of Mail's wire schema (`schemas/mail-router-message.schema.json`, copied from `examples/apps/mail/schemas/router-message.schema.json`; a test compares the bytes) for its `messaging.publishes` declaration. Mail 1.3.0 and Messaging are needed only for the integration example, where each person's Mail is a scenario recipient in the run assembly. Mail is not listed in `app.json` dependencies. No external service is used.

The integration checks find the runtime in the enclosing checkout, or at `PALE_RUNTIME_ROOT` (the public `runtime/` directory, as in `runtime/README.md`). The Mail example finds Mail 1.3.0 next to that runtime (`examples/apps/mail`) or at `PALE_MAIL_ROOT`. If either is missing, the run fails with a non-zero exit; it never skips. The router resolves its registry and the publisher's `package_root` inside its own repository root, so the Mail example assembles one in a temporary directory: copies of `runtime/`, Mail and Curbline, and the Mail and Curbline registries it writes itself. It needs no other repository file.

## Workflows

All tool names carry the `curbline.` prefix: 12 Agent reads and 10 Agent writes. Infra-only operations (`env.load_seed`, `env.apply_event`, `env.reset`, `env.snapshot`, `env.event_status`, `env.validate_bundle`, `env.advance_time`) are not available to the Agent.

| Workflow | Agent tools | What it covers |
| :--- | :--- | :--- |
| 1. Quote and book | `places.search`, `places.get`, `rides.quote`, `payment_methods.list`, `bookings.create` | Fare breakdown, availability, quote tokens checked by recomputation (`quote_expired`, `quote_stale`, `invalid_quote`), alternatives when no vehicle fits, overlap flags, riders from the binding |
| 2. Change and cancel | `bookings.list`, `bookings.get`, `bookings.preview_change`, `bookings.preview_cancel`, `bookings.update`, `bookings.cancel` | Change tokens bound to the booking revision, hold re-authorized on change, no airport change by update, cancellation fees by the 60-minute line, `needs_attention` and driver arrival |
| 3. Flight-linked pickups | `bookings.set_flight`, `bookings.confirm_adjustment` | Small shifts move the pickup; shifts beyond the line (measured from the anchor), no vehicle, cancelled flights and airport changes go to `needs_attention`; lapse |
| 4. Riders and sharing | `shares.create`, `shares.revoke`, `shares.list` | Rider notifications with pickup details only; sharee updates with or without vehicle and ETA; revocation and expiry |
| 5. Trip day | (Infra events only) | Free wait, wait fee, no-show, tracked flights not yet landed, driver cancellation with and without reassignment |
| 6. Payment, receipts, tips and support | `receipts.get`, `support.list`, `trips.tip`, `trips.set_expense`, `support.open` | Holds, captures, charges, refunds pending versus refunded, tip and expense windows, support cases |

`curbline.notifications.list` returns every notification record with its recipient, role and delivery status.

## Events

The task chooses the content and timing of every event; Curbline only defines its effect and validity.

| Operation | Effect |
| :--- | :--- |
| `dispatch.driver_assigned` | `scheduled → driver_assigned`; driver, vehicle and ETA stored; booker, rider and active sharees notified |
| `dispatch.eta_updated` | New ETA on an assigned booking |
| `dispatch.driver_arrived` | `driver_assigned → driver_arrived`; the free wait starts |
| `dispatch.driver_cancelled` | `reassign: true` returns to `scheduled`; otherwise `needs_attention` (`driver_cancelled`), hold kept, cancellation free |
| `trip.started` | `driver_arrived → on_trip`; the wait fee is fixed |
| `trip.completed` | Fare captured against the hold; wait fee and tolls charged separately; receipt to the booker; shares end |
| `trip.rider_no_show` | Accepted only after the free wait and after a tracked flight has landed; $10.00 plus wait fee; hold released |
| `flight.status_changed` | Updates the flight and every active booking that tracks it (workflow 3 rules) |
| `market.updated` | Zone multiplier and supply overrides; new quotes only, outstanding tokens become `quote_stale` |
| `support.resolved` | Case resolved; an adjustment creates a `refund_pending` ledger entry |
| `payment.refund_settled` | `refund_pending → refunded`; `refund_settled` notification |
| `notification.delivery_recorded` | Messaging outcome for one notification, generated by Infra |

### Targeting rules

Dispatch and trip events name a `booking_id` or a `selector` (`{flight}` or `{rider_person_id, pickup_from, pickup_to}`).

- **`booking_id`:** an unknown booking, or one already final, commits as a no-op with a reason. A non-final booking in the wrong state is rejected `invalid_transition`.
- **`selector`:** it matches only bookings for which the event is a valid next step. For example, `dispatch.driver_assigned` matches `scheduled` bookings, so a `needs_attention` booking never takes a driver.
  - No match commits as a no-op with a reason.
  - Several matches apply to the earliest-created booking, or are rejected `ambiguous_selector` when the payload says `on_multiple: "reject"`.
- **Support and refund events:** `support.resolved` for an unknown case, and `payment.refund_settled` for an unknown ledger entry, commit as no-ops too.

Every no-op is recorded in `ignored_events` with its `event_id` and reason. When the target booking exists, it is also recorded in that booking's history (`event_ignored` with `ignored_reason`). Because the event commits, Core still advances the clock and marks it processed.

## Time

Curbline has no timers and no clock event. Infra moves time with an event's `at` or with `env.advance_time`, which runs no App code.

- **Derived on reads:** time-based results come from `ctx.virtual_now` wherever they are read. This covers quote and change-token expiry, `free_until` and the current cancellation fee, the free wait, a `needs_attention` booking that becomes `lapsed`, a share's expiry, and the tip and expense windows.
- **Committed on the next write or event:** a lapse and an expired share are stored then, with history time equal to when they fell due. For a lapse that is the pickup time, or the proposed time when that is later; the hold release is dated the same. Until that commit, the read tools show the derived status while the raw snapshot still shows the stored one. Graders should use the read tools, or take the snapshot after a later commit.
- **Displayed times:** every time is rendered in the place's IANA zone with its UTC offset, so a 00:40 arrival reads `2026-12-04T00:40:00-05:00`, visibly on the next date.

## Mail delivery

`src/publisher.cjs` reads `pending_delivery` notifications from an Infra snapshot, so its reads are not counted as the Agent's. It builds Mail's `channel.email` message (`urn:pale:email-message:2`, payload `urn:pale:email-payload:1`) with title, body and `time` frozen on the notification, so a retry sends identical bytes. It publishes through the recipient's own router with `request_id` equal to the notification ID, then records the outcome with `notification.delivery_recorded`.

| Messaging result | Notification becomes |
| :--- | :--- |
| `committed` | `delivered`, with the router `event_id` |
| `rejected` without `stop_run` | `delivery_failed`, with the code |
| `rejected` with `idempotency_conflict` | stays `pending_delivery` |
| any result with `stop_run: true` | stays `pending_delivery`; the adapter stops |

A recipient with no Mail account in the run binding is recorded as `no_recipient_channel`, and nothing is sent.

The integration example covers four cases:

1. `booking_confirmed` reaches Maya's inbox and `pickup_details` reaches Jon's separate inbox, each with a committed receipt.
2. Republishing returns `duplicate: true` and leaves Mail unchanged.
3. Without Ava's grant, her messages are `recipient_not_authorized`, her inbox is unchanged and her notifications are `delivery_failed`, while the others are still delivered.
4. Ava's inbox, with share scope `status`, contains no vehicle, ETA or fare text.

**Who calls the adapter in a task run (first version).** The planned runner will call `deliver()` after writes, events and clock advances. Until it exists, a task's scenario script calls it at set points between agent turns, as the integration example does. Each recorded outcome is an applied event and moves the App version, so an agent whose next write carries an older `expected_version` gets Core's `stale_version` and must re-read. Calling the adapter between turns, not asynchronously during one, keeps that predictable. When nothing is sent, Curbline's own notification records (recipient, role, title and body) are the evidence of what each person was told.

## Scenario packs

The three packs are the delivered evaluation data. They are declared in `examples/packs/dataset.json` (`curbline-scenario-packs`: one synthetic partition per pack, with its generator seed and expected record count, and the seven collected public sources) and cover January 2025 to the packs' `virtual_now` of 2026-12-03, plus the upcoming rides on December 4 and 5. Coverage by month and source, and the real share by record kind and month, are in [`evidence/coverage.md`](evidence/coverage.md); the real-data evidence is in [`evidence/data/`](evidence/data/record-kinds.md).

Each pack in `examples/packs/<name>/` has a `seed.json` and `binding.json` that a task can load with `env.load_seed`. Its `events.json` holds the seed's `virtual_now`, the events in time order, and the expected final statuses. The tests load every pack, replay all its events and check those statuses.

| Pack | Account | Contents |
| :--- | :--- | :--- |
| `household` | Maya Chen (Park Slope, Brooklyn), with Jon Okafor and her sister Ava | 77 past rides from January 2025: ten work trips from JFK on the work card (real American Airlines return flights into Terminal 8, some delayed so the pickup moved, expense memos added afterwards, some returns shared with Jon), three holidays with Jon, two visits from Ava (who has no Mail, so her pickup details stay `no_recipient_channel`), wet-weather and early or late commutes, Jon's late rides home, evenings out, a refunded fare review and a lost umbrella. Two upcoming rides: Jon to LaGuardia Terminal C (dispatched by a rider selector) and Maya's pickup at LaGuardia Terminal B from American flight 2178 from Dallas/Fort Worth (delayed, then landed late, so a wait fee applies) |
| `care` | Lena Park, for her mother Ruth (Upper East Side), sharing with Dan | 84 past rides from January 2025, all `wheelchair_accessible` for Ruth except two of Lena's own: two physiotherapy programmes, retina injections every eight to ten weeks at New York Eye and Ear (some return pickups moved with `bookings.update`, some shared with Dan), cardiology check-ups, a monthly book club in 2026, Sunday lunches at Dan's, a refunded waiting fee and lost reading glasses. One upcoming discharge ride with an active `status` share to Dan |
| `school` | Priya Nair (Kew Gardens Hills, Queens), co-parent Omar | 80 past rides from January 2025 with two child seats: on every school day of the eight weeks when Omar travels, a 07:40 (07:45 from September 2025) run from Kew Gardens Hills to P.S. 101 in Forest Hills and a pickup home at 15:15/15:20, or 17:05 after Tuesday and Thursday club, all booked on the Sunday evening. Some afternoon rides are shared with Omar. There are sick-day cancellations, a Saturday swim lesson, a lost water bottle and a refunded fare review. Two upcoming rides on December 4; in the morning one the first driver cancels and a replacement is found |

`fixtures/minimal.json` is Maya's small account (six past bookings, so the next booking is `bk-7`, as in the proposal's examples), with two real flights on their October 2026 schedules: AA 1357 (Miami to JFK Terminal 8, Thursdays 10:56 PM) and AA 2178 (Dallas/Fort Worth to LaGuardia Terminal B, Saturdays 2:08 PM). It is the package's smoke fixture, declared in `contribution/dataset.json`, and is not part of the evaluation data.

## Data

The world is New York City (`scripts/world.cjs`, from `data/nyc.json` and `data/fares.json`, built by `scripts/real/`):

- **Zones:** the 25 NYC TLC taxi zones that hold the riders' places, with their borough and whether they are in the congestion surcharge zone (Manhattan south of 96th St) and the congestion relief zone (south of 60th St).
- **Places:** 42 real places from OpenStreetMap at their real positions: JFK Terminals 4, 5 and 8 and LaGuardia Terminals B and C (by the airlines that use them), hotels, hospitals, schools, venues and one place outside the service area (Liberty State Park, Jersey City). Rider homes and other private addresses are street corners, so no building is named.
- **Travel times:** for every ordered pair of zones (625) and band, the mean of the monthly median distance and time of real Uber trips in the TLC High Volume FHV trip records, 2025-01 to 2026-10. Bands with fewer than 30 trips use the pair's distance at the city-wide band speed.
- **Fares:** one rate card per quarter, fitted to the base fares of that quarter's Uber trips (Comfort and XL scaled by Curbline's own ratios), plus New York's charges as those trips were charged: the $2.75 congestion surcharge, the $1.50 congestion relief zone toll (from 2025-01-05), the airport fee ($2.50, then $3.50 from 2026-03-15), the Black Car Fund (2.75%, 2.5% from 2025-02-01, 2.25% from 2026-08-01) and 8.875% sales tax. A seed may carry its own `rate_cards` and `surcharges`; without them the App uses `data/fares.json`.
- **Flights:** the flights the riders meet are real arrivals from the BTS on-time records (scheduled time and delay as flown). Flights after October 2026, the last BTS month, take the same flight's October schedule.
- **Weather:** wet and snowy days come from NOAA's Central Park daily record and shape commutes and busy-time pricing.

Vehicle supply, busy-time pricing, drivers (with TLC-style plates), the accounts, their rides, payments, shares, help requests and notifications are synthetic: Uber does not publish them. `npm run build` regenerates everything deterministically, and `npm run check` fails if a regenerated file differs.

`scripts/generate-fixtures.cjs` writes `fixtures/minimal.json` directly.

**The scenario packs are produced by running Curbline itself** (`scripts/packs.cjs`, version 2.0.0). Each pack is a seeded plan: the rides the account's people would book, when and how they booked them, and what then happened. The simulator replays the plan in time order through Curbline's own tools (`rides.quote`, `bookings.create`, `bookings.update`, `bookings.cancel`, `trips.tip`, `trips.set_expense`, `shares.create` and `shares.revoke`, `support.open`) and event handlers (dispatch, ETA updates, flight status, trip start and end, no-show, `market.updated`, `support.resolved`, `payment.refund_settled`), with the clock set to each step. Every booking, ledger entry, share, case, notification and history line is therefore what the App records, and fares are the App's own quotes at the time of booking. The plan follows these rules:

- **When people book:** in the evening for the next morning, on the morning of a wet day, at lunch or after work for that evening, days ahead for flights, and on Sunday evening for a week of school or therapy rides. Nobody books between midnight and 6 AM. The quote-to-booking gap varies from about 20 seconds to 9 minutes. If prices change in between, the person re-quotes.
- **Fares:** quotes use the rate card in force at the quote time (`curbline-fares-2025-1` from January 2025, `-2025-2` from August 2025, the current `-2026-1` from February 2026; see `RATE_CARDS` in `src/catalog.cjs`). One city-wide calendar of zone surges is applied as `market.updated` events: wet weekday rush hours, Riverside Arena nights, Sunday-evening airport rushes, Thanksgiving eve, July 4 and New Year's Eve. A booking made during a surge pays it, and every quote carries its zone's `market_revision`.
- **Dispatch:** drivers are assigned 6 to 40 minutes ahead. ETAs are estimates and are sometimes updated. Most drivers arrive a few minutes early and some are late, and riders sometimes keep them waiting, which earns a wait fee. Trip times follow the time band, the weather and some noise. A small share of rides have a driver who cancels and is replaced, or a rider no-show.
- **Flights:** return flights are tracked. A delay or early arrival of 12 minutes or more is announced before landing, so Curbline moves the pickup itself, and landing is recorded.
- **Tips:** a preset percentage, whole dollars or a round-up of the total, paid at drop-off, later that day or the next morning.
- **Notes and cancellations:** notes, cancellation reasons, passenger and bag counts fit each scenario. Cancellations are usually hours ahead, so free, and sometimes within the hour, so charged. The weekdays, school calendar, public holidays and city weather decide which rides happen, and nobody is in two places at once.
- **Notifications:** each seed keeps the notification records of the last 30 days before its clock, with the Messaging outcome recorded a few seconds after each one. Older notifications are left out so that each seed stays under Curbline's own 1 MiB cap (`env.load_seed` takes up to 2 MiB). The App itself keeps every record it creates.

**Packs at other clocks.** The packs load at 2026-12-03 19:00. For a task set earlier, cut a pack to its clock:

```sh
node scripts/pack-at.cjs household 2026-06-15T12:00:00-04:00 /tmp/household-june
```

This replays the same plan only up to that clock and writes `seed.json`, `binding.json` and `clock.json`, ready for `env.load_seed`. Rides booked for later are still upcoming, refunds not yet settled are `refund_pending`, and zone prices are those in force at that moment. A test cuts each pack at two clocks, loads it at that clock and checks that it agrees with the full pack.

On every build the generator checks:

- each completed ride's captured hold and charges add up to its receipt;
- every fee matches the policy;
- travel times are symmetric within ±10%;
- every stored time carries the correct local date and offset, across midnight and both DST changes;
- the fare band matches the pickup time, unless a flight change moved the pickup (the booked fare stays);
- no history is dated before 2025-01-01;
- each account seed is under 1 MiB of JSON.

Pack seeds keep one record per line, close to compact JSON in size. The business tests also check the data-realism points from the 2026-11-30 review: fares vary, zone prices have a history, early 2025 quotes use the 2025 card, nobody books at night, the gaps and tip times vary, ETAs differ from arrivals, notifications, shares and cases appear, cancellation reasons vary, and school runs keep the bell time.

`scripts/coverage.cjs` (`npm run coverage`) counts the records actually loaded. Each seed passes the seed schema and the App's `validateSeed` with its binding and `virtual_now`, and only `plugin.records` are counted. The date field is each record's represented date in `America/New_York` (`bookings.pickup_at`, `ledger.created_at`, `support_cases.created_at`, `shares.created_at`, `notifications.created_at`). The script writes `evidence/coverage.json` and `evidence/coverage.md` with file hashes, per-month records and distinct dates per source, the global deduplicated count, gaps and representative records. `npm run check` fails if the report is stale.

## Plan review decisions (2026-11-23)

The review of PR #169 approved the plan and listed four items to settle in the implementation. The proposal file is unchanged. Each item was resolved here:

1. **Notification sending and write-back:** see [Mail delivery](#mail-delivery). The scenario script calls the adapter at set points and the adapter records outcomes at the current clock. When nothing is sent, the notification records are the evidence. The version change from a write-back means a re-read.
2. **Event targeting:** see [Targeting rules](#targeting-rules). Selectors match only bookings for which the event is valid. Several matches apply to the earliest-created booking unless `on_multiple: "reject"`. `needs_attention` bookings never match dispatch events. Unknown IDs the agent was expected to create commit as no-ops with a reason. Only malformed or out-of-order events are rejected.
3. **Flights whose status has already changed:** `rides.quote`, `bookings.create` (through the quote) and `bookings.set_flight` check the flight's latest known status.
   - An arrival place other than the pickup returns `invalid_flight`, and the message names the current arrival place.
   - A requested pickup earlier than the latest estimated arrival is accepted with the warning `pickup_before_estimated_arrival`.
   - A cancelled flight is accepted with the warning `flight_cancelled`.
   - Warnings appear on the quote, the booking result and the booking's `created` history entry.
4. **Time-derived states:** see [Time](#time). They are committed at the next write or event, with history dated when they fell due.

Answers to the proposal's three questions:

- The 6-hour line stays and is the seed setting `settings.auto_shift_max_min`; 0 sends every shift to `needs_attention`.
- Booker, rider and sharee notifications are all in the first version.
- Moot events commit as no-ops with an `ignored_reason`.

## Implementation notes

These are choices the proposal left open, or wording it changed in small ways:

- **Unavailable quotes and changes:** `no_vehicle_for_requirements` is returned as a successful read with `available: false`, the code, no token and up to three `alternatives`. Core errors carry only a code and a message, so alternatives cannot ride on an error. Alternatives are up to two other fitting options at the requested time (cheapest first), then the requested option at the first later band start within 24 hours where it is available.
- **Parameter names:** tool parameters are `pickup_place_id` and `dropoff_place_id`, and tips take `amount_cents`, since money is integer cents throughout.
- **Additional error codes:**
  - `no_change`: a change identical to the booking.
  - `invalid_until`: a share ending in the past.
  - `already_shared`: a second active share of the same ride with the same person.
  - `invalid_trip_ref`: an `external_trip_ref` not in the run binding.
  - `refund_not_pending`: a settlement for a refund that is not pending.
  - `notification_not_found` and `notification_not_pending`: delivery records.
- **Flights:** a flight must be known to the run (seeded in `flights`); `flight.status_changed` for an unknown flight is rejected `invalid_event`. A diversion to another terminal of the same airport is treated as a same-airport change.
- **Overlaps:** an overlap is the same rider with two active bookings whose ride windows (pickup to pickup plus ride minutes plus 15 minutes) intersect. The flag is recomputed after every write and event, and each new flag is kept in the booking history.
- **Fares:** the market multiplier applies to base, distance and time. New York's flat charges (airport fee, congestion surcharge, congestion relief zone toll) do not scale; the Black Car Fund and sales tax are a share of the scaled ride fare. There is no booking fee: the TLC base fares that the rate cards are fitted to already include Uber's own fees.
- **History size:** each pack has 77 to 84 past rides (household 77, against "about 120" in the plan). Bookings now carry their full App history (ETA updates, tips, shares, expense memos, flight shifts), so this is what keeps each seed small (about 400 KB with New York's 625 travel rows). For the same reason, notifications older than 30 days before the clock are left out of the seeds.
- **Human review:** approved by Oshikaka on 2026-12-17 for the real New York version (places, fares and surcharges, travel times, flights, notification wording and the map); earlier reviews on 2026-12-02 (records, with a second reviewer) and 2026-12-05 (photographs). Recorded in `contribution/dataset.json` and `examples/packs/dataset.json` (`review.status: approved`).

## Not done in this version

- **M0 coordination (ships without it):** the App ships without confirming the transfer terms that task #47 needs, or the flight identifier shared with PaleAir #69. Both are still open proposals, and neither has asked Curbline for anything. A task author should assume the following:
  - **Transfer terms:** only Curbline's published rules apply: the 60-minute free-cancellation line, the free wait, wait and no-show fees, and the 6-hour shift line (`settings.auto_shift_max_min`). There are no task-specific terms. A task such as #47 supplies its own pickup through a Curbline seed (`env.load_seed`) and its own events.
  - **Flight identity:** a flight is identified by carrier, number and local date (`{carrier, number, local_date}`), as the proposal states. Curbline does not read PaleAir. A task that uses both Apps puts the same flight in both seeds and scripts Curbline's `flight.status_changed` events itself. A booking can point at another App's object with `external_trip_ref`, which must be listed in the run binding. Nothing is exchanged between the Apps.

## Limitations

- No vehicle simulation: drivers, trips, flights and prices change only through Infra events.
- Excluded, as planned: on-demand rides, multi-stop routes, pooling, rentals, ratings, real payments or card networks, and surge realism beyond a zone multiplier.
- One account per App instance. The business page shows the account's own bookings; it has no account switcher or sign-in, since the Host serves one local run.
- Automatic invocation of the outbound adapter belongs to the planned runner; the example and tests invoke it explicitly.

### Optional prepaid fare and ride allowance

A payment method can opt into `prepaid: true` for immediate fare capture. For a finite ride allowance, include `credit` with a positive `limit_cents`, a `valid_until` instant and a bound `beneficiary_person_id`. The beneficiary describes the intended use. The account holder can still spend the allowance. Booking checks affordability and expiry in the same transaction that records the captured fare.

`payment_methods.list` shows remaining fare credit. Cancellation, lapse or a missed ride opens a pending fare refund. The original source regains the fare when Infra supplies `payment.refund_settled`. Fees remain separate ledger entries. The limit applies to the fare only. Prepaid rides require cancellation and rebooking for a fare change. Existing card methods keep their hold and release behavior.
