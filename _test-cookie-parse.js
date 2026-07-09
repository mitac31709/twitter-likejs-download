'use strict';
const { Cookie } = require('tough-cookie');

const sample =
  'auth_token=abc123; ct0=def456; g_state={"i_l":0}; auth_multi="foo;bar=baz"';

const parts = sample.split(';').map((c) => c.trim()).filter(Boolean);
for (const part of parts) {
  const parsed = Cookie.parse(part);
  console.log(JSON.stringify(part), parsed?.constructor?.name, parsed instanceof Cookie);
}
