// 本游戏的怪、Boss、道具、陷阱文案单独放在 games/<slug>/i18n，不进共用的 content/i18n。
// main.ts 第一个 import 本文件，保证其他模块用到 t() 之前文案已登记。
import { addStrings } from '../../_kit/src/i18n';

addStrings(import.meta.glob('../i18n/*.json', { eager: true, import: 'default' }));
