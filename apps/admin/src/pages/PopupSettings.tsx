import { useEffect, useState } from 'react';
import { api } from '../api';
import { useLoad, type PageProps } from './common';

// 自动弹窗（运营设置页最上面一块）：游戏页里会自己弹出来的窗口，每处一个开关，勾了马上保存。

interface Popups {
  howto: boolean;
  guestGate: boolean;
}

const ITEMS: { key: keyof Popups; name: string; note: string }[] = [
  {
    key: 'howto',
    name: '玩法说明',
    note: '第一次打开某款游戏时弹，每款一次。只对还没进过那款游戏的人弹；投流的 6 款不弹。',
  },
  {
    key: 'guestGate',
    name: '游客注册提示',
    note: '没注册的玩家过了第 2 关后整屏弹出，每次进游戏最多一次。开了「注册好礼按钮」就不弹。',
  },
];

export function PopupSettings({ conn }: PageProps) {
  const load = useLoad<{ popups?: Popups }>(conn, '/admin/settings');
  const [p, setP] = useState<Popups | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data?.popups) setP(load.data.popups);
  }, [load.data]);
  if (!p) return null;

  const toggle = async (key: keyof Popups, on: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      setP(await api<Popups>(conn, 'PUT', '/admin/settings/popups', { ...p, [key]: on }));
      setMsg({ ok: true, text: '已保存，大厅约 1 分钟内生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>自动弹窗</h2>
      <p className="muted small">
        会自己弹出来的窗口，勾上才弹，勾了马上保存。弹窗广告的开关在下面「弹窗广告」里。玩家自己点开的窗口、
        Sun 不够时的提示、竞猜游戏的 18+ 确认不受影响。
      </p>
      {ITEMS.map(({ key, name, note }) => (
        <div key={key} style={{ margin: '10px 0' }}>
          <label className="check">
            <input
              type="checkbox"
              checked={p[key]}
              disabled={busy}
              onChange={(e) => void toggle(key, e.target.checked)}
            />{' '}
            {name}
          </label>
          <div className="muted small">{note}</div>
        </div>
      ))}
      {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
    </section>
  );
}
