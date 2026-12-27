import { useState } from 'react';
import { api, fmt, fmtTime } from '../api';
import { Status, useLoad, type PageProps } from './common';

interface Ban {
  kind: 'suspended' | 'blacklisted';
  until: number | null;
  reason: string | null;
  since: number | null;
}
interface UserRow {
  userId: string;
  shortId: string;
  nickname: string | null;
  bio: string | null;
  registered: boolean;
  deleted: boolean;
  phone: string | null;
  email: string | null;
  google: boolean;
  balance: number;
  stars: number;
  ban: Ban | null;
  createdAt: number;
  lastSeenAt: number;
}
interface Action {
  id: number;
  action: string;
  until: number | null;
  reason: string | null;
  detail: string | null;
  createdAt: number;
}

const FILTERS = [
  ['all', '全部'],
  ['active', '正常'],
  ['suspended', '禁用中'],
  ['blacklisted', '已拉黑'],
  ['bio', '有签名（审核用）'],
] as const;
const ACTION: Record<string, string> = {
  suspend: '禁用',
  blacklist: '拉黑',
  unban: '解除封禁',
  expire: '禁用到期自动解除',
  clear_bio: '清除签名',
  clear_nickname: '清除昵称',
};
const DURATIONS = [
  ['1', '禁用 1 天'],
  ['3', '禁用 3 天'],
  ['7', '禁用 7 天'],
  ['30', '禁用 30 天'],
  ['custom', '禁用自定义天数'],
  ['forever', '永久拉黑'],
] as const;

export function banText(ban: Ban | null) {
  if (!ban) return '正常';
  return ban.kind === 'blacklisted' ? '已拉黑' : `禁用至 ${fmtTime(ban.until)}`;
}

function login(u: UserRow) {
  if (u.deleted) return '已注销';
  if (!u.registered) return '游客';
  return [u.phone, u.email, u.google && 'Google'].filter(Boolean).join(' / ') || '注册账号';
}

export function Users({ conn }: PageProps) {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const cursor = cursors[cursors.length - 1];
  const path = `/admin/users?limit=50&filter=${filter}${q ? `&q=${encodeURIComponent(q)}` : ''}${cursor ? `&cursor=${cursor}` : ''}`;
  const list = useLoad<{ items: UserRow[]; nextCursor: string | null }>(conn, path);

  return (
    <>
      <section className="card">
        <h2>用户管理</h2>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            setCursors([]);
            setQ(input.trim());
          }}
        >
          <label className="grow">
            搜索：用户 ID、8 位短号、手机号、邮箱、昵称或签名里的字
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="u_… / 1A2B3C4D / 98765 43210 / name@mail.com / 昵称"
            />
          </label>
          <label>
            状态
            <select
              value={filter}
              onChange={(e) => {
                setCursors([]);
                setFilter(e.target.value as typeof filter);
              }}
            >
              {FILTERS.map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button className="primary">搜索</button>
        </form>
        <Status {...list} />
        <table>
          <thead>
            <tr>
              <th>短号</th>
              <th>昵称 / 签名</th>
              <th>账号</th>
              <th className="num">余额</th>
              <th>状态</th>
              <th>注册</th>
              <th>最近登录</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.data?.items.map((u) => (
              <tr key={u.userId} className={u.userId === selected ? 'sel' : undefined}>
                <td>
                  <code title={u.userId}>{u.shortId}</code>
                </td>
                <td className="clip">
                  {u.nickname ?? <span className="muted">（默认）</span>}
                  {u.bio && <div className="muted small">“{u.bio}”</div>}
                </td>
                <td className="small">{login(u)}</td>
                <td className="num">☀{fmt(u.balance)}</td>
                <td>
                  <span className={u.ban ? 'pill bad' : 'pill'}>{banText(u.ban)}</span>
                </td>
                <td className="small">{fmtTime(u.createdAt)}</td>
                <td className="small">{fmtTime(u.lastSeenAt)}</td>
                <td>
                  <button className="link" onClick={() => setSelected(u.userId)}>
                    管理
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.data?.items.length === 0 && <p className="muted">没有找到用户。</p>}
        <div className="row">
          <button disabled={cursors.length === 0} onClick={() => setCursors(cursors.slice(0, -1))}>
            上一页
          </button>
          <button
            disabled={!list.data?.nextCursor}
            onClick={() => setCursors([...cursors, list.data!.nextCursor!])}
          >
            下一页
          </button>
        </div>
      </section>
      {selected && (
        <UserPanel
          key={selected}
          conn={conn}
          userId={selected}
          onClose={() => setSelected(null)}
          onChange={() => void list.reload()}
        />
      )}
    </>
  );
}

