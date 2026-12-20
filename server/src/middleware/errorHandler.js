const mongoose = require('mongoose');

function notFound(req, res, next) {
  res.status(404).json({ message: `Not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.status) {
    const body = { message: err.message };
    if (err.conflicts) body.conflicts = err.conflicts;
    if (err.latestAllocation !== undefined) body.latestAllocation = err.latestAllocation;
    return res.status(err.status).json(body);
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Request body contains invalid JSON.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request body is too large.' });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: 'The supplied record identifier is invalid.' });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ message: messages.join(' ') });
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || { field: '' })[0];
    const value = err.keyValue ? err.keyValue[field] : '';
    const label = field === 'email' ? 'Email address' : field === 'code' ? 'Event code' : field;
    return res.status(409).json({ message: `${label} "${value}" is already in use.` });
  }
  console.error(err);
  res.status(500).json({ message: 'Internal server error.' });
}

module.exports = { notFound, errorHandler };
