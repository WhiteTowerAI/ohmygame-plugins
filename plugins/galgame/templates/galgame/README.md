# 钟楼结界的魔女审判（Witch Trial Demo）

灵感源自高口碑哥特悬疑推理视觉小说《魔法少女的魔女审判》的完整多结局 Galgame 示例工程。玩家扮演白鸦钟楼的「记录官」希罗，在距离午夜零点仅剩五分钟的生死倒计时中，通过**两轮极限现场搜证**与**三轮高密度法庭辩驳**，揭开四位魔法少女彼此掩护的共犯真相。

## 本示例亮点

- **商业级哥特幻想全套场景与证物 CG（`.webp`）**：内置 5 张统一画风的 16:9 紫罗兰哥特幻想场景（`courtroom`、`greenhouse`、`corridor`、`archive`、`dawn_tower`）与 4 张事件/证物特写 CG（`hourglass`、`sleeve_grab`、`silver_watch`、`burnt_pact`），全部预绑定至 OhMyGame 画布（`.ohmygame/canvas/`），支持随时二次迭代。
- **无切边全身动态立绘（`f05`～`f08`）**：四位主角全部采用 `1536×3072` 完整边缘全身模型，支持 `fit=whole`（全身景别）、`fit=knee`（法庭群像）与 `fit=frame`（质询特写）无缝切换，长发与饰品绝不裁边。
- **双模式智能对口型与哥特配乐**：
  - 内置 3 首循环氛围 BGM（`clocktower_box.mp3`、`witch_trial.mp3`、`dawn_break.mp3`）与怀表秒针环境音（`ticking.mp3`）。
  - 台词打字期间自动按音节与元音驱动角色实时张嘴说话，遇到标点与 `[wait=...]` 停顿自然闭嘴；当台词绑定 `voice=<id>` 真实配音（`assets/voice/<id>.mp3`）时，自动无缝切换为真实音频频谱（FFT）精准口型。
- **黄金 15 秒开场与五重结局**：开场即圣物爆裂与零点抹消倒计时，搜证只抛悬念不剧透，在法庭三连反转中通向 **5 个结局**（真结局、羁绊结局、苦涩结局、坏结局、普通结局）。

## 目录结构

- `game.json`：标题、初始证据/信任变量、标题配乐与剧本列表
- `characters.json`：角色名、代表色、全身 `.livliv` 模型与默认景别配置
- `theme.css`：黑曜石深紫与玫瑰金哥特审判庭 UI 主题
- `docs/art-and-voice-guide.md`：背景生图风格母版映射与角色配音替换指南
- `.ohmygame/canvas/`：已绑定全部场景、证物 CG 与配音节点的 OhMyGame 画布工作台（`witch-trial-media`）
- `story/prologue.gal`：第一幕（圣物爆裂冷开场与零点倒计时宣告）
- `story/investigation.gal`：第二幕（三选二限时现场勘验与热点搜证）
- `story/trial.gal`：第三幕（三轮魔法伪证击破与多景别交锋）
- `story/endings.gal`：第四幕（五重分支结局）

## 校验与自动试玩

```bash
omg galgame check
omg play
```

（独立运行时也可执行 `node engine/check.mjs`。）
