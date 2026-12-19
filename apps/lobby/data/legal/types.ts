// 法律页面的数据结构：每种语言一份，正文按章节组织。
// 段落是字符串；列表写成 { ul: [...] }。正文里可以用 **加粗** 和 {{占位符}}。

export type LegalBlock = string | { ul: string[] };

export type LegalSection = {
  /** 锚点 id，各语言相同，方便从别处链接到某一节（如 /terms#refunds） */
  id: string;
  title: string;
  body: LegalBlock[];
};

export type LegalDoc = {
  title: string;
  /** 标题下的一句话说明 */
  intro: string;
  sections: LegalSection[];
};
