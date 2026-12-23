import { useEffect, useState } from 'react';
import { api } from '../api';
import type { PageProps } from './common';

// 首页通知条（系统通知和人气通知共用一排，各有开关）和全站通知（所有页面、游戏里顶部移动过去），编辑方式一样。
// 存在 app_settings 的 notice / siteNotice（大厅读 GET /v1/notice，docs/contracts/notice.md）；人气通知的开关是 hype.ticker。

interface Item {
  id: string;
  enabled: boolean;
  cutIn: boolean;
  textEn: string;
  textHi: string;
  holdSec: number;
  popup: boolean;
  titleEn: string;
  titleHi: string;
  bodyEn: string;
  bodyHi: string;
  imageEn: string;
  imageHi: string;
  link: string;
}
export interface Notice {
  enabled: boolean;
  intervalSec: number;
  items: Item[];
}

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;
/** 全站通知移动一次建议用多少秒：字越多越久，约每秒 60 像素，看得清 */
export const suggestSec = (x: Pick<Item, 'textEn' | 'textHi'>) =>
  Math.round(8 + Math.max(x.textEn.length, x.textHi.length) * 0.12);

const blank = (site: boolean): Item => ({
  id: `n${Date.now().toString(36)}`,
  enabled: true,
  cutIn: false,
  textEn: '',
  textHi: '',
  holdSec: site ? 15 : 10,
  popup: false,
  titleEn: '',
  titleHi: '',
  bodyEn: '',
  bodyHi: '',
  imageEn: '',
  imageHi: '',
  link: '',
});

/** 保存前先查一遍，用中文说清楚哪条缺什么（服务端也会查）。 */
export function noticeProblem(n: Notice): string {
  if (n.intervalSec < 0 || n.intervalSec > 86_400) return '间隔要在 0 到 86400 秒之间';
  for (const [i, x] of n.items.entries()) {
    const at = `第 ${i + 1} 条：`;
    if (x.holdSec < 3 || x.holdSec > 600) return `${at}秒数要在 3 到 600 秒之间`;
    for (const url of [x.imageEn, x.imageHi, x.link])
      if (url && !/^https:\/\/[^/\s]+/.test(url)) return `${at}图片和跳转地址都要以 https:// 开头`;
    if (!x.enabled) continue;
    if (!x.textEn.trim() && !x.textHi.trim()) return `${at}英文或印地语内容至少填一种`;
    if (x.popup && ![x.bodyEn, x.bodyHi, x.imageEn, x.imageHi].some((v) => v.trim()))
      return `${at}开了弹窗，要填弹窗文字或图片`;
  }
  return '';
}

