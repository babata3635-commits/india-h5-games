import { Fragment, useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { Status, useLoad, type PageProps } from './common';
import { PixelFields, type PartnerPixel } from './PixelFields';

// 任务大厅：看视频、邀请好友的奖励和次数，以及看视频用的视频列表。
// 存在 sun-api 的 app_settings 表（key = tasks），保存后立即生效。约定见 docs/contracts/tasks.md。
// 每日登录的金额在「经营参数」页，注册奖励在「运营设置」页。

interface Video {
  id: string;
  url: string;
  poster: string;
  title: string;
  link: string;
  /** 时长（秒） */
  sec: number;
  /** 每人每天最多看这条几次，0 = 不限 */
  perUser?: number;
  enabled: boolean;
  advertiser?: string;
  pixel?: PartnerPixel;
}

interface Tasks {
  videoReward: number;
  videoMinSec: number;
  videoShortReward: number;
  videoPerDay: number;
  videoGoals: { count: number; reward: number }[];
  videoGuests: boolean;
  videos: Video[];
  inviteReward: number;
  invitePerDay: number;
  inviteMinPlays: number;
  inviteMaxAgeHours: number;
  inviteBlockSameIp: boolean;
  inviteBlockSameDevice: boolean;
}

type NumKey = { [K in keyof Tasks]: Tasks[K] extends number ? K : never }[keyof Tasks];

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;

/** 读出视频的真实时长（秒）；读不到返回 0。 */
function readDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const done = (n: number) => {
      window.clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      resolve(n);
    };
    const timer = window.setTimeout(() => done(0), 15_000);
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration) : 0);
    v.onerror = () => done(0);
    v.src = url;
  });
}

