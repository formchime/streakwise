const fs = require("fs");
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const m = read("manifest.json");
const p = read("package.json");
const l = read("package-lock.json");
const v = read("versions.json");
const tag = m.version;
const errs = [];
if (p.version !== tag) errs.push("package.json version " + p.version + " != manifest " + tag);
if (l.version !== tag || (l.packages && l.packages[""] && l.packages[""].version !== tag)) errs.push("package-lock.json version does not match manifest " + tag + ". Update both root version fields in package-lock.json.");
if (v[tag] !== m.minAppVersion) errs.push("versions.json[" + tag + "] does not match manifest minAppVersion " + m.minAppVersion);
if (errs.length) { for (const e of errs) console.log("::error::" + e); process.exit(1); }
console.log("Versions consistent: " + tag);