export function NoticeSettings({
  conn,
  initial,
  hype,
}: PageProps & {
  initial: Notice;
  /** 有 = 首页通知条，带人气通知开关；没有 = 全站通知 */
  hype?: {
    /** 「开启首页人气」总开关（已保存的值） */
    on: boolean;
    /** 人气通知开关（已保存的值） */
    ticker: boolean;
    saveTicker: (on: boolean) => Promise<void>;
  };
}) {
  const site = !hype;
  const ticker = hype?.ticker ?? false;
  const [n, setN] = useState(initial);
  const [tick, setTick] = useState(ticker);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setTick(ticker), [ticker]);

  const set = (i: number, patch: Partial<Item>) =>
    setN({ ...n, items: n.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const move = (i: number, d: -1 | 1) => {
    const items = [...n.items];
    [items[i], items[i + d]] = [items[i + d]!, items[i]!];
    setN({ ...n, items });
  };

  const save = async () => {
    const problem = noticeProblem(n);
    if (problem) return setMsg({ ok: false, text: problem });
    setBusy(true);
    setMsg(null);
    try {
      setN(await api<Notice>(conn, 'PUT', `/admin/settings/${site ? 'siteNotice' : 'notice'}`, n));
      if (hype && tick !== ticker) await hype.saveTicker(tick);
      setMsg({ ok: true, text: '已保存。新打开的页面约 1 分钟内生效，已经开着的约 4 分钟内生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const field = (i: number, key: keyof Item, label: string, max: number, area = false) => {
    const value = n.items[i]![key] as string;
    const onChange = (e: { target: { value: string } }) => set(i, { [key]: e.target.value });
    return (
      <label className="grow">
        {label}
        {area ? (
          <textarea
            rows={4}
            maxLength={max}
            value={value}
            onChange={onChange}
            style={{ marginTop: 0, fontFamily: 'inherit' }}
          />
        ) : (
          <input maxLength={max} value={value} onChange={onChange} />
        )}
      </label>
    );
  };
  const url = (i: number, key: 'imageEn' | 'imageHi' | 'link', label: string) => (
    <label className="grow">
      {label}
      <input
        value={n.items[i]![key]}
        placeholder="https://"
        onChange={(e) => set(i, { [key]: e.target.value.trim() })}
      />
    </label>
  );

  return (
    <section className="card">
      <h2>{site ? '全站通知' : '首页通知条'}</h2>
      <p className="muted small">
        {site
          ? '所有页面和游戏里都能看到：文字从右往左慢慢移动过去，走完就消失，不占位置、不暂停游戏。只能看、不能点（免得玩的时候误按）。开关和首页通知条互不影响。'
          : '首页横幅下面的一整排。两个开关互不影响：都开时平时放人气通知、隔一段时间插播一条系统通知；只开系统通知时一条接一条轮着放；都关时这一排不出现。'}
        玩家看英文还是印地语跟他选的语言走，只填一种时两边都用那一种。
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={n.enabled}
              onChange={(e) => setN({ ...n, enabled: e.target.checked })}
            />{' '}
            {site ? '开启全站通知' : '系统通知'}
          </label>
          {hype && (
            <label className="check">
              <input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} />{' '}
              人气通知（某某开始玩、通过第几关）
            </label>
          )}
        </div>
        {hype && tick && !hype.on && (
          <p className="error small">下面的「开启首页人气（总开关）」没开，人气通知不会显示。</p>
        )}
        <div className="tiles">
          <label>
            {site
              ? '每隔多少秒出现一条（0 = 一条接一条不停）'
              : '每隔多少秒插播一条系统通知（0 = 一直显示系统通知）'}
            <input
              inputMode="numeric"
              value={n.intervalSec}
              onChange={(e) => setN({ ...n, intervalSec: num(e.target.value) })}
            />
          </label>
        </div>

        {n.items.map((x, i) => (
          <fieldset key={x.id} className="notice-item">
            <legend>第 {i + 1} 条</legend>
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={x.enabled}
                  onChange={(e) => set(i, { enabled: e.target.checked })}
                />{' '}
                启用
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={x.cutIn}
                  onChange={(e) => set(i, { cutIn: e.target.checked })}
                />{' '}
                立即插播（玩家{site ? '打开网站' : '打开首页'}马上先播一次，之后照常排队）
              </label>
              {!site && (
                <label>
                  玩家点这条通知
                  <select
                    value={x.popup ? 'popup' : 'none'}
                    onChange={(e) => set(i, { popup: e.target.value === 'popup' })}
                  >
                    <option value="none">只通知，不弹窗</option>
                    <option value="popup">打开弹窗（文字或图片）</option>
                  </select>
                </label>
              )}
              <span style={{ flex: 1 }} />
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)}>
                上移
              </button>
              <button type="button" disabled={i === n.items.length - 1} onClick={() => move(i, 1)}>
                下移
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => setN({ ...n, items: n.items.filter((_, j) => j !== i) })}
              >
                删除
              </button>
            </div>
            <div className="row">
              {field(i, 'textEn', '通知内容（英文）', 200)}
              {field(i, 'textHi', '通知内容（印地语）', 200)}
              <label>
                {site ? `移动一次（秒，建议 ${suggestSec(x)}）` : '每次停留（秒）'}
                <input
                  inputMode="numeric"
                  style={{ width: site ? 170 : 90 }}
                  value={x.holdSec}
                  onChange={(e) => set(i, { holdSec: num(e.target.value) })}
                />
              </label>
            </div>
            {!site && x.popup && (
              <>
                <div className="row">
                  {field(i, 'titleEn', '弹窗标题（英文，可空）', 100)}
                  {field(i, 'titleHi', '弹窗标题（印地语，可空）', 100)}
                </div>
                <div className="row">
                  {field(i, 'bodyEn', '弹窗文字（英文）', 2000, true)}
                  {field(i, 'bodyHi', '弹窗文字（印地语）', 2000, true)}
                </div>
                <div className="row">
                  {url(i, 'imageEn', '弹窗图片地址（英文版）')}
                  {url(i, 'imageHi', '弹窗图片地址（印地语版，空 = 用英文版）')}
                  {url(i, 'link', '按钮跳转地址（可空 = 没有按钮）')}
                </div>
                {[x.imageEn, x.imageHi]
                  .filter((u) => u.startsWith('https://'))
                  .map((u, j) => (
                    <img key={j} src={u} alt="" style={{ maxHeight: 120, marginRight: 8 }} />
                  ))}
                <p className="muted small">文字和图片填一样就行，两样都填时图在上、文字在下。</p>
              </>
            )}
          </fieldset>
        ))}

        <div className="row">
          <button
            type="button"
            disabled={n.items.length >= 20}
            onClick={() => setN({ ...n, items: [...n.items, blank(site)] })}
          >
            + 加一条{site ? '全站' : '系统'}通知
          </button>
          <button className="primary" disabled={busy}>
            {site ? '保存全站通知' : '保存通知条'}
          </button>
          {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
        </div>
      </form>
    </section>
  );
}
