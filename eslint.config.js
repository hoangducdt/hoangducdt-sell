const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
    { ignores: ["temp/**", ".superpowers/**", "node_modules/**"] },
    js.configs.recommended,
    {
        files: ["**/*.js"],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "commonjs",
            globals: { ...globals.node },
        },
        rules: {
            "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
            "no-control-regex": "off",
            "no-empty": ["error", { allowEmptyCatch: true }],
        },
    },
    {
        files: ["lib/**/*.js", "sddm/**/*.js", "scripts/settingsindex.tail.js"],
        languageOptions: { sourceType: "script", globals: { Qt: "readonly", console: "readonly", module: "writable" } },
        rules: { "no-unused-vars": ["error", { vars: "local", args: "none", caughtErrors: "none" }] },
    },
    { files: ["browser/**/*.js"], languageOptions: { sourceType: "script", globals: { ...globals.browser, ...globals.webextensions, importScripts: "readonly", SellRules: "readonly", api: "readonly", module: "writable" } }, rules: { "no-unused-vars": ["error", { vars: "local", args: "none", caughtErrors: "none" }], "no-redeclare": ["error", { builtinGlobals: false }] } },
    { files: ["dev/browser-extension-*.js"], languageOptions: { globals: { ...globals.browser, chrome: "readonly" } } },
    { files: ["packages/firefox/*.js"], languageOptions: { sourceType: "script", globals: { pref: "readonly" } } },
    { files: ["site/app.js"], languageOptions: { sourceType: "script", globals: { ...globals.browser } } },
    { files: ["scripts/settingsindex.tail.js"], languageOptions: { globals: { ENTRIES: "readonly" } } },
];
