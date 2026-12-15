#!/usr/bin/env node
// C.6 without the private file: the private tokens (monitor serial, hostname, login, drive label…) are
// kept in tests/c6-hashes.txt only as a salted scrypt of the lowercased token, so the identity scan runs
// everywhere — CI and cloud sessions too, where the private pattern file never is (audit 7 R2#M4).
// scrypt, not sha256 (4.35.1): a plain sha256 of a short host / login name falls to a dictionary at once,
// and the same in every repo. The cost is what the scan can pay for each of ~100k words (~0.1 ms a word,
// the whole repo in ~10 s); a guess costs the same, and the salt rules out tables made in advance.
//   node scripts/c6-hash.js <token>…   prints the lines to append to tests/c6-hashes.txt
// A token is one word as tests/repo-identity.test.js splits text: letters, digits, . _ - @
// The same file lives in hoangducdt-sell and hoangducdt-dot.
"use strict";
const crypto = require("node:crypto");
const SALT = "hoangducdt-c6-v2";
const COST = { N: 64, r: 8, p: 1 };
const hash = t => crypto.scryptSync(String(t).toLowerCase(), SALT, 32, COST).toString("hex");
const words = text => String(text).split(/[^\p{L}\p{N}._@-]+/u).map(w => w.replace(/^[._@-]+|[._@-]+$/g, "")).filter(w => w.length >= 3);
if (require.main === module) for (const t of process.argv.slice(2)) console.log(hash(t));
module.exports = { hash, words, SALT, COST };
