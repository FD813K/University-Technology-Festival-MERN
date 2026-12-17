const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
if (!process.env.NODE_ENV && process.env.npm_lifecycle_event === 'dev') {
  process.env.NODE_ENV = 'development';
}
const app = require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 5000;

async function main() {
  await connectDB();
  if (process.env.AUTO_SEED === '1') {
    const User = require('./models/User');
    if ((await User.countDocuments()) === 0) {
      console.log('AUTO_SEED: database empty — running seed script…');
      await require('./seed/seed')();
    }
  }
  app.listen(PORT, () => {
    console.log(`TechFest API listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
