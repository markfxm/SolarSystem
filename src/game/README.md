# 行星地表游戏

太阳系视图用 `src/planets/` 绘制天体。玩家着陆后，`createSurfaceGame(renderer, world, options)` 创建独立的地表场景。「任务」面板列出[世界注册表](worlds/index.js)中的天体，对应的行星详情和地标面板会显示着陆按钮。

| 目录 | 职责 |
| --- | --- |
| `core/` | 输入、玩家碰撞、地理坐标、探索路径和调查任务 |
| `combat/` | 玩家生命与护甲、扫描、PR-7、射击判定和碎块 |
| `vehicles/` | NOMAD 模型、驾驶与上下车 |
| `graphics/` | 可复用的程序化几何体和纹理 |
| `ui/` | 将游戏状态同步到 Vue，绘制模式选择、HUD 和小地图 |
| `worlds/<id>/` | 该天体的参数、地形、着陆点、任务内容与敌人 |

## 接入新的星球

1. 在 `worlds/<id>/index.js` 定义世界。参照 [火星配置](worlds/mars/index.js) 提供与太阳系一致的天体 ID、半径（米）、参考经纬度、重力加速度、地块边长、出生偏移、补给半径、温度、过渡背景色和模式图片。
2. 实现下表中的四个函数。通用模块通过传入的 `world` 调用它们，新增星球无需在通用模块里按名称分支。
3. 参照[火星文案](worlds/mars/messages.ts)，在世界目录下提供中英文任务介绍、进出地表提示、敌人和生存模式文案，由 `src/utils/i18n.ts` 合并到对应的天体 ID。通用操作提示集中在 [messages.ts](messages.ts)。图片路径由世界指定，火星图片在 `public/mars/`。
4. 在 [worlds/index.js](worlds/index.js) 导入世界并加入 `gameWorlds`。轨道模型由 `src/planets/registry.js` 管理。

| 函数 | 返回值和约定 |
| --- | --- |
| `createTerrain` | 提供全局坐标高度采样 `getHeight`、贴合渲染网格的 `getMeshHeight`、共享的 `rockMaterial`，以及 `update`、`shiftOrigin`、`teleport`、`dispose` |
| `createExpedition` | 在场景中放置相机、扫描仪、载具和地标，返回 `scanner`、`rover`、`signals`、`baseTarget` 及更新、平移和释放方法 |
| `createMissions` | 用地标和基地的全局位置生成至少一条任务。可用 `createSurveyMissions` 复用扫描和交付流程 |
| `createEnemy` | 生存模式调用。返回敌人根节点 `root`、生命、状态、提示以及受伤、更新、平移、释放方法。通过 `onDamage` 结算玩家受伤 |

地表以米为单位，X 正向朝东，Z 负向朝北。任务和存档使用全局坐标，渲染物体和碰撞体使用相对 `origin` 的局部坐标。切换局部原点时，世界只平移自己的物体，游戏会话负责平移碰撞体。每个天体使用独立的 `<id>_exploration_path` 存档键。

[跨星球测试](../tests/surfaceGame.test.js) 用一块平地和一个静止目标演示最小可运行的游戏逻辑。该世界只用于测试，未注册到玩家界面。运行 `npm test` 和 `npm run build` 可检查接入结果。