function NumField({
  t,
  k,
  label,
  hint,
  set,
}: {
  t: Tasks;
  k: NumKey;
  label: string;
  hint?: string;
  set: (t: Tasks) => void;
}) {
  return (
    <label>
      {label}
      <input
        inputMode="numeric"
        value={fmt(t[k])}
        onChange={(e) => set({ ...t, [k]: num(e.target.value) })}
      />
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

export function TaskSettings({ conn }: PageProps) {
  const load = useLoad<{ tasks: Tasks }>(conn, '/admin/settings');
  const [t, setT] = useState<Tasks | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data) setT(load.data.tasks);
  }, [load.data]);

  const setVideo = (i: number, patch: Partial<Video>) =>
    t && setT({ ...t, videos: t.videos.map((v, j) => (j === i ? { ...v, ...patch } : v)) });

  const detect = async (id: string, url: string) => {
    if (!url.startsWith('https://')) return;
    const sec = await readDuration(url);
    if (sec > 0)
      setT((cur) =>
        cur
          ? {
              ...cur,
              videos: cur.videos.map((v) => (v.id === id && v.url === url ? { ...v, sec } : v)),
            }
          : cur,
      );
    else setMsg({ ok: false, text: '读不到这个视频的时长，请检查地址能不能打开，或手动填秒数' });
  };
  const setGoal = (i: number, patch: Partial<Tasks['videoGoals'][number]>) =>
    t && setT({ ...t, videoGoals: t.videoGoals.map((g, j) => (j === i ? { ...g, ...patch } : g)) });

  const save = async () => {
    if (!t) return;
    setMsg(null);
    try {
      const saved = await api<Tasks>(conn, 'PUT', '/admin/settings/tasks', t);
      setT(saved);
      setMsg({ ok: true, text: '已保存，立即生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const live = t ? t.videos.filter((v) => v.enabled && v.url).length : 0;

  return (
    <>
      <Status {...load} />
      {t && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <section className="card">
            <h2>看视频</h2>
            <p className="muted small">
              玩家在任务大厅点开视频，看满规定秒数后领奖励（进钱包）。没有启用的视频时，这个任务不显示。
              {live > 0 ? ` 现在启用 ${live} 个视频。` : ' 现在没有启用的视频。'}
            </p>
            <div className="tiles">
              <NumField
                t={t}
                k="videoMinSec"
                label="长视频看满多少秒"
                hint="时长达到这个数算长视频"
                set={setT}
              />
              <NumField t={t} k="videoReward" label="长视频每次奖励" hint="Sun" set={setT} />
              <NumField
                t={t}
                k="videoShortReward"
                label="短视频每次奖励"
                hint="Sun，要看完整条"
                set={setT}
              />
              <NumField
                t={t}
                k="videoPerDay"
                label="每人每天最多几次"
                hint="长短合计，0 = 关闭"
                set={setT}
              />
            </div>
            <h3>当天累计达标奖</h3>
            {t.videoGoals.map((g, i) => (
              <div className="row" key={i}>
                看满
                <input
                  inputMode="numeric"
                  style={{ width: 70 }}
                  value={g.count}
                  onChange={(e) => setGoal(i, { count: num(e.target.value) })}
                />
                次，另给
                <input
                  inputMode="numeric"
                  style={{ width: 120 }}
                  value={fmt(g.reward)}
                  onChange={(e) => setGoal(i, { reward: num(e.target.value) })}
                />
                Sun
                <button
                  type="button"
                  className="link"
                  onClick={() => setT({ ...t, videoGoals: t.videoGoals.filter((_, j) => j !== i) })}
                >
                  删除
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setT({ ...t, videoGoals: [...t.videoGoals, { count: 20, reward: 100_000 }] })
              }
            >
              + 加一档
            </button>
            <label className="check">
              <input
                type="checkbox"
                checked={t.videoGuests}
                onChange={(e) => setT({ ...t, videoGuests: e.target.checked })}
              />{' '}
              游客也能看视频领奖励（不勾 = 先注册才能领）
            </label>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>标题</th>
                    <th>视频地址（https，mp4）</th>
                    <th>时长（秒）</th>
                    <th>每人每天最多几次（0 = 不限）</th>
                    <th>封面（可空）</th>
                    <th>点击跳转（https，可空）</th>
                    <th title="投放这条广告的商家，用来在「商家广告」页按商家汇总展示和点击、生成报数链接">
                      商家（可空）
                    </th>
                    <th>启用</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {t.videos.map((v, i) => (
                    <Fragment key={v.id}>
                      <tr>
                        <td>
                          <input
                            value={v.title}
                            onChange={(e) => setVideo(i, { title: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            value={v.url}
                            onChange={(e) => setVideo(i, { url: e.target.value.trim() })}
                            onBlur={() => void detect(v.id, v.url)}
                          />
                        </td>
                        <td>
                          <input
                            inputMode="numeric"
                            style={{ width: 70 }}
                            value={v.sec}
                            onChange={(e) => setVideo(i, { sec: num(e.target.value) })}
                          />
                          <span className="muted small">
                            {v.sec >= t.videoMinSec ? fmt(t.videoReward) : fmt(t.videoShortReward)}{' '}
                            Sun
                          </span>
                        </td>
                        <td>
                          <input
                            inputMode="numeric"
                            style={{ width: 70 }}
                            value={v.perUser ?? 0}
                            onChange={(e) => setVideo(i, { perUser: num(e.target.value) })}
                          />
                        </td>
                        <td>
                          <input
                            value={v.poster}
                            onChange={(e) => setVideo(i, { poster: e.target.value.trim() })}
                          />
                        </td>
                        <td>
                          <input
                            value={v.link}
                            onChange={(e) => setVideo(i, { link: e.target.value.trim() })}
                          />
                        </td>
                        <td>
                          <input
                            style={{ width: 110 }}
                            placeholder="自家广告"
                            value={v.advertiser ?? ''}
                            onChange={(e) => setVideo(i, { advertiser: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={v.enabled}
                            onChange={(e) => setVideo(i, { enabled: e.target.checked })}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="link"
                            onClick={() =>
                              setT({ ...t, videos: t.videos.filter((_, j) => j !== i) })
                            }
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td colSpan={20}>
                          <PixelFields
                            placement="video"
                            id={v.id}
                            value={v.pixel}
                            onChange={(pixel) => setVideo(i, { pixel })}
                          />
                        </td>
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              onClick={() =>
                setT({
                  ...t,
                  videos: [
                    ...t.videos,
                    {
                      id: `v${Date.now().toString(36)}`,
                      url: '',
                      poster: '',
                      title: '',
                      link: '',
                      sec: 30,
                      perUser: 0,
                      enabled: true,
                    },
                  ],
                })
              }
            >
              + 加一个视频
            </button>
            <p className="muted small">
              任意尺寸都行：竖版、横版、方形都按原比例完整显示，不裁切。建议 H.264 MP4、5 MB
              左右，填好地址会自动识别时长。按列表顺序轮着放，每次打开都换下一条。每条可以单独限制每人每天最多放几次；如果每条都限了，加起来不到每天总次数时，当天就按加起来的次数算。
            </p>
          </section>

          <section className="card">
            <h2>邀请好友</h2>
            <p className="muted small">
              注册玩家在任务大厅复制邀请链接（带自己的玩家
              ID）。新账号从链接进来后绑定邀请人，对方注册并玩满规定局数后，邀请人在任务大厅领奖励。双方最近
              30 天用过同一台设备就作废；同 IP 默认不查，因为手机网络常常很多人共用一个 IP。
            </p>
            <div className="tiles">
              <NumField
                t={t}
                k="inviteReward"
                label="邀请一人的奖励"
                hint="Sun，0 = 关闭"
                set={setT}
              />
              <NumField
                t={t}
                k="invitePerDay"
                label="每人每天最多领几个"
                hint="多的留到第二天"
                set={setT}
              />
              <NumField t={t} k="inviteMinPlays" label="对方要玩满几局" set={setT} />
              <NumField
                t={t}
                k="inviteMaxAgeHours"
                label="新账号多少小时内能绑定"
                hint="防止老账号互刷"
                set={setT}
              />
            </div>
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={t.inviteBlockSameIp}
                  onChange={(e) => setT({ ...t, inviteBlockSameIp: e.target.checked })}
                />{' '}
                同 IP 不算
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={t.inviteBlockSameDevice}
                  onChange={(e) => setT({ ...t, inviteBlockSameDevice: e.target.checked })}
                />{' '}
                同设备不算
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
