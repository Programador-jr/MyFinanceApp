function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toCents(value) {
  const n = toNumber(value, 0);
  return Math.round((n + Number.EPSILON) * 100);
}

function fromCents(cents) {
  const c = Math.round(toNumber(cents, 0));
  return c / 100;
}

function round2(value) {
  return fromCents(toCents(value));
}

module.exports = {
  toNumber,
  toCents,
  fromCents,
  round2,
};
