import type { Status } from "@sazon/screening";
import type { Locale } from "@/i18n/config";
import { isLocale } from "@/i18n/config";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import {
  interpolatePrefill,
  type PrefillVars,
} from "@/lib/prefill-placeholders";
import type { Prefill } from "@/lib/prefills";
import { textsForStatus } from "@/lib/prefills";

export type ChatLocale = Locale;

const CATALOGS: Record<ChatLocale, Record<Status, string[]>> = {
  en: en.quickReplies as Record<Status, string[]>,
  es: es.quickReplies as Record<Status, string[]>,
};

const FALLBACK: string[] = CATALOGS.en.sourcing;

const CHAT_LOCALE_PREFIX = "hr-chat-locale:";

/** Built-in catalog fallback when Prefills store is empty / unavailable. */
export function catalogQuickReplies(status: Status, locale: ChatLocale = "es"): string[] {
  const list = CATALOGS[locale]?.[status];
  if (Array.isArray(list) && list.length > 0) return list;
  return FALLBACK;
}

/**
 * Quick replies for a pipeline status in a conversation language.
 * Prefer store-backed Prefills; fall back to message catalogs.
 */
export function quickRepliesFor(
  status: Status,
  locale: ChatLocale = "es",
  prefills?: Prefill[] | null,
): string[] {
  if (prefills && prefills.length > 0) {
    const fromStore = textsForStatus(prefills, status, locale);
    if (fromStore.length > 0) return fromStore;
  }
  return catalogQuickReplies(status, locale);
}

export function fillQuickReply(template: string, vars: PrefillVars): string {
  return interpolatePrefill(template, vars);
}

export function isChatLocale(value: string | null | undefined): value is ChatLocale {
  return isLocale(value);
}

export function readChatLocale(candidateId: string, fallback: ChatLocale = "es"): ChatLocale {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = sessionStorage.getItem(`${CHAT_LOCALE_PREFIX}${candidateId}`);
    return isChatLocale(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function writeChatLocale(candidateId: string, locale: ChatLocale) {
  try {
    sessionStorage.setItem(`${CHAT_LOCALE_PREFIX}${candidateId}`, locale);
  } catch {
    /* ignore */
  }
}
