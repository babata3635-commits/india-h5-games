import Phaser from 'phaser';
import { digest, measure, sameCommands, type Box } from './bakebox';
import { renderScale } from './hd';

/**
 * 静态 Graphics 自动烘焙：按钮底板、面板、圆角框这类画完就不再变的 Graphics，
 * Phaser 每一帧都会把圆角重新拆成几百个点再三角化（Gulal Drop 每帧 7.8ms 里有 6.6ms 花在这上面）。
 * 这里在一个 Graphics 的内容连续若干帧没变之后，把它画到一张贴图上，之后每帧只贴这张图；
 * 内容一变就作废、退回原来的画法，稳定后重新烘焙。
 * 「没变」看的是内容：每帧 clear 再画一遍同样东西的（比如板球的小雷达）也算没变。
 *
 * 画面要和原来一样，所以：
 * - 画贴图时先按 4 倍大小画、再一半一半缩下来：每个屏幕像素相当于取 16 个点平均，
 *   边缘比原来的多重采样（一般 4 个点）只细不粗；
 * - 按钮这类小东西存 2 倍大小的贴图，移动、缩放时也清楚；
 *   棋盘底板这类大面板存 2 倍太占显存（一张 6–8MB），只存 1 倍，
 *   并且只在和屏幕像素一一对齐时才用（对不齐的那几帧照原样画），所以一样清楚；
 * - 半透明（淡入淡出中）、非普通混合模式、被放大到贴图不够清晰时，这一帧照原样画；
 * - 带坐标变换命令的、用作遮罩的、挂了后期特效的不碰；
 * - 只烘焙「贵」的（有圆弧 / 很多路径点），一个矩形那种本来就便宜的不占显存。
 *
 * 默认打开。对比或排查时：打开任意游戏页时在地址后面加 ?bake=0，这台设备上就一直关着；?bake=1 恢复。
 * 开着的时候 window.__bake 能看占了多少显存，window.__bake.enabled 可以临时开关。
 */

type Graphics = Phaser.GameObjects.Graphics;
type Camera = Phaser.Cameras.Scene2D.Camera;
type Matrix = Phaser.GameObjects.Components.TransformMatrix;
type WebGLRenderer = Phaser.Renderer.WebGL.WebGLRenderer;
type RenderFn = (renderer: WebGLRenderer, src: Graphics, camera: Camera, parent?: Matrix) => void;

/** 工作量低于这个数的不烘焙（见 bakebox.ts：一段圆弧 40） */
const MIN_WEIGHT = 40;
/** 连续多少帧没变才烘焙；烘焙后又变了的，下次要等的帧数翻倍（倒计时条之类反复重画的会自己退出） */
const STABLE_FRAMES = 20;
const MAX_STABLE_FRAMES = 600;
/** 烘焙后用了这么多帧才变的，不算「反复重画」 */
const LONG_LIVED_FRAMES = 240;
/** 内容连续变这么多次后，每隔 CHURN_WAIT 次才检查一回 */
const CHURN_LIMIT = 8;
const CHURN_WAIT = 15;
/** 存 2 倍贴图的上限（贴图像素，×4 字节 = 2MB）：超过的只存 1 倍 */
const SHARP_MAX_PX = 500_000;
/** 存 1 倍贴图的上限（×4 字节 = 4MB，够放一整屏）：再大就不烘焙 */
const FLAT_MAX_PX = 1_000_000;
/** 每占 1MB 显存至少要省下这么多工作量，不然不值得 */
const MIN_WEIGHT_PER_MB = 100;
/** 所有烘焙贴图合计最多多少像素（×4 字节 = 16MB） */
const BUDGET_PX = 4_000_000;
/** 没人用的贴图留多久（毫秒）：弹窗关了再开、场景重开时可以直接复用 */
const IDLE_MS = 4000;
/** 每帧最多画几块草稿（见 TILE_*）：小按钮一块就是一张，大面板分几帧画完，进场景那一下不卡 */
const TILES_PER_FRAME = 2;
/**
 * 放大画的时候用的草稿贴图边长：小东西用小的，大面板用大的并分块画——每块先画到草稿上，
 * 再缩小盖到正式贴图。这样不管面板多大，临时多占的显存都只有草稿这一两张，
 * 一阵烘焙过去（SCRATCH_IDLE_MS 没再用）就删掉。
 */
/** 画到草稿上时相对原图的倍数 */
const SUPER = 4;
const TILE_SMALL = 512;
const TILE_BIG = 1024;
const SCRATCH_IDLE_MS = 1000;

