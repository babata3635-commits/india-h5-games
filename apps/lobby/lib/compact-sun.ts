// 顶栏数字缩写：按印度习惯 K（千）、L（Lakh，10 万）、Cr（Crore，1000 万）。点开的详情仍写完整数字。
// 例：950 → 950，24,300 → 24.3K，1,50,000 → 1.5L，2,30,00,000 → 2.3Cr。小数向下取，不会显示得比实际多。
export function compactSun(n: number): string {
  const v = Math.max(0, Math.floor(n));
  const cut = (x: number) => String(Math.floor(x * 10) / 10);
  if (v < 1000) return String(v);
  if (v < 100_000) return `${cut(v / 1000)}K`;
  if (v < 10_000_000) return `${cut(v / 100_000)}L`;
  return `${cut(v / 10_000_000)}Cr`;
}

/** 钱包余额：少于 10 L（10,00,000）写完整数字（印度分组），到 10 L 以上才缩写（用户 12-22：数字太短显得空）。fullBelow 给位置更紧的地方用 */
export function walletSun(n: number, fullBelow = 1_000_000): string {
  return n < fullBelow ? Math.max(0, Math.floor(n)).toLocaleString("en-IN") : compactSun(n);
}
