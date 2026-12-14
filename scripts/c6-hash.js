#!/usr/bin/env node
// C.6 without the private file: the private tokens (monitor serial, hostname, login, drive label…) are
// kept in tests/c6-hashes.txt only as sha256 of the lowercased token, so the identity scan runs
// everywhere — CI and cloud sessions too, where the private pattern file never is (audit 7 R2#M4).
//   node scripts/c6-hash.js <token>…   prints the lines to append to tests/c6-hashes.txt
// A token is one word as tests/repo-identity.test.js splits text: letters, digits, . _ - @
// The same file lives in hoangducdt-sell and hoangducdt-dot.
"use strict";
const crypto = require("node:crypto");
const hash = t => crypto.createHash("sha256").update(String(t).toLowerCase()).digest("hex");
const words = text => String(text).split(/[^\p{L}\p{N}._@-]+/u).map(w => w.replace(/^[._@-]+|[._@-]+$/g, "")).filter(w => w.length >= 3);
if (require.main === module) for (const t of process.argv.slice(2)) console.log(hash(t));
module.exports = { hash, words };
