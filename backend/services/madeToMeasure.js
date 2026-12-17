/**
 * Which pieces can be cut to a customer's measurements, and the measurements an order carries.
 * A shop piece is offered when it is marked `customizable`; the studio's plain garments always are.
 */
const BLANKS = ['tee', 'hoodie', 'jacket', 'jogger']; // the studio's cap has nothing to measure

const tailorable = product => !!product.customizable || BLANKS.includes(product.studioType);

/** The same rule as a database filter. */
const TAILORABLE = { $or: [{ customizable: true }, { studioType: { $in: BLANKS } }] };

const BODY = ['heightCm', 'weightKg', 'chestIn', 'waistIn', 'hipIn', 'shoulderIn', 'sleeveIn', 'inseamIn', 'neckIn'];
const SHIRT = ['chestIn', 'waistIn', 'shoulderIn', 'sleeveIn', 'lengthIn', 'collarIn'];

/** A copy of the saved fit for one order: the body, and the customer's best shirt as `shirt…`. */
function measuresOf(profile) {
  if (!profile) return null;
  const out = {};
  for (const k of BODY) if (Number.isFinite(profile[k])) out[k] = profile[k];
  const shirt = profile.referenceGarment || {};
  for (const k of SHIRT) if (Number.isFinite(shirt[k])) out[`shirt${k[0].toUpperCase()}${k.slice(1)}`] = shirt[k];
  return out;
}

module.exports = { tailorable, TAILORABLE, measuresOf };
