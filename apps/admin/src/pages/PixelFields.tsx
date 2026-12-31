import { useState } from 'react';
import {
  firePixel,
  PIXEL_EVENT,
  pixelUrls,
  type PartnerPixel,
} from '../../../lobby/lib/partner-pixel';

// 商家像素：每条广告一份，展示和点击只发到这条广告的商家那边。弹窗、挂屏、任务视频、过关按钮共用这一块。

export type { PartnerPixel };

/** 粘了整段像素代码时只取里面的 ID */
const metaId = (s: string) =>
  /fbq\(\s*['"]init['"]\s*,\s*['"](\d{6,20})['"]/.exec(s)?.[1] ??
  /facebook\.com\/tr\/?\?[^"']*\bid=(\d{6,20})/.exec(s)?.[1] ??
  s.replace(/\D/g, '').slice(0, 20);
/** 粘了 <img src="…"> 时只取网址 */
const trackUrl = (s: string) =>
  (/src\s*=\s*["']([^"']+)["']/.exec(s)?.[1] ?? s).replace(/&amp;/g, '&').trim();
/** 粘 {a: 1, b: 'x'} 或一行一个也能认 */
const cleanParams = (s: string) => s.replace(/^\?/, '').replace(/\s*[\n,]\s*/g, '&');

const BOX = { width: '100%', boxSizing: 'border-box' } as const;

export function PixelFields({
  value,
  onChange,
  placement,
  id,
  open = false,
}: {
  value: PartnerPixel | undefined;
  onChange: (v: PartnerPixel) => void;
  placement: string;
  /** 广告编号；还没保存过的可以空着 */
  id: string;
  open?: boolean;
}) {
  const px = value ?? {};
  const [sent, setSent] = useState('');
  const set = (patch: Partial<PartnerPixel>) => onChange({ ...px, ...patch });
  const filled = [px.meta && `Meta ${px.meta}`, (px.viewUrl || px.clickUrl) && '追踪网址']
    .filter(Boolean)
    .join('、');
  const ad = { placement, id: id || 'test' };
  const test = () => {
    let n = 0;
    for (const kind of ['view', 'click'] as const) {
      n += pixelUrls(kind, ad, px, Date.now(), 'https://sunqq.app/').length;
      firePixel(kind, ad, px);
    }
    setSent(
      n ? `已发 ${n} 个请求，请商家在他们的像素后台看有没有收到` : '还没填像素 ID 或追踪网址',
    );
  };
  const field = (
    k: keyof PartnerPixel,
    name: string,
    hint: string,
    clean?: (s: string) => string,
  ) => (
    <label>
      {name}
      <input
        style={BOX}
        value={px[k] ?? ''}
        placeholder={hint}
        onChange={(e) => set({ [k]: clean ? clean(e.target.value) : e.target.value })}
      />
    </label>
  );
  return (
    <details open={open || undefined} style={{ width: 0, minWidth: '100%', whiteSpace: 'normal' }}>
      <summary className="small" style={{ cursor: 'pointer' }}>
        商家像素：{filled || '没填'}
        {id && <span className="muted">（广告编号 {id}）</span>}
      </summary>
      <div className="tiles" style={{ marginTop: 8 }}>
        {field('meta', 'Meta 像素 ID', '商家给的数字 ID', metaId)}
        {field('viewEvent', '展示事件名', PIXEL_EVENT.view, (s) => s.trim())}
        {field('clickEvent', '点击事件名', PIXEL_EVENT.click, (s) => s.trim())}
        {field('params', '像素参数', 'campaign=sunqq&slot={placement}', cleanParams)}
        {field('viewUrl', '其他平台：展示追踪网址', 'https://', trackUrl)}
        {field('clickUrl', '其他平台：点击追踪网址（只记数，不跳转）', 'https://', trackUrl)}
      </div>
      <p className="muted small">
        Meta 只要填像素 ID（粘整段代码也行，会自动取出
        ID）；事件名和参数空着就用默认的。TikTok、Google 不能只靠 ID
        收数据，请商家给展示、点击追踪网址。参数和网址里可以写 {'{ad_id}'}（广告编号）、
        {'{placement}'}（位置）、{'{timestamp}'}（时间）。{' '}
        <button type="button" className="link" onClick={test}>
          发一次测试
        </button>{' '}
        {sent}
      </p>
    </details>
  );
}
