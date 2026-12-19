const fs = require('fs');
const path = require('path');
const connectDB = require('../config/db');
const { disconnectDB } = require('../config/db');
const {
  getLegacyRegistrationMigrationReport,
  applyLegacyRegistrationMigration,
} = require('../services/legacyRegistrationMigrationService');

function argumentValue(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? null : process.argv[index + 1] || null;
}

async function main() {
  const manifestPath = argumentValue('--approved-manifest');
  if (process.argv.includes('--apply') && !manifestPath) {
    throw new Error('No migration was run. --apply requires --approved-manifest <path> with explicit approval for every unresolved record.');
  }

  await connectDB();
  try {
    const report = await getLegacyRegistrationMigrationReport();
    console.log(JSON.stringify({ records: report }, null, 2));
    if (!process.argv.includes('--apply')) {
      console.log('Report only. No legacy records were modified.');
      return;
    }

    const absoluteManifestPath = path.resolve(manifestPath);
    const manifest = JSON.parse(fs.readFileSync(absoluteManifestPath, 'utf8'));
    const result = await applyLegacyRegistrationMigration(manifest);
    console.log(JSON.stringify({ result }, null, 2));
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
