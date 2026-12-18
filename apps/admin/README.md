# apps/admin（架构组）

阳光运营后台：一个静态单页应用（Vite + React），直接调用 sun-api 的 `/v1/admin/*` 接口。

- **看板**：每日兑换量/消耗量、按游戏和道具的消耗分布、玩家余额总量、Key 兑换进度
- **Key 批次**：批量生成并导出 CSV（给 Dramapx 发放用）、查单个 Key、作废批次
- **用户与流水**：按用户 ID 查余额和流水、人工调账、封禁
- **价格**：全局默认价格和每个游戏自己的价格（可按关卡），保存后立即生效

## 本地运行

```bash
pnpm --filter @khelo/sun-api dev      # 先起服务（见 services/sun-api/README.md）
pnpm --filter @khelo/admin dev        # http://localhost:5175
```

登录页填服务地址和管理员 token（本地是 `.dev.vars` 里的 `ADMIN_TOKEN`）。token 只保存在当前标签页（sessionStorage）。

## 部署

`pnpm --filter @khelo/admin build` 生成 `dist/`，可以放到任意静态托管（例如单独一个 Cloudflare Pages 项目）。
把后台的地址加进 sun-api 的 `ALLOWED_ORIGINS`。可以用环境变量 `VITE_SUN_API` 预填服务地址。

后台页面本身不含任何密钥，安全靠管理员 token；建议再用 Cloudflare Access 把后台地址限制为只有运营人员能打开。
