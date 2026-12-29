import { useEffect, useState } from 'react';
import SignupBadge, {
  SIGNUP_BADGE_STYLES,
  type SignupBadgeStyle,
} from '../../../lobby/components/SignupBadge';
import { api, fmt } from '../api';
import { useLoad, type PageProps } from './common';

// 注册好礼按钮（运营设置页里的一块）：游客每过几关，结算面板「下一关」下方出现一个会动的注册按钮。
// 预览用的就是大厅那个组件，看到的和玩家看到的一样。

interface Badge {
  enabled: boolean;
  every: number;
  look: SignupBadgeStyle | 'rotate';
  textHl: string;
  textEn: string;
  textHi: string;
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
        只给没注册的玩家看：每过几关，结算面板「下一关」下方出现一次，点了出注册说明和一键注册。没有关卡的游戏按玩完的局数算。
        开着时，原来过第 2 关自动弹出的整屏注册提示不再弹；关掉就恢复原样。
        按钮上的金额自动用上面的「注册送」（现在是 {fmt(gift)} Sun），设成 0 时按钮不出现。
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
          {TEXTS.map(([k, name]) => (
            <label key={k}>
              文字 · {name}
              <input
                value={b[k]}
                maxLength={32}
                style={BOX}
                onChange={(e) => setB({ ...b, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <p className="muted small">
          每句最多 32 个字符，清空就用默认的。下面是实际效果（点一下选中样式）：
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
                amount={gift}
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
