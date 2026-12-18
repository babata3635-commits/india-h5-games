import type { Lang } from "@/lib/i18n";
import type { RedeemResult } from "@/lib/store";

type Code = NonNullable<RedeemResult["code"]>;
const TEXT: Record<Lang, Record<Code, string>> = {
  en: {
    KEY_INVALID: "This Key is not valid. Check it and try again.",
    KEY_USED: "This Key has already been used.",
    RATE_LIMITED: "Too many attempts. Please wait a few minutes.",
    NETWORK: "Network problem. Please try again.",
    UNKNOWN: "Something went wrong. Please try again.",
  },
  hi: {
    KEY_INVALID: "यह Key सही नहीं है। जाँचकर फिर कोशिश करें।",
    KEY_USED: "यह Key पहले ही इस्तेमाल हो चुकी है।",
    RATE_LIMITED: "बहुत ज़्यादा कोशिशें। कृपया कुछ मिनट रुकें।",
    NETWORK: "नेटवर्क की समस्या। फिर कोशिश करें।",
    UNKNOWN: "कुछ गड़बड़ हुई। फिर कोशिश करें।",
  },
  zh: {
    KEY_INVALID: "Key 无效，请检查后重试。",
    KEY_USED: "这个 Key 已经被兑换过了。",
    RATE_LIMITED: "尝试次数太多，请过几分钟再试。",
    NETWORK: "网络异常，请重试。",
    UNKNOWN: "出了点问题，请重试。",
  },
};

/** Key 兑换失败时给玩家看的话。 */
export function redeemErrorText(lang: Lang, code: RedeemResult["code"]): string {
  return (TEXT[lang] ?? TEXT.en)[code ?? "KEY_INVALID"];
}

/** 新 Key 形如 7K2M-9QXD-4T0H；没接服务端时（本地开发）还是旧的 KH100-XXXX。 */
export const KEY_PLACEHOLDER = { server: "XXXX-XXXX-XXXX", local: "KH100-XXXX" } as const;
