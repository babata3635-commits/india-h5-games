import { useState } from 'react';
import { api, loadConn, saveConn, type Conn } from './api';
import { Dashboard } from './pages/Dashboard';
import { EconomySettings } from './pages/Economy';
import { FestivalSettings } from './pages/Festival';
import { HypeSettings } from './pages/Hype';
import { ItemAdSettings } from './pages/ItemAds';
import { Keys } from './pages/Keys';
import { Leaderboard } from './pages/Leaderboard';
import { Ledger } from './pages/Ledger';
import { Prices } from './pages/Prices';
import { PromoStats } from './pages/PromoStats';
import { RecordsSettings } from './pages/Records';
import { TaskSettings } from './pages/Tasks';
import { Settings } from './pages/Settings';
import { Tracking } from './pages/Tracking';
import { Transfers } from './pages/Transfers';
import { Users } from './pages/Users';

const TABS = [
  { id: 'dashboard', name: '看板', el: Dashboard },
  { id: 'keys', name: 'Key 批次', el: Keys },
  { id: 'users', name: '用户管理', el: Users },
  { id: 'ledger', name: '用户与流水', el: Ledger },
  { id: 'prices', name: '价格', el: Prices },
  { id: 'economy', name: '经营参数', el: EconomySettings },
  { id: 'tasks', name: '任务大厅', el: TaskSettings },
  { id: 'itemAds', name: '道具广告', el: ItemAdSettings },
  { id: 'festival', name: '节日活动', el: FestivalSettings },
  { id: 'transfers', name: '好友互转', el: Transfers },
  { id: 'records', name: '记录榜', el: RecordsSettings },
  { id: 'leaderboard', name: '排行榜奖励', el: Leaderboard },
  { id: 'settings', name: '运营设置', el: Settings },
  { id: 'hype', name: '人气与通知', el: HypeSettings },
  { id: 'tracking', name: '投放数据', el: Tracking },
  { id: 'promoStats', name: '商家广告', el: PromoStats },
] as const;

export function App() {
  const [conn, setConn] = useState<Conn | null>(loadConn);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('dashboard');

  if (!conn)
    return (
      <Login
        onLogin={(c) => {
          saveConn(c);
          setConn(c);
        }}
      />
    );
  const Page = TABS.find((t) => t.id === tab)!.el;
  return (
    <div className="shell">
      <header>
        <strong>☀ 阳光运营后台</strong>
        <nav>
          {TABS.map((t) => (
            <button
              key={t.id}
              className={t.id === tab ? 'tab on' : 'tab'}
              onClick={() => setTab(t.id)}
            >
              {t.name}
            </button>
          ))}
        </nav>
        <span className="muted host">{conn.baseUrl}</span>
        <button
          className="ghost"
          onClick={() => {
            saveConn(null);
            setConn(null);
          }}
        >
          退出
        </button>
      </header>
      <main>
        <Page conn={conn} />
      </main>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (c: Conn) => void }) {
  const [baseUrl, setBaseUrl] = useState(import.meta.env.VITE_SUN_API ?? 'http://127.0.0.1:8787');
  const [token, setToken] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="login card"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr('');
        const c = { baseUrl: baseUrl.trim(), token: token.trim() };
        try {
          await api(c, 'GET', '/admin/keys/batches?limit=1');
          onLogin(c);
        } catch (e) {
          setErr((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h1>☀ 阳光运营后台</h1>
      <label>
        服务地址
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} required />
      </label>
      <label>
        管理员 token
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          required
          autoFocus
        />
      </label>
      {err && <p className="error">{err}</p>}
      <button className="primary" disabled={busy}>
        {busy ? '登录中…' : '登录'}
      </button>
      <p className="muted small">token 只保存在这个标签页里，关掉就需要重新输入。</p>
    </form>
  );
}
