"use client";

import { Languages } from "lucide-react";
import { locales, localeMeta, type Locale } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";

/**
 * Icon-sized language control: the native select still owns the list (and its
 * keyboard behaviour), but the closed state is just the globe, so the top bar
 * does not carry a language name it rarely needs to show.
 */
export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();

  return (
    <label
      className="relative flex h-7 w-7 items-center justify-center rounded-md text-white/60 transition-colors hover:bg-white/10 hover:text-white"
      title={`${t("Switch language")} - ${localeMeta[locale].nativeName}`}
    >
      <Languages className="h-4 w-4" />
      <span className="sr-only">{t("Language")}</span>
      <select
        aria-label={t("Switch language")}
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
        className="absolute inset-0 cursor-pointer opacity-0 [color-scheme:dark]"
      >
        {locales.map((item) => (
          <option key={item} value={item} className="bg-[var(--nav)] text-white">
            {localeMeta[item].nativeName}
          </option>
        ))}
      </select>
    </label>
  );
}
