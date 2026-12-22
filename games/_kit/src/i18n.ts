/**
 * 多语言：读 content/i18n/<lang>.json（内容组维护）。
 * 文件里既有嵌套对象（`runner.tut.jump`）也有扁平键（`common.game_over`），统一拍平成点号路径。
 */
type Tree = { [k: string]: string | Tree };

const files = import.meta.glob<Tree>('../../../content/i18n/*.json', {
  eager: true,
  import: 'default',
});

export function flatten(tree: Tree, prefix = '', out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else flatten(v, key, out);
  }
  return out;
}

const tables: Record<string, Record<string, string>> = {};
for (const [path, tree] of Object.entries(files)) {
  const lang = path.split('/').pop()!.replace('.json', '');
  tables[lang] = flatten(tree);
}

/**
 * 游戏自带的大段文案（剧情对白等）：放在 games/<slug>/i18n/<lang>.json，由游戏在启动前登记。
 * 不放进 content/i18n，免得每款游戏的包都带上别的游戏的文案。
 */
export function addStrings(files: Record<string, Tree>) {
  for (const [path, tree] of Object.entries(files)) {
    const l = path.split('/').pop()!.replace('.json', '');
    tables[l] = { ...tables[l], ...flatten(tree) };
  }
}

export const FALLBACK_LANG = 'en';

export function pickLang(candidates: readonly string[], available: readonly string[]): string {
  for (const c of candidates) {
    const base = c.toLowerCase().split('-')[0]!;
    if (available.includes(base)) return base;
  }
  return FALLBACK_LANG;
}

function detect(): string {
  if (typeof window === 'undefined') return FALLBACK_LANG;
  const q = new URLSearchParams(window.location.search).get('lang');
  // 只有 URL 或大厅明确指定时才切语言；默认英文（印度用户界面语言习惯以英文为主）
  return pickLang(q ? [q] : [], Object.keys(tables));
}

let lang = detect();

export function setLang(l: string) {
  lang = pickLang([l], Object.keys(tables));
}
export function getLang() {
  return lang;
}

export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** 取文案：当前语言 → 英文 → key 本身。 */
export function t(key: string, vars?: Record<string, string | number>): string {
  const s = tables[lang]?.[key] ?? tables[FALLBACK_LANG]?.[key] ?? key;
  return format(s, vars);
}

const nf = new Intl.NumberFormat('en-IN');
/** 印度分组的数字：1,00,000 */
export function num(n: number) {
  return nf.format(Math.round(n));
}
