'use strict';

const { migrateFromJson } = require('../lib/migrate-from-json');
const { warnIfLegacyConfig } = require('../lib/config');

async function main() {
  warnIfLegacyConfig();
  await migrateFromJson();
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
