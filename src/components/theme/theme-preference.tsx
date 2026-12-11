"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "./theme-provider";

const options: { value: ThemePreference; label: string; description: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", description: "Use the light appearance.", Icon: Sun },
  { value: "dark", label: "Dark", description: "Use the dark appearance.", Icon: Moon },
  { value: "system", label: "System", description: "Match your device setting.", Icon: Monitor },
];

export function ThemePreferenceControl() {
  const { theme, setTheme } = useTheme();

  return (
    <section aria-labelledby="appearance-heading" className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 sm:p-5">
      <div className="mb-4">
        <h2 id="appearance-heading" className="text-base font-bold text-neutral-900 dark:text-neutral-100">Appearance</h2>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Choose how EventSocial looks on this device.</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label="Color theme">
        {options.map(({ value, label, description, Icon }) => {
          const selected = theme === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              aria-pressed={selected}
              className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition sm:items-start sm:p-3.5 ${selected
                ? "border-violet-600 bg-violet-50 ring-1 ring-violet-600 dark:border-violet-500 dark:bg-violet-500/10 dark:ring-violet-500"
                : "border-neutral-200 bg-white hover:border-violet-300 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-950 dark:hover:border-violet-500 dark:hover:bg-neutral-900"}`}
            >
              <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${selected ? "bg-violet-600 text-white" : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"}`}>
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-neutral-900 dark:text-neutral-100">{label}</span>
                <span className="mt-1 block text-xs leading-5 text-neutral-500 dark:text-neutral-400">{description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
