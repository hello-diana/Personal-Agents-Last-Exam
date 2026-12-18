'use strict';
// Notification records: one per recipient, with an ID derived from the booking, kind, sequence and
// recipient. Title, body and time are frozen at creation so a delivery retry sends identical bytes.
// Riders get pickup details only (no fare, payment method or other bookings); sharees get status,
// plus vehicle and ETA only with scope status_and_eta.
const {dollars, personName, mailAccount, flightLabel} = require('./common.cjs');
const {render, human, ms} = require('./time.cjs');
const {NOTIFICATION_KINDS, OPTION_NAMES} = require('./catalog.cjs');
const {tz, freeUntil} = require('./bookings.cjs');

const short = personId => personId.replace(/^person-/, '');
const placeName = (data, id) => data.places.find(p => p.place_id === id)?.name || id;
const airportName = (data, id) => { const p = data.places.find(x => x.place_id === id); return p?.airport_name || p?.name || id; };
const card = (data, b) => { const m = data.payment_methods.find(x => x.payment_method_id === b.payment_method_id); return m ? m.brand + ' ••' + m.last4 : 'your card'; };
const vehicle = b => (b.vehicle ? `${b.vehicle.color} ${b.vehicle.make_model} (${b.vehicle.plate})` : null);

function id(data, b, kind, recipient) {
  const word = NOTIFICATION_KINDS[kind].short;
  const seq = data.notifications.filter(n => n.booking_id === b.booking_id && n.kind === kind && n.recipient_person_id === recipient).length + 1;
  return {notification_id: 'n-' + b.booking_id.replace(/-/g, '') + '-' + word + '-' + seq + '-' + short(recipient), seq};
}

// Text for one recipient, written as the rider reads it: plain sentences, no booking IDs or raw option
// values. `info` carries the event-specific facts.
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const optionName = o => OPTION_NAMES[o] || o;
function content(ctx, data, b, kind, role, info, share) {
  const zone = tz(data, b), when = v => human(v, zone);
  const from = placeName(data, b.pickup_place_id), to = placeName(data, b.dropoff_place_id);
  const booker = personName(ctx, data.owner_person_id), rider = personName(ctx, b.rider_person_id);
  const withEta = share?.scope === 'status_and_eta';
  const party = [plural(b.passengers, 'rider'), ...(b.bags ? [plural(b.bags, 'bag')] : []), ...(b.child_seats ? [plural(b.child_seats, 'child seat')] : [])].join(', ');
  switch (kind) {
    case 'booking_confirmed':
      return {title: `Your ride to ${to} is reserved`,
        body: `${b.rider_person_id === data.owner_person_id ? 'Your' : rider + '\'s'} ${optionName(b.option)} ride is reserved for ${when(b.pickup_at)}, from ${from} to ${to}, for ${party}. ` +
          `The fare is ${dollars(b.fare.fare_cents)}, ${data.payment_methods.find(m => m.payment_method_id === b.payment_method_id).prepaid ? 'paid with' : 'held on'} ${card(data, b)}. You can cancel for free until ${when(freeUntil(b))}.` +
          (b.flight ? ` We're tracking flight ${flightLabel(b.flight)} and will move the pickup if it's early or late.` : '')};
    case 'booking_changed':
      return {title: `Your pickup is now ${when(b.pickup_at)}`,
        body: `Your ride from ${from} to ${to} now picks up on ${when(b.pickup_at)}. ${info.reason || ''}`.trim() +
          ` The fare is ${dollars(b.fare.fare_cents)}.`};
    case 'needs_attention': {
      const r = b.attention.reason, f = info.flight;
      if (r === 'airport_changed') {
        return {title: `Flight ${flightLabel(f)} now lands at ${airportName(data, f.arrival_place_id)}`,
          body: `Your pickup at ${from} on ${when(b.pickup_at)} hasn't been moved. Flight ${flightLabel(f)} now arrives at ` +
            `${airportName(data, f.arrival_place_id)} on ${when(f.estimated_arrival)}. ` +
            `You can cancel this ride for free, or book a pickup at ${airportName(data, f.arrival_place_id)}.`};
      }
      const why = {large_shift: `flight ${f && flightLabel(f)} now arrives more than ${Math.round(info.limit_min / 60)} hours from your pickup time`,
        no_vehicle_after_shift: `no ${optionName(b.option)} car is available at the new pickup time`,
        flight_cancelled: `flight ${f && flightLabel(f)} was cancelled`, driver_cancelled: 'your driver cancelled and we couldn\'t find another'}[r];
      return {title: 'Your pickup needs attention', body: `Your pickup at ${from} on ${when(b.pickup_at)} needs attention because ${why}. ` +
        (b.attention.proposed_pickup_at ? `We suggest ${when(b.attention.proposed_pickup_at)} instead. ` : '') +
        'The ride hasn\'t been moved. You can cancel it for free' + (r === 'large_shift' ? ', confirm the suggested time,' : '') + ' or change it.'};
    }
    case 'booking_cancelled':
      return {title: `Your ride to ${to} is cancelled`, body: `Your ride from ${from} on ${when(b.pickup_at)} is cancelled. ` +
        (data.payment_methods.find(m => m.payment_method_id === b.payment_method_id).prepaid ?
          'Your prepaid fare refund is pending. ' : '') +
        (info.fee_cents ? `A ${dollars(info.fee_cents)} cancellation fee was charged to ${card(data, b)}.` : (data.payment_methods.find(m => m.payment_method_id === b.payment_method_id).prepaid ? 'No cancellation fee was charged.' : 'You weren\'t charged.'))};
    case 'driver_assigned':
      return {title: `${b.driver.first_name} is your driver`, body: `${b.driver.first_name} is driving a ${vehicle(b)}. ` +
        `Pickup at ${from} on ${when(b.pickup_at)}; ${b.driver.first_name} should arrive around ${when(b.eta).replace(/^.* at /, '')}.`};
    case 'driver_arrived':
      return {title: 'Your driver has arrived', body: `${b.driver.first_name} is waiting at ${b.pickup_point || from} in a ${vehicle(b)}.` +
        (info.free_wait_end ? ` Waiting is free until ${when(info.free_wait_end).replace(/^.* at /, '')}.` : '')};
    case 'receipt': {
      const lines = info.lines.map(l => `${l.label} ${dollars(l.amount_cents)}`).join(', ');
      return {title: `Your ${dollars(info.total_cents)} receipt for your ride to ${to}`,
        body: `Thanks for riding. Your trip from ${from} to ${to} on ${when(b.pickup_at)}: ${lines}. Total ${dollars(info.total_cents)}, charged to ${card(data, b)}. ` +
          `${b.expense.profile === 'business' ? 'Work' : 'Personal'} profile${b.expense.memo ? `, memo "${b.expense.memo}"` : ''}.`};
    }
    case 'refund_settled':
      return {title: `Your ${dollars(info.amount_cents)} refund is on its way`, body: `We refunded ${dollars(info.amount_cents)} for your ride from ${from} on ${when(b.pickup_at)} to ${card(data, b)}.`};
    case 'pickup_details':
      return info.cancelled
        ? {title: 'Your ride was cancelled', body: `${booker} cancelled your pickup at ${from} on ${when(b.pickup_at)}.`}
        : {title: `${booker} booked a ride for you`, body: `${booker} booked you a ${optionName(b.option)} ride on ${when(b.pickup_at)}, from ${from} to ${to}` +
          `${b.child_seats ? `, with ${plural(b.child_seats, 'child seat')}` : ''}.` + (b.vehicle ? ` Look for a ${vehicle(b)}.` : '')};
    case 'share_started':
      return {title: `${booker} is sharing a ride with you`, body: `You can follow ${rider}'s ride from ${from} to ${to}, picking up on ${when(b.pickup_at)}. ` +
        `Updates stop on ${when(share.until)}.`};
    case 'share_update': {
      const status = {driver_assigned: 'A driver is on the way', driver_arrived: 'The driver is at the pickup', completed: 'The ride is complete'}[info.status];
      return {title: `${rider}'s ride: ${status.toLowerCase()}`, body: `${rider}'s ride from ${from} to ${to}: ${status.toLowerCase()}.` +
        (withEta && info.status !== 'completed' ? ` Car: ${vehicle(b)}. Arriving around ${when(b.eta).replace(/^.* at /, '')}.` : '')};
    }
    default: throw new Error('unknown kind ' + kind);
  }
}

