/** 第二章（第 51 关起）的素材：第 44 关起后台下载，见 _kit/src/tdstage.ts。 */
import image from '../assets/ch2/bagh2.webp?url';
import json from '../assets/ch2/bagh2.json?url';
import bgImage from '../assets/ch2/bg_bagh2.webp?url';
import { makeChapter2 } from '../../_kit/src/tdstage';

export const CH2 = makeChapter2({ atlas: 'bagh2', image, json, bg: 'bg_bagh2', bgImage });
