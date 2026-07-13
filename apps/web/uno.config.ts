import { defineConfig, presetAttributify, presetWind } from "unocss";

export default defineConfig({
  presets: [presetWind(), presetAttributify()],
  // Tachyons-style atomic shortcuts — config-as-code, distillable to JSON.
  shortcuts: {
    "badge-cas":
      "inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800",
    "badge-lean":
      "inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800",
    "badge-pending":
      "inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-500",
  },
});
