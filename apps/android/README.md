# SunQQ 安卓 App（Google Play）

用 Trusted Web Activity（TWA）把 https://sunqq.app 包成安卓 App：App 里打开的就是网站本身，
网站更新 App 自动跟着变，不用发新版本。工程由 Bubblewrap（@bubblewrap/core）生成，配置在
`twa-manifest.json`。

- 包名 `app.sunqq`（上传到 Google Play 后不能再改）。
- 启动网址 `https://sunqq.app/?app=android`。网站据此（以及 `android-app://app.sunqq` 来源）识别 App，
  在 App 内隐藏竞猜类游戏，见 `apps/lobby/lib/app-shell.ts`。
- 网站关联文件 `apps/lobby/public/.well-known/assetlinks.json`：里面要有上传密钥的 SHA-256，
  以及 Play Console「应用签名」页的「应用签名密钥」SHA-256，缺了 App 顶部会出现网址栏。

## 构建

需要 JDK 17+ 和 Android SDK（platform 36、build-tools）。

```sh
cd apps/android
export SUNQQ_KEYSTORE=/path/to/upload-key.jks SUNQQ_KEYSTORE_PASSWORD=...
./gradlew bundleRelease assembleRelease
# 产物：app/build/outputs/bundle/release/app-release.aab（上传 Play）
#       app/build/outputs/apk/release/app-release.apk（直接装手机测试）
```

发新版本时把 `app/build.gradle` 里的 versionCode 加 1（`twa-manifest.json` 里的 appVersionCode 同步改）。
