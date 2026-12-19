/**
 * mock 模式下 SDK 自己画的确认弹窗（真实环境里弹窗由大厅显示）。
 * 只用原生 DOM，不依赖任何框架。
 */
export interface MockDialogOptions {
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
}

export function showMockDialog(doc: Document, opts: MockDialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const overlay = doc.createElement('div');
    overlay.setAttribute('data-sun-sdk-mock', 'dialog');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(0,0,0,.6);font-family:"Sun Mark",system-ui,sans-serif;';
    const box = doc.createElement('div');
    box.style.cssText =
      'background:#1f1b2e;color:#fff;border-radius:16px;padding:20px;width:min(86vw,320px);text-align:center;' +
      'box-shadow:0 10px 40px rgba(0,0,0,.5);';
    const tag = doc.createElement('div');
    tag.textContent = 'MOCK';
    tag.style.cssText = 'font-size:10px;letter-spacing:2px;color:#ffb300;margin-bottom:6px;';
    const h = doc.createElement('div');
    h.textContent = opts.title;
    h.style.cssText = 'font-size:18px;font-weight:700;margin-bottom:8px;';
    const p = doc.createElement('div');
    p.textContent = opts.message;
    p.style.cssText = 'font-size:14px;opacity:.85;margin-bottom:16px;white-space:pre-line;';
    const row = doc.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;';
    const mk = (text: string, primary: boolean, value: boolean) => {
      const b = doc.createElement('button');
      b.textContent = text;
      b.setAttribute('data-sun-sdk-mock', value ? 'confirm' : 'cancel');
      b.style.cssText =
        'flex:1;padding:12px 8px;border:0;border-radius:10px;font-size:15px;font-weight:600;cursor:pointer;' +
        (primary ? 'background:#ffb300;color:#1f1b2e;' : 'background:#3a3550;color:#fff;');
      b.addEventListener('click', () => {
        overlay.remove();
        resolve(value);
      });
      return b;
    };
    row.append(mk(opts.cancelText, false, false), mk(opts.confirmText, true, true));
    box.append(tag, h, p, row);
    overlay.append(box);
    (doc.body ?? doc.documentElement).append(overlay);
  });
}
