'use strict';

const { createAppContext } = require('../lib/app-context');
const { migrateFromJson } = require('../lib/migrate-from-json');

async function main() {
  const ctx = createAppContext();
  try {
    await migrateFromJson();
  } finally {
    ctx.close();
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
