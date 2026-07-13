/**
 * ESM/CJS interop shim for the UnoCSS PostCSS plugin.
 *
 * Next.js only accepts PostCSS plugins referenced by *string* name and loads
 * them with `require()`. `@unocss/postcss` is ESM-first, so `require()` yields
 * a `{ default: factory }` module namespace, which PostCSS rejects with
 * "[object Module] is not a PostCSS plugin". Unwrapping `.default` here lets
 * the plugin be named as a string from postcss.config.mjs.
 */
module.exports = require("@unocss/postcss").default;
