// 服务条款 / 隐私政策里的公司信息。改动后把 UPDATED 改成当天日期。
// 文案里写成 {{COMPANY}} 这样的标记，渲染时替换成这里的值。

/** true 时页面顶部显示"草稿"提示。 */
export const LEGAL_DRAFT = false;

export const LEGAL_VALUES = {
  /** 运营主体的法定名称，例如 "XYZ Games Private Limited" */
  COMPANY: "Sunshine Robotics Technology LLC",
  /** 公司注册/总部地址（用户 12-22 给的 Organization Address） */
  ADDRESS: "3190 Bonita Road 156, Chula Vista, CA 91910, USA",
  /** 客服邮箱 */
  SUPPORT_EMAIL: "support@sunqq.app",
  /** 隐私 / 数据请求邮箱 */
  PRIVACY_EMAIL: "privacy@sunqq.app",
  /** 申诉官（Grievance Officer）姓名 */
  GRIEVANCE_NAME: "Mr. Bari",
  /** 申诉官邮箱（用已开通转发的客服邮箱） */
  GRIEVANCE_EMAIL: "support@sunqq.app",
  /** 生效日期 / 最后更新日期 */
  UPDATED: "26 December 2026",
  /** 发 Key 的短剧合作平台 */
  PARTNER: "Dramapx",
  /** 加密货币支付服务商 */
  CRYPTO_PROVIDER: "NOWPayments",
  /** 银行卡 / UPI 收单服务商（支付 PR #8：卡=Stripe，UPI=Razorpay） */
  CARD_PROVIDER: "Stripe, Razorpay",
  /** 邮件验证码服务商（sun-api 用 Resend；开通短信后要在隐私政策里加上短信服务商） */
  OTP_PROVIDER: "Resend",
} as const;

export type LegalKey = keyof typeof LEGAL_VALUES;

export function fillLegal(text: string): string {
  return text.replace(/\{\{([A-Z_]+)\}\}/g, (m, k: string) => (k in LEGAL_VALUES ? LEGAL_VALUES[k as LegalKey] : m));
}

/** 客服邮件链接（带默认主题），页脚、个人中心、页头菜单共用 */
export const SUPPORT_MAILTO = `mailto:${LEGAL_VALUES.SUPPORT_EMAIL}?subject=${encodeURIComponent("SunQQ feedback")}`;
