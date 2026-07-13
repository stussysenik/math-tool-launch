export default {
  plugins: {
    // Relative path, not "@unocss/postcss" — see unocss.postcss.cjs for why.
    // The non-empty options object makes Next call the factory instead of
    // passing the module through to PostCSS uninvoked.
    "./unocss.postcss.cjs": { configOrPath: "./uno.config.ts" },
  },
};
