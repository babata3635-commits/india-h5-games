# 大厅背景音乐

`lobby.ogg` / `lobby.mp3`：42 秒无缝循环，92 BPM，拨弦旋律 + tanpura 式持续音 + 轻 tabla。建议音量 0.3，用户首次点击后再播放（浏览器自动播放限制），并跟随大厅的静音开关。
游戏内音乐在各游戏 `assets/audio/music.*`，由 `games/_kit` 的 `Sfx.music()` 自动循环播放。
重新生成：`python3 content/art/pipeline/music.py .`