interface Entry {
  id: string;
  key: string;
  cmds: unknown[];
  box: Box;
  scale: number;
  px: number;
  refs: number;
  idleAt: number;
  /** 显卡上下文丢过一次，贴图里的内容没了 */
  dead: boolean;
}

interface Job {
  g: Graphics;
  st: State;
  id: string;
  key: string;
  tex: Phaser.Textures.DynamicTexture;
  cmds: unknown[];
  box: Box;
  scale: number;
  tw: number;
  th: number;
  first: Phaser.Textures.DynamicTexture;
  second: Phaser.Textures.DynamicTexture | null;
  /** 草稿边长，和它对应正式贴图上多少像素 */
  tile: number;
  cover: number;
  /** 下一块要画的位置 */
  tx: number;
  ty: number;
}

interface State {
  /** clear() 的次数：长度没变但内容重画了也能发现 */
  version: number;
  seenVersion: number;
  length: number;
  /** 当前内容的摘要（只在内容可能变了的时候重算） */
  sum: string;
  /** 内容连续多少帧没变 */
  stable: number;
  /** 要稳定多少帧才烘焙 */
  need: number;
  /** 内容连续变了多少次 */
  churn: number;
  /** 还要跳过多少次「内容可能变了」再去算摘要 */
  wait: number;
  /** 这份内容不适合烘焙（太便宜、太大、带变换命令…） */
  skip: boolean;
  queued: boolean;
  bakedAt: number;
  entry: Entry | null;
  image: Phaser.GameObjects.Image | null;
}

const states = new WeakMap<Graphics, State>();
const bakers = new WeakMap<Phaser.Game, Baker>();
/** 正在画几何遮罩的模板缓冲：这时 Graphics 必须按原样画（贴图会把整块矩形都写进模板） */
let stencilDepth = 0;
/** Phaser 原来的画法 */
let drawPlain: RenderFn | null = null;

class Baker {
  enabled = true;
  private queue: Graphics[] = [];
  private cache = new Map<string, Entry>();
  private px = 0;
  private seq = 0;
  private frame = 0;
  private maxSize: number;
  /** 正在画的那一张（一次只画一张） */
  private job: Job | null = null;
  private blitImage: Phaser.GameObjects.Image | null = null;
  private scratch = new Map<number, Phaser.Textures.DynamicTexture>();
  private scratchUsedAt = 0;

