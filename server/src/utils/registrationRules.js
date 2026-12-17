const { eventState } = require('./states');

function registrationError(event, clock, registrationCount) {
  const state = eventState(event, clock);
  if (state !== 'Open') {
    return `Registration is only available while an event is open. This event is ${state}.`;
  }
  if (registrationCount >= event.capacity) {
    return 'This event is full.';
  }
  return null;
}

module.exports = { registrationError };
