import { useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 经营参数（经营核心 v2）：开局费、阳光桶、每日登录、经验。
// 存在 sun-api 的 app_settings 表（key = economy），保存后立即生效。约定见 docs/contracts/economy-v2.md。

interface Economy {
  playFee: number;
  freeRounds: number;
  refundSec: number;
  minPlaySec: number;
  bucketCap: number;
  bucketPerMin: number;
  dailyLogin: number;
  xpPer1000: number;
  xpFinish: number;
  xpRecord: number;
  xpFirstDaily: number;
  feeExempt: string[];
  partyFee: boolean;
  partyXp: boolean;
}

type NumKey = {
  [K in keyof Economy]: Economy[K] extends number ? K : never;
}[keyof Economy];

const GROUPS: {
  title: string;
  note: string;
  fields: { key: NumKey; label: string; hint: string }[];
}[] = [
  {
    title: '开局费',
    note: '每开一局收一次：先扣阳光桶，桶不够的部分扣钱包。道具价格在「价格」页，不受这里影响。',
    fields: [
      { key: 'playFee', label: '每局开局费', hint: 'Sun，0 = 不收' },
      { key: 'freeRounds', label: '新账号前几局免费', hint: '含游客' },
      { key: 'refundSec', label: '开局后多少秒内可退还', hint: '加载失败、误点' },
    ],
  },
  {
    title: '阳光桶',
    note: '自动恢复、只能付开局费、不能送好友。军衔越高上限越大：在基础上限上再加 0 / 2千 / 5千 / 1万 / 1.5万 / 2万 / 3万 / 4万 / 5万 / 7万。',
    fields: [
      { key: 'bucketCap', label: '基础上限（小兵）', hint: 'Sun' },
      { key: 'bucketPerMin', label: '每分钟恢复', hint: 'Sun' },
    ],
  },
  {
    title: '每日登录',
    note: '只给注册账号，印度时间每天 0 点刷新。注册奖励和游客奖励在「运营设置」页。',
    fields: [{ key: 'dailyLogin', label: '每日登录奖励', hint: 'Sun，0 = 关闭' }],
  },
  {
    title: '经验值（军衔按累计经验升级）',
    note: '花 Sun 给经验对开局费、道具、竞猜下注一样对待，不设每日上限。',
    fields: [
      { key: 'xpPer1000', label: '每花 1000 Sun 得经验', hint: '' },
      { key: 'xpFinish', label: '玩完一局', hint: '' },
      { key: 'minPlaySec', label: '至少玩多少秒才算玩完', hint: '秒' },
      { key: 'xpRecord', label: '过新关或破个人纪录', hint: '' },
      { key: 'xpFirstDaily', label: '每天第一局', hint: '' },
    ],
  },
];

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;

export function EconomySettings({ conn }: PageProps) {
  const load = useLoad<{ economy: Economy }>(conn, '/admin/settings');
  const [eco, setEco] = useState<Economy | null>(null);
  const [exempt, setExempt] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!load.data) return;
    setEco(load.data.economy);
    setExempt(load.data.economy.feeExempt.join(', '));
  }, [load.data]);

  const save = async () => {
    if (!eco) return;
    setMsg(null);
    try {
      const feeExempt = exempt
        .split(/[\s,，]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const saved = await api<Economy>(conn, 'PUT', '/admin/settings/economy', {
        ...eco,
        feeExempt,
      });
      setEco(saved);
      setExempt(saved.feeExempt.join(', '));
      setMsg({ ok: true, text: '已保存，立即生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const perHour = eco ? eco.bucketPerMin * 60 : 0;
  const gamesFull = eco && eco.playFee > 0 ? Math.floor(eco.bucketCap / eco.playFee) : 0;
  const fillHours = eco && eco.bucketPerMin > 0 ? eco.bucketCap / eco.bucketPerMin / 60 : 0;

  return (
    <>
      <Status {...load} />
      {eco && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {GROUPS.map((g) => (
            <section className="card" key={g.title}>
              <h2>{g.title}</h2>
              <p className="muted small">{g.note}</p>
              <div className="tiles">
                {g.fields.map((f) => (
                  <label key={f.key}>
                    {f.label}
                    <input
                      inputMode="numeric"
                      value={fmt(eco[f.key])}
                      onChange={(e) => setEco({ ...eco, [f.key]: num(e.target.value) })}
                    />
                    {f.hint && <span className="muted small">{f.hint}</span>}
                  </label>
                ))}
              </div>
              {g.title === '阳光桶' && eco.playFee > 0 && (
                <p className="muted small">
                  按现在的数：小兵满桶能开 {gamesFull} 局，空桶恢复满要 {fillHours.toFixed(1)}{' '}
                  小时，每小时恢复 {fmt(perHour)} Sun（约 {(perHour / eco.playFee).toFixed(1)}{' '}
                  局）。
                </p>
              )}
            </section>
          ))}
          <section className="card">
            <h2>不收开局费的情况</h2>
            <label>
              不收开局费的游戏（填游戏 id，用逗号分开；竞猜类本来就是下注玩法）
              <input value={exempt} onChange={(e) => setExempt(e.target.value)} />
            </label>
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={eco.partyFee}
                  onChange={(e) => setEco({ ...eco, partyFee: e.target.checked })}
                />{' '}
                好友对战也收开局费
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={eco.partyXp}
                  onChange={(e) => setEco({ ...eco, partyXp: e.target.checked })}
                />{' '}
                好友对战也给经验
              </label>
            </div>
            <div className="row">
              <button type="submit">保存</button>
              {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
            </div>
          </section>
        </form>
      )}
    </>
  );
}
