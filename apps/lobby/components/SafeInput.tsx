"use client";
// 非受控输入框：打字过程中绝不把值写回 DOM。
// 受控输入框如果在 onChange 里改写内容（去空格、转大写、截断），会打断手机键盘（Gboard、三星键盘、印地语输入等）
// 正在进行的联想输入，键盘可能重新插入整段文字，看起来就是"按一下出来很多字"。
// 所以这里只把原始文字报给父组件，规范化和长度检查都放到提交时做；也不要给它加 maxLength。
import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "maxLength"> & {
  /** 只在挂载时用一次。要清空或重置内容，换一个 key 让它重新挂载。 */
  initial?: string;
  onText: (raw: string) => void;
};

export function SafeInput({ initial = "", onText, ...rest }: Props) {
  const [first] = useState(initial);
  return <input {...rest} defaultValue={first} onChange={(e) => onText(e.target.value)} />;
}
