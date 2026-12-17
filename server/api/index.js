const { connectMongo } = require('../src/config/mongoConnection');
const app = require('../src/app');

function restoreApiPath(req) {
  const url = new URL(req.url || '/', 'https://vercel.invalid');
  const apiPath = url.searchParams.get('__apiPath');
  if (apiPath === null) return false;

  url.searchParams.delete('__apiPath');
  url.searchParams.delete('apiPath');
  const segments = apiPath.split('/').filter(Boolean);
  if (segments.length === 0) return false;

  const path = `/api/${segments.map(encodeURIComponent).join('/')}`;
  const query = url.searchParams.toString();
  req.url = query ? `${path}?${query}` : path;
  return true;
}

module.exports = async function handler(req, res) {
  if (!restoreApiPath(req)) {
    return res.status(404).json({ message: 'API route not found.' });
  }

  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI is required in production.');
    }
    await connectMongo(process.env.MONGO_URI);
  } catch (error) {
    console.error('Unable to connect to MongoDB for this API request.', {
      name: error.name,
      code: error.code,
    });
    return res.status(503).json({ message: 'Database connection is unavailable.' });
  }

  return app(req, res);
};
