const { formatKarachiDate } = require('./time');

function roundHalfUp(value) {
  return Math.floor(Number(value) + 0.5);
}

function chargeForFee(fee, confirmationAt, opening, closing) {
  const midpoint = opening.getTime() + (closing.getTime() - opening.getTime()) / 2;
  const discount = confirmationAt.getTime() < midpoint ? 10 : 0;
  return {
    discountPercent: discount,
    charge: roundHalfUp(fee * (discount ? 0.9 : 1)),
  };
}

function validSessionTime(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return false;
  const shifted = new Date(value.getTime() + 5 * 60 * 60 * 1000);
  const minutes = shifted.getUTCMinutes();
  const hours = shifted.getUTCHours();
  return shifted.getUTCSeconds() === 0 && shifted.getUTCMilliseconds() === 0 &&
    (minutes === 0 || minutes === 30) &&
    hours >= 9 && hours <= 18 &&
    (hours < 18 || minutes === 0);
}

function sessionOnFestivalDay(start, end, day) {
  if (!(start instanceof Date) || !(end instanceof Date) ||
    Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return false;
  }
  return formatKarachiDate(start) === day && formatKarachiDate(end) === day;
}

function rangesOverlap(startA, endA, startB, endB) {
  return startA.getTime() < endB.getTime() && startB.getTime() < endA.getTime();
}

function qualifyHeadcount(rosterSize) {
  return Math.ceil(rosterSize * 0.75);
}

function displayScore(value) {
  return (Math.floor(value * 100 + 0.5) / 100).toFixed(2);
}

module.exports = {
  roundHalfUp,
  chargeForFee,
  validSessionTime,
  sessionOnFestivalDay,
  rangesOverlap,
  qualifyHeadcount,
  displayScore,
};
