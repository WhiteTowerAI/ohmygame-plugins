# 《钟楼结界的魔女审判》美术生图与角色配音规范

本画布（`.ohmygame/canvas/boards/witch-trial-media.json`）已预置 **5 张 16:9 哥特悬疑幻想 AVG 场景背景**、**4 张事件与证物特写 CG** 以及 **配乐与角色配音节点**，所有美术与主题曲资产均已绑定至 `assets/bg/*.webp`、`assets/cg/*.webp` 与 `assets/bgm/witch_trial.mp3`。

## 1. 背景与证物 CG 节点映射表（已生效）

左侧的 **风格母版（`bg-courtroom`）** 通过引用连线串联其余 4 张场景与 4 张特写 CG。如需微调任意画面细节，可直接在 OhMyGame **画布（Canvas）** 节点中修改提示词重新生成（或通过 `omg canvas gen <nodeId> --board witch-trial-media`），再导出覆盖对应路径：

| 画布节点 ID | 场景 / 证物用途 | 项目内正式路径 | 剧本调用标识 |
| --- | --- | --- | --- |
| `bg-courtroom` | 魔女审判庭（标题主视觉与第三幕法庭舞台） | `assets/bg/courtroom.webp` | `@bg courtroom` / `titleBackground` |
| `bg-greenhouse` | 月光温室（第一幕爆裂冷开场与现场物证） | `assets/bg/greenhouse.webp` | `@bg greenhouse` |
| `bg-corridor` | 白鸦钟楼回廊（不在场证明核验与停摆雪夜结局） | `assets/bg/corridor.webp` | `@bg corridor` |
| `bg-archive` | 旧书圣堂禁书库（抢夺《白鸦典律残卷》） | `assets/bg/archive.webp` | `@bg archive` |
| `bg-dawn-tower` | 破晓钟塔露台（真结局与普通结局终幕） | `assets/bg/dawn_tower.webp` | `@bg dawn_tower` |
| `cg-hourglass` | 碎裂的星辰沙漏（含外翻断口、绯红荆棘与六角残霜） | `assets/cg/hourglass.webp` | `@cg hourglass` / `@inspect hourglass` |
| `cg-sleeve-grab` | 序章艾玛冰冷指尖攥紧衣袖特写 | `assets/cg/sleeve_grab.webp` | `@inspect sleeve_grab` |
| `cg-silver-watch` | 夜羽定格在 11:54:50 的静默怀表 | `assets/cg/silver_watch.webp` | `@inspect silver_watch` / `img=silver_watch` |
| `cg-burnt-pact` | 禁书库抢下的焦黑《白鸦典律残卷》 | `assets/cg/burnt_pact.webp` | `@inspect burnt_pact` / `img=burnt_pact` |

### 构图与立绘叠放规范

- 四位主角全部采用 `1536×3072` 无切边全身动态模型（`f05`～`f08`），支持 `fit=whole`（全身）、`fit=knee`（七分身群像）与 `fit=frame`（法庭特写）。
- 背景均遵循 **平视镜头（eye-level）、前景留出深色反光石砖站位区、严禁出现背景人物（no humans）**，保证全身与七分身立绘自然融入空间。

## 2. 角色说话、口型同步与语音节点说明

引擎内置 **双模式智能口型系统**：

1. **无配音时（默认即刻生效）**：角色台词逐字输出期间，引擎按音节节律与元音变化实时驱动 `mouthOpen` 与 `vowel` 口型张合，并在标点符号与 `[wait=...]` 停顿处自然闭嘴。
2. **挂载真实配音时（自动无缝接管）**：在画布右侧语音节点生成音频（或执行 `omg gen audio "<台词>" --speech --save-as assets/voice/<语音ID>.mp3`），并在 `.gal` 台词行标注 `voice=<语音ID>`，播放时会自动切换为基于真实音频频谱（FFT）的精准对口型：

```text
艾玛[sad, voice=emma_confession]: 没错，是我干的……因为零点第一个变成空白人偶的人，就是你啊！
莉莉丝[angry, voice=lilith_rebuttal]: 闭嘴，蠢货！本小姐要是真凶，会把荆棘留在现场当签名吗？
夜羽[neutral, voice=yoha_alibi]: 不必再查了。十一点五十五分，砸碎星辰沙漏的人是我。
米拉[angry, voice=mira_panic]: 抹、抹消全部记忆？！凶手肯定就是莉莉丝啊！
```
