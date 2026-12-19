/**
 * Kancha Blast 的纯逻辑（不依赖 Phaser）：瞄准、一串弹珠弹来弹去敲砖、每回合砖墙下压一行。
 *
 * 场地 COLS 列 × ROWS 行，格子边长 1；第 r 行第 c 列的砖占 [c,c+1]×[r,r+1]。
 * 最下面一行是发射线：有砖压到这一行就输。坐标、速度都用“格”做单位，
 * 固定步长 DT 推进，同一关 + 同一串角度的结果永远一样。
 * 弹珠只做轴对齐反弹（撞左右面翻 vx，撞上下面翻 vy），所以竖直速度的大小不变，
 * 不会出现永远横着弹的死循环。
 */

export const COLS = 7;
export const ROWS = 10;
export const R = 0.17; // 弹珠半径
export const SPEED = 16; // 格/秒
export const DT = 1 / 120;
export const EMIT_STEPS = 7; // 每隔几步发一颗
export const TURN_MAX_STEPS = 30 * 120; // 一回合最长 30 秒，超时弹珠直接回收
export const MIN_ANGLE = (12 * Math.PI) / 180;
export const REVIVE_ROWS = 3;

export type Kind =
  | 'brick'
  /** 炸药砖：碎的时候给周围 8 格各造成等于它总血量的伤害。 */
  | 'bomb'
  /** 横向/纵向闪电：弹珠穿过时给整行/整列每块砖一次伤害，回合结束消失。 */
  | 'rowz'
  | 'colz'
  /** +1 弹珠。 */
  | 'plus';

export interface Brick {
  id: number;
  kind: Kind;
  hp: number;
  max: number;
  touched?: boolean;
}
export type Cell = { kind: Kind; hp: number } | null;

export interface StageDef {
  n: number;
  balls: number;
  power: number;
  /** 从最靠近玩家的一行开始排；前 visible 行开局就在场上，其余每回合压下来一行。 */
  rows: Cell[][];
  visible: number;
  /** 几回合内过关拿三星。 */
  par: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  live: boolean;
  zap: number; // 正在穿过的闪电砖 id，避免一次穿过算多次
}

export type Ev =
  | { t: 'hit'; r: number; c: number; hp: number }
  | { t: 'break'; r: number; c: number; kind: Kind }
  | { t: 'boom'; r: number; c: number }
  | { t: 'zap'; r: number; c: number; kind: 'rowz' | 'colz' }
  | { t: 'plus'; r: number; c: number }
  | { t: 'land'; x: number; first: boolean }
  | { t: 'turnEnd' }
  | { t: 'won' }
  | { t: 'lost' };

export type State = 'aim' | 'fly' | 'won' | 'lost';

const solid = (b: Brick | null | undefined): b is Brick =>
  !!b && (b.kind === 'brick' || b.kind === 'bomb');

export function clampAngle(a: number) {
  return Math.max(MIN_ANGLE, Math.min(Math.PI - MIN_ANGLE, a));
}

export class Field {
  readonly stage: StageDef | null;
  grid: (Brick | null)[][] = [];
  balls: Ball[] = [];
  ballCount: number;
  power: number;
  launchX = COLS / 2;
  state: State = 'aim';
  turn = 0;
  score = 0;
  broken = 0;
  revives = 0;
  /** 还没压下来的行（stage 模式）。 */
  queue: Cell[][] = [];
  private nextId = 1;
  private toEmit = 0;
  private emitWait = 0;
  private steps = 0;
  private angle = Math.PI / 2;
  private landed = false;
  private nextX = COLS / 2;
  private gained = 0;
  /** 无尽模式：每回合新的一行由它给。 */
  private endlessRow: ((turn: number) => Cell[]) | null;

  constructor(stage: StageDef | null, endlessRow: ((turn: number) => Cell[]) | null = null) {
    this.stage = stage;
    this.endlessRow = endlessRow;
    for (let r = 0; r < ROWS; r++) this.grid.push(new Array<Brick | null>(COLS).fill(null));
    if (stage) {
      this.ballCount = stage.balls;
      this.power = stage.power;
      const vis = Math.min(stage.visible, stage.rows.length);
      // rows[0] 离玩家最近：放在第 vis 行，往上依次排
      for (let i = 0; i < vis; i++) this.setRow(vis - i, stage.rows[i]!);
      this.queue = stage.rows.slice(vis);
    } else {
      this.ballCount = 1;
      this.power = 1;
      if (endlessRow) this.setRow(1, endlessRow(1));
    }
  }

  private setRow(r: number, cells: Cell[]) {
    for (let c = 0; c < COLS; c++) {
      const cell = cells[c];
      this.grid[r]![c] = cell
        ? { id: this.nextId++, kind: cell.kind, hp: cell.hp, max: cell.hp }
        : null;
    }
  }

