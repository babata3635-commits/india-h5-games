// 100 关版新加的文案放在 games/sadak/i18n（键在 sadak2.* 下），不进共用的 content/i18n（否则会打进每一款游戏的包）。
// 必须在别的模块用 t() 之前登记，所以 main.ts 第一个 import 它。
import { addStrings } from '../../_kit/src/i18n';

addStrings(import.meta.glob('../i18n/*.json', { eager: true, import: 'default' }));
