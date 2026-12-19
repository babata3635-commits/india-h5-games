/** 列出 bot 打得最吃力的关。 */
import { botCampaign } from '../src/logic/bot';
import { makeStage } from '../src/logic/stage';
const rows = botCampaign(1, 999, 1);
const hard = rows.filter((r) => r.attempts >= 6);
for (const r of hard) {
  const s = makeStage(r.stage);
  console.log(r.stage, r.attempts, r.won, `rows${s.rows.length} balls${s.balls} pow${s.power}`);
  if (!r.won)
    console.log(
      s.rows
        .map((row) =>
          row
            .map((x) =>
              x
                ? x.kind === 'brick'
                  ? String(Math.round((x.hp / (s.balls * s.power)) * 10)).padStart(2)
                  : x.kind.slice(0, 2)
                : ' .',
            )
            .join(' '),
        )
        .join('\n'),
    );
}
const avg = rows.reduce((s, r) => s + r.attempts, 0) / rows.length;
const stars = rows.reduce((s, r) => s + r.stars, 0) / rows.length;
console.log('avg tries', avg.toFixed(2), 'stars', stars.toFixed(2), 'hard', hard.length);
