# 目录与边界

| 路径 | 职责 |
| --- | --- |
| `index.html`、`editor.html`、`player.html` | 网页多入口 |
| `src/app/` | 首页、路由、主打作品开关，离线单文件入口 |
| `src/assets/` | 工具自身的通用矢量风景。没有作者的剧情素材库 |
| `src/editor/` | 编辑器、撤销历史、浏览器存储、导入、素材压缩 |
| `src/editor/components/` | 事件表单、人物、条件与效果、开始配置、试演、质检和分享 |
| `src/editor/canvas/` | 剧情画布、布局与拖动、精确连线编辑、巡检、小地图和收尾 |
| `src/player/portable/` | 网页与独立播放器共用的剧情界面、进度回放、角色出场和作品配乐 |
| `src/instance/`、`src/platform/` | 作品模板、存储约定、导航、端口与可选的站点同步适配 |
| `src/editor/cloud/client.ts`、`server/schema.sql` | 选配同步的通用协议与空库结构，见[自建同步](self-host.md) |
| `src/core/` | 无界面的内容类型、事件调度、条件、效果、战斗、随机数、文本和质检 |
| `src/content/` | 空白作品、v1 校验、只读预览、玩家版字段筛选与 HTML 包装 |
| `src/cli/`、`scripts/` | 本地模拟、构建离线工作台或玩家版、可选同步入口 |
| `src/sync/`、`src/editor/sync/`、`server/` | 可选同步协议、客户端和局域网服务 |
| `tests/` | 模拟、可视化编辑、存储、导出与同步测试。合成素材仅供测试 |
| `docs/` | 维护和验收说明 |

## 内容包约定

- 以 `src/core/types.ts` 的 `ContentPack` 为准，沿用 schemaVersion 1。作品的 packId 用于区分本地状态；发布另一个独立作品时应使用独立编号。
- 事件跳转来自选项效果、条件分支、战斗胜败、共同后续或结局。画布位置不决定执行次序。巡检跨线分析显式连接，不求解全部属性、概率与条件，所以回环也可能是有意设计。
- 画布排版按作品和剧情线保存在本机，不写入备份。人物的 portrait、entrance、entranceStyle、entranceMs 控制立绘、首次结识开关、落花/淡入/静态样式与毫秒数。界面可选 2、4.2、6.5 和 9 秒。无图时回退到姓名印。
- presentation 可包含 intro、cover、theme 和 tracks。封面与立绘只接收 PNG、JPEG、WebP；配乐接受 MP3、OGG、WAV、MP4 音频，单首至多 768 KB，总量约 1 MB。均以内嵌数据保存，不支持直接引用网络媒体。配乐支持署名、分组、音量和连播。
- rules.combat 按体质、内力、攻击的顺序映射三个属性编号。rules.decayAttr 可指定按年递减的属性，空字符串表示关闭；没有这两个字段时沿用旧版默认值。
- 新增字段时，依次修改类型、结构校验、编辑器、运行时、玩家版白名单和往返测试。未知扩展可保留在备份中，但不会自动进入玩家版。

## 主打作品日后怎样上线

当前 `src/app/featured.ts` 的 featured 为 null，首页仅显示「暂未上线」。不会扫描磁盘或使用浏览器里的稿件。以后经过作者审阅、确定可公开后：

1. 从编辑器导出玩家版 JSON，检查人物、记忆、全部结局、媒体和署名。请勿导入作者备份或直接链接私人创作目录。
2. 把这份经过授权的 JSON 单独放在公开工程内，如 `src/published/story.json`，在 featured.ts 显式导入它，用 `parsePack(JSON.stringify(data))` 验证，将 featured 设为 `{ title, description, pack }`。
3. 重新构建并在空浏览器确认「开始游玩」进入该作品，「导入游玩」「自己创作」仍相互独立。公开后的 JSON 和构建文件都包含可阅读的剧情，需要作为独立作品管理。

这一步只决定构建包含什么，不会自动上传或部署。若以后不再展示作品，除了关闭入口，也要从公开源码和产物中移除相应文件并复查历史。