  solidCount() {
    let n = 0;
    for (const row of this.grid) for (const b of row) if (solid(b)) n++;
    return n;
  }
  /** 最低的一块砖在第几行（没有砖返回 -1）。 */
  lowestRow() {
    for (let r = ROWS - 1; r >= 0; r--) if (this.grid[r]!.some(solid)) return r;
    return -1;
  }
  /** 还剩多少行没压下来。 */
  rowsLeft() {
    return this.queue.length;
  }

  shoot(angle: number): boolean {
    if (this.state !== 'aim') return false;
    this.angle = clampAngle(angle);
    this.state = 'fly';
    this.toEmit = this.ballCount;
    this.emitWait = 0;
    this.steps = 0;
    this.landed = false;
    this.gained = 0;
    this.balls = [];
    return true;
  }

  /** 提前收回还在飞的弹珠（回合照常结束）。 */
  recall() {
    if (this.state !== 'fly') return;
    this.toEmit = 0;
    for (const b of this.balls) b.live = false;
  }

  private damage(r: number, c: number, amount: number, ev: Ev[]) {
    const b = this.grid[r]?.[c];
    if (!solid(b)) return;
    b.hp -= amount;
    if (b.hp > 0) {
      ev.push({ t: 'hit', r, c, hp: b.hp });
      return;
    }
    this.grid[r]![c] = null;
    this.broken++;
    this.score += 10;
    ev.push({ t: 'break', r, c, kind: b.kind });
    if (b.kind === 'bomb') {
      ev.push({ t: 'boom', r, c });
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) this.damage(rr, cc, b.max, ev);
        }
    }
  }

  /** 圆心在 (x,y) 的弹珠压到了哪块实心砖。 */
  private overlap(x: number, y: number): [number, number] | null {
    const r0 = Math.max(0, Math.floor(y - R));
    const r1 = Math.min(ROWS - 1, Math.floor(y + R));
    const c0 = Math.max(0, Math.floor(x - R));
    const c1 = Math.min(COLS - 1, Math.floor(x + R));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        if (!solid(this.grid[r]![c])) continue;
        const dx = x - Math.max(c, Math.min(c + 1, x));
        const dy = y - Math.max(r, Math.min(r + 1, y));
        if (dx * dx + dy * dy < R * R) return [r, c];
      }
    return null;
  }

  private touch(ball: Ball, ev: Ev[]) {
    const r = Math.floor(ball.y);
    const c = Math.floor(ball.x);
    const b = this.grid[r]?.[c];
    if (!b || b.kind === 'brick' || b.kind === 'bomb') {
      ball.zap = 0;
      return;
    }
    if (b.kind === 'plus') {
      this.grid[r]![c] = null;
      this.gained++;
      ev.push({ t: 'plus', r, c });
      return;
    }
    if (ball.zap === b.id) return;
    ball.zap = b.id;
    b.touched = true;
    if (b.kind === 'rowz') {
      ev.push({ t: 'zap', r, c, kind: 'rowz' });
      for (let cc = 0; cc < COLS; cc++) this.damage(r, cc, this.power, ev);
    } else if (b.kind === 'colz') {
      ev.push({ t: 'zap', r, c, kind: 'colz' });
      for (let rr = 0; rr < ROWS; rr++) this.damage(rr, c, this.power, ev);
    }
  }

  /** 推进一步（DT 秒）。只在 'fly' 状态下有事发生。 */
  step(): Ev[] {
    const ev: Ev[] = [];
    if (this.state !== 'fly') return ev;
    this.steps++;
    if (this.toEmit > 0 && --this.emitWait <= 0) {
      this.toEmit--;
      this.emitWait = EMIT_STEPS;
      this.balls.push({
        x: this.launchX,
        y: ROWS - R - 0.01,
        vx: Math.cos(this.angle) * SPEED,
        vy: -Math.sin(this.angle) * SPEED,
        live: true,
        zap: 0,
      });
    }
    if (this.steps > TURN_MAX_STEPS) this.recall();

    let flying = 0;
    for (const b of this.balls) {
      if (!b.live) continue;
      let nx = b.x + b.vx * DT;
      if (nx < R) {
        nx = R;
        b.vx = Math.abs(b.vx);
      } else if (nx > COLS - R) {
        nx = COLS - R;
        b.vx = -Math.abs(b.vx);
      }
      const hx = this.overlap(nx, b.y);
      if (hx) {
        this.damage(hx[0], hx[1], this.power, ev);
        b.vx = -b.vx;
        nx = b.x;
      }
      let ny = b.y + b.vy * DT;
      if (ny < R) {
        ny = R;
        b.vy = Math.abs(b.vy);
      }
      const hy = this.overlap(nx, ny);
      if (hy) {
        this.damage(hy[0], hy[1], this.power, ev);
        b.vy = -b.vy;
        ny = b.y;
      }
      b.x = nx;
      b.y = ny;
      if (b.y >= ROWS - R && b.vy > 0) {
        b.live = false;
        const first = !this.landed;
        if (first) {
          this.landed = true;
          this.nextX = Math.max(0.5, Math.min(COLS - 0.5, b.x));
        }
        ev.push({ t: 'land', x: b.x, first });
        continue;
      }
      this.touch(b, ev);
      flying++;
    }
    if (flying === 0 && this.toEmit === 0) this.endTurn(ev);
    return ev;
  }

  private endTurn(ev: Ev[]) {
    this.balls = [];
    this.turn++;
    this.ballCount += this.gained;
    if (this.landed) this.launchX = this.nextX;
    for (const row of this.grid) for (let c = 0; c < COLS; c++) if (row[c]?.touched) row[c] = null;
    ev.push({ t: 'turnEnd' });

    if (this.stage && this.queue.length === 0 && this.solidCount() === 0) {
      this.state = 'won';
      ev.push({ t: 'won' });
      return;
    }
    // 砖墙下压一行，顶上补新的一行
    this.grid.pop();
    this.grid.unshift(new Array<Brick | null>(COLS).fill(null));
    const next = this.stage ? this.queue.shift() : this.endlessRow?.(this.turn + 1);
    if (next) this.setRow(this.stage ? 0 : 1, next);
    if (!this.stage) this.score += 5;
    const last = this.grid[ROWS - 1]!;
    if (last.some(solid)) {
      this.state = 'lost';
      ev.push({ t: 'lost' });
      return;
    }
    last.fill(null); // 掉到发射线上的道具直接没了
    this.state = 'aim';
  }

  /** 复活：清掉最下面 REVIVE_ROWS 行的砖，接着打。 */
  revive(): [number, number][] {
    if (this.state !== 'lost') return [];
    const cleared: [number, number][] = [];
    for (let r = ROWS - 1; r >= ROWS - 1 - REVIVE_ROWS; r--)
      for (let c = 0; c < COLS; c++)
        if (this.grid[r]![c]) {
          this.grid[r]![c] = null;
          cleared.push([r, c]);
        }
    this.revives++;
    this.state = 'aim';
    return cleared;
  }

  /** 补给：这一局多带几颗弹珠。 */
  addBalls(n: number) {
    if (this.state === 'won' || this.state === 'lost') return false;
    this.ballCount += n;
    return true;
  }

  stars(): number {
    if (!this.stage || this.state !== 'won') return 0;
    return this.turn <= this.stage.par ? 3 : this.turn <= this.stage.par + 3 ? 2 : 1;
  }
  finalScore(): number {
    if (!this.stage || this.state !== 'won') return this.score;
    return this.score + Math.max(0, this.stage.par + 6 - this.turn) * 25;
  }

  /** 瞄准线：从发射点出发，画到第一次撞砖（或撞墙 bounces 次）为止的折线。 */
  aimPath(angle: number, bounces = 1): [number, number][] {
    const a = clampAngle(angle);
    let x = this.launchX;
    let y = ROWS - R - 0.01;
    let vx = Math.cos(a) * SPEED;
    let vy = -Math.sin(a) * SPEED;
    const pts: [number, number][] = [[x, y]];
    let left = bounces;
    for (let i = 0; i < 2400; i++) {
      let nx = x + vx * DT;
      let wall = false;
      if (nx < R || nx > COLS - R) {
        nx = Math.max(R, Math.min(COLS - R, nx));
        vx = -vx;
        wall = true;
      }
      let ny = y + vy * DT;
      if (ny < R) {
        ny = R;
        vy = -vy;
        wall = true;
      }
      if (this.overlap(nx, ny) || ny >= ROWS - R) {
        pts.push([nx, ny]);
        return pts;
      }
      x = nx;
      y = ny;
      if (wall) {
        pts.push([x, y]);
        if (left-- <= 0) return pts;
      }
    }
    pts.push([x, y]);
    return pts;
  }

  /** 把这一回合跑完（测试、bot 用）。 */
  runTurn(angle: number): Ev[] {
    const all: Ev[] = [];
    if (!this.shoot(angle)) return all;
    while (this.state === 'fly') for (const e of this.step()) all.push(e);
    return all;
  }

  clone(): Field {
    const c = Object.create(Field.prototype) as Field;
    Object.assign(c, this, {
      grid: this.grid.map((row) => row.map((b) => (b ? { ...b } : null))),
      balls: this.balls.map((b) => ({ ...b })),
      queue: this.queue.slice(),
    });
    return c;
  }
}
