import Phaser from 'phaser';

/**
 * 修 Phaser 3.90 的一个画面错误：一帧里顶点太多、这一批刚好在九宫格面板中间装满时，
 * NineSliceWebGLRenderer 换批后写入位置错开一格（vertexOffset 应为 -1，写成了 0），面板会缺半块或整块。
 * 画之前先看剩余位置，不够就提前换批，永远不走到那段代码。升级 Phaser 后可删。
 */
type Pipe = { vertexAvailable(): number; flush(): unknown };
type Render = (r: unknown, src: Phaser.GameObjects.NineSlice, cam: unknown, m: unknown) => void;

const proto = Phaser.GameObjects.NineSlice.prototype as unknown as {
  renderWebGL: Render;
  k24fixed?: boolean;
};
if (!proto.k24fixed) {
  const draw = proto.renderWebGL;
  proto.k24fixed = true;
  proto.renderWebGL = function (r, src, cam, m) {
    const pipe = src.pipeline as unknown as Pipe | null;
    if (pipe && pipe.vertexAvailable() < src.vertices.length) pipe.flush();
    draw.call(this, r, src, cam, m);
  };
}