  constructor(
    private game: Phaser.Game,
    private renderer: WebGLRenderer,
  ) {
    this.maxSize = Math.min(4096, renderer.getMaxTextureSize());
    game.events.on(Phaser.Core.Events.POST_STEP, this.step, this);
    // 手机切到后台再回来，浏览器可能把显卡上下文收走：Phaser 会重建贴图，但我们画上去的内容没了，得重新烘焙
    renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.forget, this);
  }

  private getScratch(size: number) {
    let tex = this.scratch.get(size) ?? null;
    if (!tex) {
      tex = this.game.textures.addDynamicTexture(`__bake_scratch_${size}`, size, size);
      if (tex) this.scratch.set(size, tex);
    }
    this.scratchUsedAt = performance.now();
    return tex;
  }

  private dropScratch() {
    for (const tex of this.scratch.values()) this.game.textures.remove(tex.key);
    this.scratch.clear();
  }

  private forget() {
    this.abort();
    this.dropScratch();
    for (const entry of this.cache.values()) {
      entry.dead = true;
      this.game.textures.remove(entry.key);
    }
    this.cache.clear();
    this.px = 0;
  }

  /** 给调试和自动化测试看的统计 */
  stats() {
    let live = 0;
    for (const e of this.cache.values()) if (e.refs > 0) live++;
    return { textures: this.cache.size, live, megabytes: (this.px * 4) / 1e6 };
  }

  /** 能用贴图画就画并返回 true；返回 false 时调用方照原样画 */
  render(src: Graphics, camera: Camera, parent?: Matrix): boolean {
    const cmds = src.commandBuffer as unknown[];
    let st = states.get(src);
    if (!st) {
      st = {
        version: 0,
        seenVersion: 0,
        length: cmds.length,
        sum: '',
        stable: 0,
        need: STABLE_FRAMES,
        churn: 0,
        wait: 0,
        skip: false,
        queued: false,
        bakedAt: 0,
        entry: null,
        image: null,
      };
      states.set(src, st);
      const own = st;
      src.once(Phaser.GameObjects.Events.DESTROY, () => this.release(own));
      return false;
    }
    if (st.seenVersion !== st.version || st.length !== cmds.length) {
      // 被 clear 过或者又画了东西。不少游戏每帧 clear 再画一遍一模一样的内容，所以要看内容，不能只看有没有动过
      st.seenVersion = st.version;
      st.length = cmds.length;
      if (st.entry) {
        if (!sameCommands(st.entry.cmds, cmds)) {
          // 刚烘焙不久就变了：下次多等一会儿（倒计时条这类隔一阵变一次的会自己退出）；用了很久才变的不罚
          st.need =
            this.frame - st.bakedAt < LONG_LIVED_FRAMES
              ? Math.min(MAX_STABLE_FRAMES, st.need * 2)
              : STABLE_FRAMES;
          this.release(st);
          st.sum = '';
          st.stable = 0;
          return false;
        }
      } else {
        if (st.wait > 0) {
          st.wait--;
          return false;
        }
        const sum = digest(cmds);
        if (sum !== st.sum) {
          st.sum = sum;
          st.stable = 0;
          st.skip = false;
          // 每帧都在变的（弹道、道路…）：隔十几帧才看一眼，省掉算摘要的功夫
          if (++st.churn >= CHURN_LIMIT) st.wait = CHURN_WAIT;
          return false;
        }
        st.churn = 0;
        if (st.skip) st.wait = CHURN_WAIT;
      }
    }
    if (st.entry?.dead) {
      this.release(st);
      st.stable = 0;
    }
    const entry = st.entry;
    const image = st.image;
    if (!entry || !image) {
      if (!st.skip && !st.queued && ++st.stable >= st.need) {
        st.queued = true;
        this.queue.push(src);
      }
      return false;
    }
    // 半透明时：原来是每个形状各自半透明叠上去，贴图是先叠好再整体半透明，重叠处会不一样
    if (src.alpha < 0.999 || camera.alpha < 0.999) return false;
    if (src.blendMode !== Phaser.BlendModes.NORMAL) return false;
    // 高画质档（hd.ts）画布按设计尺寸的 k 倍画，贴图要按屏幕像素算够不够清楚
    const k = renderScale();
    if (entry.scale === 1) {
      // 1 倍贴图：只有和屏幕像素一一对齐时才和原来一样清楚，对不齐的这一帧照原样画
      if (k > 1.01 || !aligned(src, camera, parent)) return false;
    } else {
      let zoom = Math.max(Math.abs(src.scaleX), Math.abs(src.scaleY)) * camera.zoom * k;
      if (parent) {
        zoom *= Math.max(Math.hypot(parent.a, parent.b), Math.hypot(parent.c, parent.d));
      }
      // 放得太大贴图会发虚，这一帧照原样画
      if (zoom > entry.scale * 0.8 + 1e-6) return false;
    }
    image.x = src.x;
    image.y = src.y;
    image.rotation = src.rotation;
    image.scaleX = src.scaleX / entry.scale;
    image.scaleY = src.scaleY / entry.scale;
    image.scrollFactorX = src.scrollFactorX;
    image.scrollFactorY = src.scrollFactorY;
    image.alpha = src.alpha;
    // 输入系统按相机的渲染列表判断谁在上面：列表里放的仍然是 Graphics 自己
    camera.addToRenderList(src);
    (image.pipeline as Phaser.Renderer.WebGL.Pipelines.MultiPipeline).batchSprite(
      image,
      camera,
      parent,
    );
    return true;
  }

  private step() {
    this.frame++;
    if (this.enabled && !this.renderer.contextLost) {
      try {
        this.work();
      } catch {
        // 这里抛错会让整个游戏循环停掉。烘焙只是优化：出任何意外就整个关掉，回到原来的画法
        this.abort();
        this.enabled = false;
      }
    }
    if (
      this.scratch.size &&
      !this.job &&
      performance.now() - this.scratchUsedAt > SCRATCH_IDLE_MS
    ) {
      this.dropScratch();
    }
    if (this.frame % 120 === 0) this.sweep(false);
  }

  /** 每帧只画 TILES_PER_FRAME 块：大面板分几帧画完，进场景那一下不卡 */
  private work() {
    let budget = TILES_PER_FRAME;
    while (budget > 0) {
      const job = this.job;
      if (!job) {
        const next = this.queue.shift();
        if (!next) return;
        this.begin(next);
        continue;
      }
      // 画到一半对象没了，或者内容变了：这张不要了
      if (!job.g.scene || !sameCommands(job.cmds, job.g.commandBuffer as unknown[])) {
        this.abort();
        continue;
      }
      budget -= this.drawTiles(job, budget);
      if (job.ty * job.cover >= job.th) this.finish(job);
    }
  }

  /** 从队列里拿到一个稳定下来的 Graphics：缓存里有同样的就直接用，没有就开始画 */
  private begin(g: Graphics) {
    const st = states.get(g);
    if (!st) return;
    st.queued = false;
    // 排队期间被销毁了
    if (!g.scene || st.entry) return;
    if (g.hasPostPipeline || g.pipeline !== g.defaultPipeline) {
      st.skip = true;
      return;
    }
    const cmds = g.commandBuffer as unknown[];
    const box = measure(cmds);
    if (!box || box.weight < MIN_WEIGHT) {
      st.skip = true;
      return;
    }
    const scale = box.w * box.h * 4 <= SHARP_MAX_PX ? 2 : 1;
    // 贴图边长取偶数（Phaser 的 DynamicTexture 要求）
    const tw = Math.ceil((box.w * scale) / 2) * 2;
    const th = Math.ceil((box.h * scale) / 2) * 2;
    const megabytes = (tw * th * 4) / 1e6;
    if (
      tw * th > FLAT_MAX_PX ||
      tw > this.maxSize ||
      th > this.maxSize ||
      box.weight < MIN_WEIGHT_PER_MB * megabytes
    ) {
      st.skip = true;
      return;
    }
    const id = `${digest(cmds)}@${scale}`;
    const cached = this.cache.get(id);
    if (cached && sameCommands(cached.cmds, cmds)) {
      this.attach(st, g, cached);
      return;
    }
    if (this.px + tw * th > BUDGET_PX) this.sweep(true);
    if (this.px + tw * th > BUDGET_PX) {
      st.skip = true;
      return;
    }
    // 草稿：Graphics 一律按 4 倍画上去。2 倍贴图缩一次，1 倍贴图缩两次（大草稿 → 小草稿 → 正式贴图）
    const shrink = SUPER / scale;
    const tile =
      shrink === 2 && tw * 2 <= TILE_SMALL && th * 2 <= TILE_SMALL ? TILE_SMALL : TILE_BIG;
    const first = this.getScratch(tile);
    const second = shrink === 4 ? this.getScratch(TILE_BIG / 2) : null;
    const key = `__bake_${this.seq++}`;
    const tex =
      first && (second || shrink === 2) ? this.game.textures.addDynamicTexture(key, tw, th) : null;
    if (!first || !tex) {
      st.skip = true;
      return;
    }
    st.queued = true;
    this.job = {
      g,
      st,
      id,
      key,
      tex,
      cmds: cmds.slice(),
      box,
      scale,
      tw,
      th,
      first,
      second,
      tile,
      cover: tile / shrink,
      tx: 0,
      ty: 0,
    };
  }

  /** 接着画最多 max 块，返回画了几块 */
  private drawTiles(job: Job, max: number) {
    const { g, box, tex, first, second, tile, cover } = job;
    const keep = {
      x: g.x,
      y: g.y,
      sx: g.scaleX,
      sy: g.scaleY,
      rotation: g.rotation,
      alpha: g.alpha,
    };
    let done = 0;
    this.scratchUsedAt = performance.now();
    try {
      g.setScale(SUPER);
      g.rotation = 0;
      g.alpha = 1;
      while (done < max && job.ty * cover < job.th) {
        g.setPosition(-box.x * SUPER - job.tx * tile, -box.y * SUPER - job.ty * tile);
        this.paint(first, true, () => drawPlain?.call(g, this.renderer, g, first.camera));
        // 正式贴图要存成「上下颠倒」的（Phaser 贴渲染出来的贴图时会再颠倒回来），
        // 所以最后一步不抵消颠倒，并把这一块放到上下镜像的位置
        const x = job.tx * cover;
        const y = job.th - (job.ty + 1) * cover;
        if (second) {
          this.paint(second, true, () => this.blit(first, second, 0, 0, true));
          this.paint(tex, false, () => this.blit(second, tex, x, y, false));
        } else {
          this.paint(tex, false, () => this.blit(first, tex, x, y, false));
        }
        done++;
        if (++job.tx * cover >= job.tw) {
          job.tx = 0;
          job.ty++;
        }
      }
    } finally {
      g.setPosition(keep.x, keep.y);
      g.setScale(keep.sx, keep.sy);
      g.rotation = keep.rotation;
      g.alpha = keep.alpha;
    }
    return done;
  }

  /**
   * 直接往一张贴图上画。不用 Phaser 的 DynamicTexture.draw：它先画到引擎的一块中转显存上再拷过来，
   * 而且每次都把那块中转显存重新申请成目标贴图的大小——画一块草稿就要重新申请两三次几 MB 的显存。
   */
  private paint(target: Phaser.Textures.DynamicTexture, clear: boolean, what: () => void) {
    const renderer = this.renderer;
    const gl = renderer.gl;
    const rt = target.renderTarget;
    target.camera.preRender();
    rt.bind(true);
    renderer.setProjectionMatrix(rt.width, rt.height);
    try {
      if (clear) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      renderer.setBlendMode(Phaser.BlendModes.NORMAL);
      what();
    } finally {
      rt.unbind(true);
      renderer.resetProjectionMatrix();
      renderer.resetScissor();
      renderer.resetViewport();
      // 画的时候对象会被记进贴图自带相机的列表里，清掉，免得贴图一直拽着已销毁的对象
      target.camera.renderList.length = 0;
    }
  }

  /**
   * 把 from 整张缩一半画到 to 的 (x, y)：正好每 2×2 个像素平均成 1 个。
   * Phaser 贴「渲染出来的贴图」时会上下颠倒一次；keepUpright 为 true 时把它抵消掉（草稿之间照原样拷）。
   */
  private blit(
    from: Phaser.Textures.DynamicTexture,
    to: Phaser.Textures.DynamicTexture,
    x: number,
    y: number,
    keepUpright: boolean,
  ) {
    const image = (this.blitImage ??= new Phaser.GameObjects.Image(
      this.game.scene.systemScene,
      0,
      0,
      from.key,
    ).setOrigin(0, 0));
    image.setTexture(from.key).setScale(0.5).setPosition(x, y).setFlipY(keepUpright);
    (image.pipeline as Phaser.Renderer.WebGL.Pipelines.MultiPipeline).batchSprite(image, to.camera);
  }

  private finish(job: Job) {
    this.job = null;
    this.dropDepthBuffer(job.tex);
    const entry: Entry = {
      id: job.id,
      key: job.key,
      cmds: job.cmds,
      box: job.box,
      scale: job.scale,
      px: job.tw * job.th,
      refs: 0,
      idleAt: 0,
      dead: false,
    };
    this.cache.set(entry.id, entry);
    this.px += entry.px;
    this.attach(job.st, job.g, entry);
  }

  /** 画到一半不要了 */
  private abort() {
    const job = this.job;
    if (!job) return;
    this.job = null;
    job.st.queued = false;
    job.st.stable = 0;
    this.game.textures.remove(job.key);
  }

  private attach(st: State, g: Graphics, entry: Entry) {
    entry.refs++;
    st.queued = false;
    st.entry = entry;
    st.bakedAt = this.frame;
    // 不加进场景的显示列表：只借它的贴图、位置和管线来画
    st.image = new Phaser.GameObjects.Image(g.scene, 0, 0, entry.key)
      .setOrigin(0, 0)
      .setDisplayOrigin(-entry.box.x * entry.scale, -entry.box.y * entry.scale);
  }

  /**
   * Phaser 给每张 DynamicTexture 都配一块同样大的深度/模板缓冲，画完就用不到了，白占一倍显存。
   * 把它缩成 1×1（不摘掉：Phaser 销毁贴图时还要找它）。之后这张贴图只拿来贴，不会再往上画。
   * 失败了也不影响显示，只是多占显存。
   */
  private dropDepthBuffer(tex: Phaser.Textures.DynamicTexture) {
    const gl = this.renderer.gl;
    const target = tex.renderTarget?.framebuffer?.webGLFramebuffer;
    if (!target || gl.isContextLost()) return;
    const current = this.renderer.currentFramebuffer?.webGLFramebuffer ?? null;
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      const depth = gl.getFramebufferAttachmentParameter(
        gl.FRAMEBUFFER,
        gl.DEPTH_STENCIL_ATTACHMENT,
        gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME,
      ) as WebGLRenderbuffer | null;
      if (depth) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, 1, 1);
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      }
    } catch {
      /* 留着也能用 */
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, current);
    }
  }

  private release(st: State) {
    st.image?.destroy();
    st.image = null;
    const entry = st.entry;
    st.entry = null;
    if (entry && --entry.refs <= 0) entry.idleAt = performance.now();
  }

  /** 清掉没人用的贴图；force = 显存预算不够了，不等那几秒 */
  private sweep(force: boolean) {
    const now = performance.now();
    for (const entry of [...this.cache.values()]) {
      if (entry.refs > 0 || (!force && now - entry.idleAt < IDLE_MS)) continue;
      this.cache.delete(entry.id);
      this.px -= entry.px;
      this.game.textures.remove(entry.key);
    }
  }
}