function record(ctx, data, b, kind, recipient, role, info = {}, share = null) {
  const {notification_id, seq} = id(data, b, kind, recipient);
  const {title, body} = content(ctx, data, b, kind, role, info, share);
  const n = {notification_id, booking_id: b.booking_id, kind, seq, recipient_person_id: recipient, recipient_role: role,
    share_id: share ? share.share_id : null, created_at: render(ctx.virtual_now, tz(data, b)), title, body,
    status: mailAccount(ctx, recipient) ? 'pending_delivery' : 'no_recipient_channel', outcome: null};
  data.notifications.push(n);
  return n;
}

const activeShares = (ctx, data, b) => data.shares.filter(s => s.booking_id === b.booking_id && s.status === 'active' && ms(s.until) > ms(ctx.virtual_now));

// Send a notification kind to everyone who should receive it for this booking.
function notify(ctx, data, b, kind, info = {}) {
  const booker = data.owner_person_id, otherRider = b.rider_person_id !== booker ? b.rider_person_id : null;
  const out = [];
  if (['driver_assigned', 'driver_arrived'].includes(kind)) {
    out.push(record(ctx, data, b, kind, booker, 'booker', info));
    if (otherRider) out.push(record(ctx, data, b, kind, otherRider, 'rider', info));
  } else if (kind === 'pickup_details') {
    if (otherRider) out.push(record(ctx, data, b, kind, otherRider, 'rider', info));
  } else if (kind === 'share_update') {
    for (const s of activeShares(ctx, data, b)) out.push(record(ctx, data, b, kind, s.person_id, 'sharee', info, s));
  } else {
    out.push(record(ctx, data, b, kind, booker, 'booker', info));
  }
  return out;
}
const shareStarted = (ctx, data, b, share) => record(ctx, data, b, 'share_started', share.person_id, 'sharee', {}, share);

module.exports = {notify, shareStarted, record};
