# Meowa (Beta)

[Meowa](https://meowa.ai/) is a game art studio for pixel and HD sprites,
animations, tilesets, game UI, and audio. This optional OhMyGame plugin creates
a 64×64 pixel character or prop from a text description and returns one
transparent PNG. It requires OhMyGame plugin API **2.30** or newer in the 2.x
series. See the [Meowa game-assets Skill](https://github.com/Meowa-AI/meowa-skills)
for the wider set of game asset tools.

## Connect

1. [Create a Meowa API key](https://meowa.ai/#/api-keys).
2. Add Meowa from **Plugins** and approve access to `api.meowa.ai`. For local
   development, add this folder through **Add plugin → This computer** with
   **Develop** enabled.
3. Enter the key in the plugin settings and enable the plugin for your project.
4. In an **Image** node, choose **Pixel character (64 px)** or **Pixel prop
   (64 px)** under **Meowa**. Describe one subject, such as “a forest ranger
   with a green hood and a wooden bow”.

Generation spends Meowa credits. If OhMyGame closes while waiting, retry the
saved job to resume it. If a submission response was lost, check your Meowa
history before starting a new generation. Stopping locally ends the wait. The
Meowa job may still run and spend credits.

## 连接 Meowa

[Meowa](https://meowa.ai/) 是面向游戏开发者的美术工作室，支持像素和高清素材、
动画、地块、游戏 UI 和音频。此插件在 OhMyGame 中生成一张 64×64 的透明背景
角色或道具 PNG。

1. 登录 Meowa 并[创建 API 密钥](https://meowa.ai/#/api-keys)。
2. 在 OhMyGame 的插件页添加 Meowa，并授权访问 `api.meowa.ai`。本地开发时，
   通过「添加插件 → 此电脑」启用开发模式并选择此目录。
3. 在插件设置填入密钥，并为当前项目启用插件。
4. 在图像节点选择 Meowa 的「像素角色（64 像素）」或「像素道具（64 像素）」。
   输入一个主体的描述，例如「身披绿色斗篷、背着木弓的森林游侠」。

每次生成消耗 Meowa 积分。等待期间关闭 OhMyGame 后，可以重试已保存的任务，
继续查询原结果。若提交结果不明，请先检查 Meowa 的生成历史再新建任务。
在 OhMyGame 停止等待后，Meowa 任务仍可能继续运行并消耗积分。
