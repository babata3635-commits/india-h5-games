import { useEffect, useState } from 'react';
import SignupBadge, {
  badgeSub,
  SIGNUP_BADGE_STYLES,
  type SignupBadgeStyle,
} from '../../../lobby/components/SignupBadge';
import { api, fmt } from '../api';
import { useLoad, type PageProps } from './common';
import { PixelFields, type PartnerPixel } from './PixelFields';

// 注册好礼按钮（运营设置页里的一块）：游客每过几关，结算面板「下一关」下方出现一个会动的注册按钮。
// 预览用的就是大厅那个组件，看到的和玩家看到的一样。

interface Badge {
  id?: string;
  enabled: boolean;
  every: number;
  look: SignupBadgeStyle | 'rotate';
  textHl: string;
  textEn: string;
  textHi: string;
  link: string;
  advertiser: string;
  showToRegistered: boolean;
  pixel?: PartnerPixel;
  subHl: string;
  subEn: string;
  subHi: string;
}

const LOOKS: Record<SignupBadgeStyle, string> = {
  gift: '红色礼盒',
  neon: '霓虹跑灯',
  ticket: '绿色礼券',
};
const BOX = { width: '100%', boxSizing: 'border-box' } as const;
const TEXTS = [
  ['textHl', 'Hinglish（默认语言）'],
  ['textEn', 'English'],
  ['textHi', 'हिन्दी'],
] as const;
const SUBS = [
  ['subHl', 'Hinglish'],
  ['subEn', 'English'],
  ['subHi', 'हिन्दी'],
] as const;

export function SignupBadgeSettings({ conn }: PageProps) {
  const load = useLoad<{ signupBadge?: Badge; bonus?: { register: number } }>(
    conn,
    '/admin/settings',
  );
  const [b, setB] = useState<Badge | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data?.signupBadge) setB(load.data.signupBadge);
  }, [load.data]);
  if (!b) return null;
  const gift = load.data?.bonus?.register ?? 0;

  const save = async () => {
    setMsg(null);
    try {
      setB(await api<Badge>(conn, 'PUT', '/admin/settings/signupBadge', b));
      setMsg({ ok: true, text: '已保存，大厅约 1 分钟内生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <section className="card">
      <h2>注册好礼按钮（过关面板）</h2>
      <p className="muted small">
        每过几关，结算面板「下一关」下方出现一次。没有关卡的游戏按玩完的局数算。
        跳转链接空着：只给没注册的玩家看，点了注册 SunQQ
        账号。填了链接：就是一条商家广告，按钮角上标
        Ad，点了在新窗口打开，展示和点击记进「商家广告」页。 开着而且没填链接时，过第 2
        关的整屏注册提示不弹，就算「自动弹窗」里开了也不弹。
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
              checked={b.enabled}
              onChange={(e) => setB({ ...b, enabled: e.target.checked })}
            />{' '}
            开启注册好礼按钮
          </label>
        </div>
        <div className="tiles">
          <label>
            每过几关出现一次
            <input
              inputMode="numeric"
              style={BOX}
              value={b.every}
              onChange={(e) =>
                setB({ ...b, every: Number(e.target.value.replace(/\D/g, '')) || 0 })
              }
            />
          </label>
          <label>
            样式
            <select
              value={b.look}
              onChange={(e) => setB({ ...b, look: e.target.value as Badge['look'] })}
            >
              {SIGNUP_BADGE_STYLES.map((s) => (
                <option key={s} value={s}>
                  {LOOKS[s]}
                </option>
              ))}
              <option value="rotate">三种轮流出现</option>
            </select>
          </label>
          <label style={{ gridColumn: '1 / -1' }}>
            跳转链接（https，空着 = 注册 SunQQ 账号）
            <input
              value={b.link}
              placeholder="https://"
              style={BOX}
              onChange={(e) => setB({ ...b, link: e.target.value.trim() })}
            />
          </label>
          {b.link && (
            <label>
              商家（报数用）
              <input
                value={b.advertiser}
                maxLength={40}
                placeholder="自家广告"
                style={BOX}
                onChange={(e) => setB({ ...b, advertiser: e.target.value })}
              />
            </label>
          )}
        </div>
        <div className="tiles" style={{ marginTop: 12 }}>
          {TEXTS.map(([k, name]) => (
            <label key={k}>
              第一行 · {name}
              <input
                value={b[k]}
                maxLength={32}
                style={BOX}
                onChange={(e) => setB({ ...b, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="tiles" style={{ marginTop: 12 }}>
          {SUBS.map(([k, name]) => (
            <label key={k}>
              第二行小字 · {name}
              <input
                value={b[k]}
                maxLength={32}
                style={BOX}
                onChange={(e) => setB({ ...b, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        {b.link && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={b.showToRegistered}
                onChange={(e) => setB({ ...b, showToRegistered: e.target.checked })}
              />{' '}
              注册用户也显示（不勾 = 只给没注册的玩家看）
            </label>
            <PixelFields
              open
              placement="badge"
              id={b.id ?? ''}
              value={b.pixel}
              onChange={(pixel) => setB({ ...b, pixel })}
            />
          </>
        )}
        <p className="muted small">
          每句最多 32
          个字符。第一行清空就用默认的；第二行空着就不显示，按钮上只有第一行字。第二行里写 {'{sun}'}{' '}
          会换成上面的「注册送」（现在是 {fmt(gift)}{' '}
          Sun）。填了跳转链接时，我们没法给对方网站的注册发 Sun，所以带 {'{sun}'}{' '}
          的第二行不显示，可以改成别的字。下面是实际效果（点一下选中样式）：
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, padding: '14px 10px 22px' }}>
          {SIGNUP_BADGE_STYLES.map((s) => (
            <div
              key={s}
              style={{ width: 270, opacity: b.look === s || b.look === 'rotate' ? 1 : 0.45 }}
            >
              <SignupBadge
                look={s}
                text={b.textHl || b.textEn}
                sub={badgeSub(b.subHl, gift, b.link)}
                tag={b.link ? 'Ad' : undefined}
                onClick={() => setB({ ...b, look: s })}
              />
              <div className="muted small" style={{ marginTop: 14, textAlign: 'center' }}>
                {LOOKS[s]}
              </div>
            </div>
          ))}
        </div>
        <div className="row">
          <button className="primary">保存注册好礼按钮</button>
          {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
        </div>
      </form>
    </section>
  );
}