/** 这一帧 Graphics 的每个点是不是正好落在屏幕像素上（没缩放、没旋转、位移是整数） */
function aligned(src: Graphics, camera: Camera, parent?: Matrix) {
  if (src.rotation !== 0 || src.scaleX !== 1 || src.scaleY !== 1) return false;
  // 相机自己的位移和缩放（震屏时会带小数位移）；Phaser 的类型声明里没写这个字段
  const cam = (camera as unknown as { matrix: Matrix }).matrix;
  if (cam.a !== 1 || cam.b !== 0 || cam.c !== 0 || cam.d !== 1) return false;
  let x = src.x - camera.scrollX * src.scrollFactorX + cam.tx;
  let y = src.y - camera.scrollY * src.scrollFactorY + cam.ty;
  if (parent) {
    if (parent.a !== 1 || parent.b !== 0 || parent.c !== 0 || parent.d !== 1) return false;
    x += parent.tx;
    y += parent.ty;
  }
  return Math.abs(x - Math.round(x)) < 0.01 && Math.abs(y - Math.round(y)) < 0.01;
}

function install() {
  if (drawPlain) return;
  const proto = Phaser.GameObjects.Graphics.prototype as unknown as {
    renderWebGL: RenderFn;
    clear: (this: Graphics) => Graphics;
  };
  const plain = proto.renderWebGL;
  drawPlain = plain;
  proto.renderWebGL = function (this: Graphics, renderer, src, camera, parent) {
    const baker = stencilDepth === 0 && src.scene ? bakers.get(src.scene.sys.game) : undefined;
    let done = false;
    if (baker && baker.enabled) {
      try {
        done = baker.render(src, camera, parent);
      } catch {
        baker.enabled = false;
      }
    }
    if (!done) plain.call(this, renderer, src, camera, parent);
  };
  const clear = proto.clear;
  proto.clear = function (this: Graphics) {
    const st = states.get(this);
    if (st) st.version++;
    return clear.call(this);
  };
  const mask = Phaser.Display.Masks.GeometryMask.prototype as unknown as {
    applyStencil: (renderer: WebGLRenderer, camera: Camera, inc: boolean) => void;
  };
  const applyStencil = mask.applyStencil;
  mask.applyStencil = function (renderer, camera, inc) {
    stencilDepth++;
    try {
      applyStencil.call(this, renderer, camera, inc);
    } finally {
      stencilDepth--;
    }
  };
}

