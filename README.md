# 梵·醺儿 · Femme Soule

[**进入在线酒馆**](https://helplesspur.github.io/femme-soule-live2d/) · [**下载模型包**](https://github.com/helplesspur/femme-soule-live2d/releases/latest) · [素材授权说明](ASSET-NOTICE.md)

[![梵·醺儿 Live2D 交互展示页](assets/showcase.jpg)](https://helplesspur.github.io/femme-soule-live2d/)

《酒鬼女神的酒诡》同人 Live2D 模型。网页版可试玩 17 个动作、9 种表情、九轴转头与视线跟随。点「播放动作串演」可以连续预览举杯、干杯、猫步、酒桌偷瞄和粉麦等动作。

## 本地运行

下载 GitHub Release 的 ZIP，解压后双击 `启动预览.cmd`，或者运行 `node serve.mjs`。浏览器打开 [本机舞台](http://127.0.0.1:4826/)。只需 Node.js，页面不需要 npm 安装或构建。

完整角色资源位于 `langcore/public/characters/lop-demon-maid/`。其中包括角色部件、rig、动作资源、预览图和独立播放器 `studio.html`。LangCore 适配文件位于 `langcore/src/characters/lop-demon-maid/`，依赖已接入角色动作渲染接口的 [LangCore Live2D Studio](https://github.com/Misakago/langcore-live2d-studio)。Release 中的独立网页播放器可直接使用。

`index.html`、`style.css` 和 `main.js` 定义展示页。运行 `node prepare-model.mjs langcore/public/characters/lop-demon-maid/studio.html` 可重新生成网页舞台。

## 授权

页面和播放器软件代码采用 [AGPL-3.0](LICENSE)。模型与官方素材按[非商业素材说明](ASSET-NOTICE.md)公开分发。酒桌、背景和特殊形态的版权归原权利人。
