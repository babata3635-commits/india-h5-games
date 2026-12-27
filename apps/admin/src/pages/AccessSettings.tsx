import { useEffect, useState } from 'react';
import { api } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 访问地区限制：只放行名单里的国家，另加 IP 白名单。存在 sun-api 的 app_settings（access 键），
// 保存后约 30 秒生效。运营后台自己不受这项限制，所以人在名单外的国家也能进来改。

interface Access {
  enabled: boolean;
  countries: string[];
  allowIps: string[];
}
interface Me {
  allowed: boolean;
  reason: string;
  country: string;
  ip: string;
}

const split = (s: string) =>
  s
    .split(/[\s,，;；]+/)
    .map((x) => x.trim())
    .filter(Boolean);

export function AccessSettings({ conn }: PageProps) {
  const load = useLoad<{ access: Access }>(conn, '/admin/settings');
  const [enabled, setEnabled] = useState(true);
  const [countries, setCountries] = useState('');
  const [ips, setIps] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const show = (a: Access) => {
    setEnabled(a.enabled);
    setCountries(a.countries.join(', '));
    setIps(a.allowIps.join('\n'));
  };
  const whoAmI = () =>
    api<Me>(conn, 'GET', '/access')
      .then(setMe)
      .catch(() => setMe(null));
  useEffect(() => {
    if (load.data?.access) show(load.data.access);
  }, [load.data]);
  useEffect(() => {
    void whoAmI();
  }, []);

  const save = async () => {
    setMsg(null);
    try {
      const v = await api<Access>(conn, 'PUT', '/admin/settings/access', {
        enabled,
        countries: split(countries),
        allowIps: split(ips),
      });
      show(v);
      setMsg({ ok: true, text: '已保存，约 30 秒内生效' });
      void whoAmI();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const listed = me ? split(ips).includes(me.ip.toLowerCase()) : false;

  return (
    <>
      <Status {...load} />
      {load.data?.access && (
        <section className="card">
          <h2>访问地区限制</h2>
          <p className="muted small">
            只让名单里的国家打开游戏站（按访客 IP 所在国家判断，用 VPN
            可以绕过）。名单外的访客会看到“本地区暂不开放”， 登录、兑换、玩游戏都用不了。白名单里的
            IP 不看国家，一律放行。运营后台、短剧站发 Key 的接口、搜索引擎和广告平台的抓取不受影响。
          </p>
          {me && (
            <p className="small">
              你现在的 IP：<b>{me.ip}</b>（国家 {me.country || '未知'}）。当前
              {me.allowed ? (
                <span className="ok">能访问游戏站</span>
              ) : (
                <span className="error">访问不了游戏站</span>
              )}
              。
              {!listed && me.ip && me.ip !== 'unknown' && (
                <button
                  type="button"
                  onClick={() => setIps((s) => (s.trim() ? `${s.trim()}\n${me.ip}` : me.ip))}
                >
                  把我的 IP 加进白名单
                </button>
              )}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label className="check">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              开启地区限制（关掉 = 所有国家都能访问）
            </label>
            <label>
              放行的国家（两位字母代码，逗号隔开。IN 印度、PK 巴基斯坦、BD 孟加拉、US 美国、GB
              英国）
              <input value={countries} onChange={(e) => setCountries(e.target.value)} />
            </label>
            <label>
              IP 白名单（一行一个。可以写完整地址，或 IPv4 网段如 1.2.3.0/24；IPv6 自动按整段 /64
              算）
              <textarea
                rows={4}
                value={ips}
                onChange={(e) => setIps(e.target.value)}
                placeholder="203.0.113.7"
              />
            </label>
            <div className="row">
              <button className="primary">保存地区限制</button>
              {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
            </div>
          </form>
        </section>
      )}
    </>
  );
}