const FLAG = 'khelo:bake';

/**
 * 这台设备上烘焙开不开。默认开；地址栏 ?bake=0 关掉并记住，?bake=1 恢复。
 * 留着这个开关是为了在真机上对比画面、以及个别机型出问题时能让玩家自己关。
 * 游戏在大厅的 iframe 里，所以也看外层页面的地址。
 */
function bakeWanted() {
  let ask: string | null = null;
  try {
    ask = new URLSearchParams(window.location.search).get('bake');
    if (ask === null) ask = new URLSearchParams(window.top?.location.search ?? '').get('bake');
  } catch {
    /* 外层页面不同源，读不到 */
  }
  try {
    if (ask === '0') window.localStorage.setItem(FLAG, '0');
    else if (ask === '1') window.localStorage.removeItem(FLAG);
    return window.localStorage.getItem(FLAG) !== '0';
  } catch {
    // 存不了（隐私模式等）：只看这一次的地址
    return ask !== '0';
  }
}

/** 给这个游戏启用静态 Graphics 烘焙（只在 WebGL 渲染器下；Canvas 渲染器照旧）。这台设备关掉了就什么都不做 */
export function enableGraphicsBake(game: Phaser.Game) {
  if (!bakeWanted()) return;
  const start = () => {
    const renderer = game.renderer;
    if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) || bakers.has(game)) return;
    install();
    const baker = new Baker(game, renderer);
    bakers.set(game, baker);
    // 方便在控制台和自动化测试里开关、看占了多少显存
    (window as unknown as { __bake?: Baker }).__bake = baker;
  };
  if (game.isBooted) start();
  else game.events.once(Phaser.Core.Events.BOOT, start);
}
