/** 找出 bot 打得最吃力的关，看它们长什么样。 */
import { botCampaign, botPlay } from '../src/logic/bot';
import { makeStage } from '../src/logic/stage';
const rows = botCampaign(Number(process.argv[2] ?? 999));
for (const r of rows.filter((x) => x.attempts >= 10)) {
  const s = makeStage(r.stage);
  const why: Record<string, number> = {};
  for (let a = 1; a <= 20; a++)
    why[botPlay(r.stage, a).state] = (why[botPlay(r.stage, a).state] ?? 0) + 1;
  console.log(
    r.stage,
    r.attempts,
    `size${s.size} stones[${s.stones}] ice[${s.ice}] spawn[${s.spawn}] moves${s.moves}`,
    JSON.stringify(s.goals),
    JSON.stringify(why),
  );
}
