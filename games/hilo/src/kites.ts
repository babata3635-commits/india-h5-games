/** 风筝外观：按数字分配配色（低数绿色系 → 高数玫红），中间圆盘上画数字。 */
export const SCHEMES = ['kite_leaf', 'kite_teal', 'kite_saffron', 'kite_rose'] as const;

export function schemeOf(n: number) {
  if (n <= 3) return SCHEMES[0];
  if (n <= 6) return SCHEMES[1];
  if (n <= 9) return SCHEMES[2];
  return SCHEMES[3];
}

/** ×1.45 这样的倍数文字 */
export function multText(x100: number) {
  const v = x100 / 100;
  return `×${v >= 10 ? v.toFixed(1) : v.toFixed(2)}`;
}

export function pctText(chance: number) {
  return String(Math.round(chance * 100));
}
