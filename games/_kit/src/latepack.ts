import Phaser from 'phaser';

/**
 * 后半段才用到的素材包：不进首次加载，后台悄悄下；要用时还没到就等（调用方显示“加载中”）。
 * 每个包记着从第几关起必须有（need）、从第几关起提前下（pre）。
 * 用常驻空场景下载，因为普通场景的加载器在切场景时会被清掉。
 */
export interface LatePack {
  id: string;
  need: number;
  pre: number;
  atlases?: Record<string, [image: string, json: string]>;
  images?: Record<string, string>;
  /** 下不到也能玩（用原来的图顶上）。 */
  optional?: boolean;
}

const LOADER = 'KitLatePacks';
const RETRY_MS = 15_000;

export class LatePacks {
  private busy = new Set<string>();
  private failedAt = new Map<string, number>();
  private waiters: { stage: number; done: () => void }[] = [];

  constructor(private packs: LatePack[]) {}

  private keys(p: LatePack) {
    return [...Object.keys(p.atlases ?? {}), ...Object.keys(p.images ?? {})];
  }
  has(game: Phaser.Game, id: string) {
    const p = this.packs.find((x) => x.id === id);
    return !!p && this.keys(p).every((k) => game.textures.exists(k));
  }
  /** 第 stage 关能不能开打（可选的包下载失败过就不再等）。 */
  ready(game: Phaser.Game, stage: number) {
    return this.packs.every(
      (p) => stage < p.need || this.has(game, p.id) || (p.optional && this.failedAt.has(p.id)),
    );
  }
  /** 把第 stage 关附近要用的包都下起来。 */
  prefetch(game: Phaser.Game, stage: number) {
    for (const p of this.packs) if (stage >= p.pre) this.fetch(game, p);
  }
  /** 等第 stage 关要用的包；下完或失败时调一次 done，由调用方再看 ready()。 */
  wait(game: Phaser.Game, stage: number, done: () => void) {
    this.waiters.push({ stage, done });
    for (const p of this.packs) if (stage >= p.need) this.fetch(game, p, true);
    this.flush();
  }

  private flush() {
    // 这一关要用的几个包都有结果了才通知，先到一个不算
    const busy = (stage: number) => this.packs.some((p) => stage >= p.need && this.busy.has(p.id));
    const due = this.waiters.filter((w) => !busy(w.stage));
    this.waiters = this.waiters.filter((w) => busy(w.stage));
    for (const w of due) w.done();
  }

  private fetch(game: Phaser.Game, p: LatePack, force = false) {
    if (this.busy.has(p.id) || this.has(game, p.id)) return;
    if (!force && Date.now() - (this.failedAt.get(p.id) ?? 0) < RETRY_MS) return;
    this.busy.add(p.id);
    this.run(game, p);
  }

  private run(game: Phaser.Game, p: LatePack, tries = 0) {
    const key = `${LOADER}:${p.id}`;
    let scene: Phaser.Scene | null = game.scene.getScene(key);
    if (!scene && !tries) scene = game.scene.add(key, {}, true);
    const finish = () => {
      this.busy.delete(p.id);
      if (this.has(game, p.id)) this.failedAt.delete(p.id);
      else this.failedAt.set(p.id, Date.now());
      this.flush();
    };
    // 正在切场景时 add() 要到下一帧才生效，先返回 null：等一下再来（不能重复 add）
    if (!scene) {
      if (tries > 50) finish();
      else window.setTimeout(() => this.run(game, p, tries + 1), 60);
      return;
    }
    const go = () => {
      for (const [k, [img, json]] of Object.entries(p.atlases ?? {}))
        if (!scene.textures.exists(k)) scene.load.atlas(k, img, json);
      for (const [k, url] of Object.entries(p.images ?? {}))
        if (!scene.textures.exists(k)) scene.load.image(k, url);
      scene.load.once(Phaser.Loader.Events.COMPLETE, finish);
      scene.load.start();
    };
    if (scene.sys.isActive()) go();
    else scene.events.once(Phaser.Scenes.Events.CREATE, go);
  }
}
