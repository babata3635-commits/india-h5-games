# content/i18n（内容组）

多语言文案，每种语言一个文件：`<lang>.json`，扁平的 key → 文案，变量写成 `{name}`。

```json
{ "common.level": "Level {n}" }
```

- `common.*`：所有游戏共用（加载、暂停、复活、结算等），游戏模板直接读取。
- 英文 `en.json` 是基准，其他语言缺的 key 会回退到英文。
- 印地语 `hi.json` 目前是引擎组写的初稿，请内容组校对。
