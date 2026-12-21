#!/usr/bin/env node
"use strict";
const crypto = require("node:crypto");
const SALT = "hoangducdt-c6-v2";
const COST = { N: 64, r: 8, p: 1 };
const hash = t => crypto.scryptSync(String(t).toLowerCase(), SALT, 32, COST).toString("hex");
const words = text => String(text).split(/[^\p{L}\p{N}._@-]+/u).map(w => w.replace(/^[._@-]+|[._@-]+$/g, "")).filter(w => w.length >= 3);
if (require.main === module) for (const t of process.argv.slice(2)) console.log(hash(t));
module.exports = { hash, words, SALT, COST };