function UserPanel({
  conn,
  userId,
  onClose,
  onChange,
}: PageProps & { userId: string; onClose: () => void; onChange: () => void }) {
  const d = useLoad<UserRow & { actions: Action[] }>(
    conn,
    `/admin/users/${encodeURIComponent(userId)}/detail`,
  );
  const [duration, setDuration] = useState<(typeof DURATIONS)[number][0]>('7');
  const [customDays, setCustomDays] = useState(14);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  // 重置密码后的新密码：只在这里显示一次，让客服转告玩家
  const [newPw, setNewPw] = useState<{ loginId: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => Promise<unknown>) => {
    setErr('');
    setBusy(true);
    try {
      await fn();
      setReason('');
      await d.reload();
      onChange();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const u = d.data;
  const base = `/admin/users/${encodeURIComponent(userId)}`;

  return (
    <section className="card" data-testid="user-panel">
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 0 }}>
        <h2 style={{ margin: 0 }}>
          用户 <code>{u?.shortId ?? '…'}</code>
          {u && <span className={u.ban ? 'pill bad' : 'pill'}>{banText(u.ban)}</span>}
        </h2>
        <button className="ghost" onClick={onClose}>
          关闭
        </button>
      </div>
      <Status {...d} />
      {u && (
        <>
          <p className="muted small">
            完整 ID：<code>{u.userId}</code>（到「用户与流水」用这个 ID 查流水和调账）
          </p>
          <div className="tiles">
            <div className="tile">
              <span>余额</span>
              <b>☀{fmt(u.balance)}</b>
            </div>
            <div className="tile">
              <span>Stars</span>
              <b>{fmt(u.stars)}</b>
            </div>
            <div className="tile">
              <span>账号</span>
              <b className="small">{login(u)}</b>
            </div>
            <div className="tile">
              <span>注册 / 最近登录</span>
              <b className="small">
                {fmtTime(u.createdAt)}
                <br />
                {fmtTime(u.lastSeenAt)}
              </b>
            </div>
          </div>

          <h3>资料</h3>
          <table>
            <tbody>
              <tr>
                <th>昵称</th>
                <td className="clip">
                  {u.nickname ?? <span className="muted">（未设置，大厅显示默认名）</span>}
                </td>
                <td>
                  {u.nickname && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (!confirm(`清除昵称「${u.nickname}」？`)) return;
                        void act(() =>
                          api(conn, 'POST', `${base}/clear`, {
                            field: 'nickname',
                            reason: reason.trim() || '违规昵称',
                          }),
                        );
                      }}
                    >
                      清除昵称
                    </button>
                  )}
                </td>
              </tr>
              <tr>
                <th>签名</th>
                <td className="clip">{u.bio ?? <span className="muted">（没有）</span>}</td>
                <td>
                  {u.bio && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (!confirm(`清除签名「${u.bio}」？`)) return;
                        void act(() =>
                          api(conn, 'POST', `${base}/clear`, {
                            field: 'bio',
                            reason: reason.trim() || '违规签名',
                          }),
                        );
                      }}
                    >
                      清除签名
                    </button>
                  )}
                </td>
              </tr>
            </tbody>
          </table>

          <h3>登录</h3>
          <div className="row">
            <span className="muted small">
              玩家忘了密码（一键注册的随机密码、又没绑邮箱/谷歌）时用：生成新密码，旧登录全部下线。
            </span>
            <button
              disabled={busy}
              onClick={() => {
                if (!confirm('给这个玩家重置密码？旧密码立刻失效，所有设备退出登录。')) return;
                setNewPw(null);
                void act(async () =>
                  setNewPw(
                    await api<{ loginId: string; password: string }>(
                      conn,
                      'POST',
                      `${base}/password`,
                      {},
                    ),
                  ),
                );
              }}
            >
              重置密码
            </button>
          </div>
          {newPw && (
            <div className="notice">
              <p>
                新密码已生成，请转告玩家（只显示这一次）：ID <b>{newPw.loginId}</b>，密码{' '}
                <b style={{ fontFamily: 'monospace' }}>{newPw.password}</b>
              </p>
            </div>
          )}

          <h3>封禁</h3>
          {u.ban && (
            <div className="notice">
              <p>
                <b>
                  {u.ban.kind === 'blacklisted'
                    ? '已永久拉黑'
                    : `禁用中，${fmtTime(u.ban.until)} 自动解除`}
                </b>
                ，{fmtTime(u.ban.since)} 起。原因：{u.ban.reason || '（未填写）'}
              </p>
              <p className="muted small">
                封禁期间账号只读：能登录、看余额，但不能兑换 Key、玩游戏消耗、竞猜、改资料、给好友转
                Sun。
              </p>
            </div>
          )}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const forever = duration === 'forever';
              const days = forever ? null : duration === 'custom' ? customDays : Number(duration);
              const what = forever ? '永久拉黑' : `禁用 ${days} 天`;
              if (!confirm(`${what}该用户？\n原因：${reason.trim()}`)) return;
              void act(() =>
                api(conn, 'POST', `${base}/ban`, {
                  ...(forever ? {} : { days }),
                  reason: reason.trim(),
                }),
              );
            }}
          >
            <label>
              处理方式
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value as typeof duration)}
              >
                {DURATIONS.map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {duration === 'custom' && (
              <label>
                天数
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={customDays}
                  onChange={(e) => setCustomDays(Math.max(1, Math.floor(+e.target.value)))}
                />
              </label>
            )}
            <label className="grow">
              原因（必填，用户能看到）
              <input
                value={reason}
                maxLength={200}
                required
                onChange={(e) => setReason(e.target.value)}
                placeholder="例如：刷分作弊 / 签名含广告 / 辱骂他人"
              />
            </label>
            <button className="danger" disabled={busy || !reason.trim()}>
              {u.ban ? '改为此处理' : duration === 'forever' ? '拉黑' : '禁用'}
            </button>
            {u.ban && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!confirm('解除封禁？')) return;
                  void act(() =>
                    api(conn, 'POST', `${base}/unban`, { reason: reason.trim() || undefined }),
                  );
                }}
              >
                解除封禁
              </button>
            )}
          </form>
          {err && <p className="error">{err}</p>}

          <h3>处理记录</h3>
          {u.actions.length === 0 ? (
            <p className="muted">没有处理记录。</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>操作</th>
                  <th>原因</th>
                  <th>说明</th>
                </tr>
              </thead>
              <tbody>
                {u.actions.map((a) => (
                  <tr key={a.id}>
                    <td className="small">{fmtTime(a.createdAt)}</td>
                    <td>{ACTION[a.action] ?? a.action}</td>
                    <td>{a.reason || '—'}</td>
                    <td className="clip small">
                      {a.action === 'suspend' && `至 ${fmtTime(a.until)}`}
                      {a.detail && `原内容：${a.detail}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
