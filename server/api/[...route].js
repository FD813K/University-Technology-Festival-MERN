const { connectMongo } = require('../src/config/mongoConnection');
const app = require('../src/app');

module.exports = async function handler(req, res) {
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
