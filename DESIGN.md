# WAink 扫车 App — 设计方案 v0.3

> v0.3：加入二手车价格工具（MarketCheck，见 7.5），卡片显示真实市场价；记录车身包裹特效；去掉实时识别。

> v0.2：加入多厂商（Anthropic / OpenAI / Gemini / DeepSeek）、API Key 入口、模型切换与弃用模型自动下线。

> 自用的 GTA6 风格 WAiNK 扫车 app。拍一辆真车 → AI 识别 → 弹出游戏风格的车辆卡片 → 收进图鉴。
> 状态：M1–M6 都已写完；M4–M6 待真机验证，OpenAI / Gemini / DeepSeek 还没用真实 Key 调用过。价格工具暂时不填 Key，用 AI 估价，入口保留。日期：2026-12-20

---

## 1. 目标与范围

**MVP 要做的**
- 相机取景扫车，带扫描动画和震动反馈
- AI 识别车型（品牌 / 型号 / 年代 / 车身类型 / 颜色）
- 生成 WAiNK 风格的车辆卡片（二手车市场价、安保、追踪器等字段）
- 图鉴：扫过的车按车型去重收集，显示进度和稀有度
- 全部数据存在手机本地

**MVP 不做的**
- 账号、云同步、好友排行
- 地图 / 扫车地点记录（预留字段，后续再做）
- 上架应用商店（自用，用 Expo Go 或开发版安装）

---

## 2. 技术栈

| 部分 | 选型 | 说明 |
|---|---|---|
| 框架 | **Expo（React Native）+ TypeScript** | 一套代码，Android / iOS 都能跑；Windows 上开发，手机装 Expo Go 扫码预览 |
| 路由 | expo-router | 文件路由，Tab + Modal |
| 相机 | expo-camera | 取景 + 拍照 |
| 图片处理 | expo-image-manipulator | 拍完压缩到长边 1024px、JPEG 0.7，省流量省钱 |
| 动画 | react-native-reanimated | 扫描线、卡片翻出、数字滚动 |
| 音效 | expo-audio | 扫描 / 识别成功 / 失败，由 `scripts/make-sounds.mjs` 合成；手机静音时不出声，不打断音乐 |
| 震动 | expo-haptics | 扫描开始 / 识别成功 / 失败 |
| 分享文件 | expo-sharing | 导出图鉴 |
| 本地数据库 | expo-sqlite | 图鉴记录 |
| 照片存储 | expo-file-system | 存在 app 私有目录 |
| 密钥存储 | expo-secure-store | 每家厂商一个 API Key，分开存 |
| AI 识别 | 多厂商适配层：Anthropic / OpenAI / Google Gemini / DeepSeek | 见第 7 节 |
| 二手车价格 | MarketCheck API | 汇总加拿大 / 美国车商在售车源，见 7.5 |
| 数据校验 | zod | 不管哪家模型返回，都按同一个 schema 校验 |

**为什么不用后端**：自用，API Key 只在自己手机上，在设置页填入、存进 SecureStore。省掉服务器。以后要给朋友用再加一个代理层（比如 Cloudflare Worker）把 Key 藏起来。

---

## 3. 核心流程

```
打开 App ──▶ 扫描页（相机取景，中间有瞄准框）
              │
              │ 按住扫描键对准，松开
              ▼
          拍照 + 压缩 ──▶ 播放扫描动画（扫描线 + "SCANNING..."）
              │
              ▼
          调用 Claude 识别（约 3–8 秒）
              │
      ┌───────┼──────────────┐
      ▼       ▼              ▼
   不是车   识别成功       置信度低
   提示重拍    │          卡片上标 "UNVERIFIED"，可手动改车型
              ▼
          弹出车辆卡片（从底部滑出，数字滚动）
              │
      ┌───────┴────────┐
      ▼                ▼
   新车型           已收集过
   "NEW!" 标签       显示 "已收集 ×N"，更新最近一次照片
              │
              ▼
          写入图鉴（SQLite + 照片文件）
```

---

## 4. 页面设计

底部 3 个 Tab：**扫描 / 图鉴 / 设置**。

### 4.1 扫描页（默认首页）
- 全屏相机画面
- 中间四角瞄准框轻微呼吸，下面写着 "WAiNK it"
- 变焦：双指捏合，或用画面底部的滑杆和加减号。相机接口不提供最大倍数，所以不显示"几倍"；换算规则在 `src/scan/zoom.ts`
- 顶部：WAink logo + 今日扫描数
- 底部：大圆形扫描按钮（按住对准车，瞄准框收紧变洋红，松开拍照；短按只提示用法）、左下角最近一张缩略图（点进去看卡片）
- 按住时像压弹簧：按钮和瞄准框越收越紧，震动越来越密、越来越重，约 1 秒压到底后微颤；松手弹回并重震一下，不必等压到底
- 扫描中：蓝 → 紫 → 粉渐变的扫描线从上往下扫过画面，"SCANNING..."文字闪烁，按钮变成进度环
- 识别成功：淡粉 / 淡紫 / 淡青的细边包住车身，一道很淡的波浪从车中心扩散到轮廓后消失，只在车身内部出现一次
- 画面下方先显示车型和价格（查价时显示"查价中…"），点"查看车辆卡片"打开完整卡片，这样不会挡住特效
- 扫描中再按一次按钮是取消（前 1.2 秒内不算，防误触）；结果会丢弃，但请求可能已经计费
- 识别失败后可以"用这张再试"，不用重新拍
- 试过在手机上实时识别并包裹车身，轮廓不准、速度慢，已去掉

### 4.2 车辆卡片（Modal，从底部滑出）
```
┌──────────────────────────────┐
│  [车辆照片]                    │
│                    ★ RARE     │
├──────────────────────────────┤
│  PORSCHE 911 CARRERA          │
│  2019–2024 · Coupe · 白色     │
├──────────────────────────────┤
│  ACCESS      LOCKED           │
│  SECURITY    ■■■■□  ADVANCED  │
│  TRACKER     DETECTED         │
│  SELL VALUE  C$61,900         │
│  REGISTER    C$2,480          │
│  RANGE  C$54,800 – C$72,500   │
│  加拿大车商在售 128 辆的中位数  │
│  [车源 1] [车源 2] [车源 3]     │
├──────────────────────────────┤
│  速度 ■■■■■□  加速 ■■■■■■     │
│  操控 ■■■■■□  刹车 ■■■■□□     │
├──────────────────────────────┤
│           [ 关闭 ]            │
└──────────────────────────────┘
```
- 首次收集：照片左上角有 "NEW!" 小标签，没有额外的动画和音效
- 数值从 0 滚动到目标值（0.6 秒）
- 价格下面写明来源：市场价标地区、车源数量和查询日期；没有市场价时标"AI 估价"和原因
- 最多列 3 条在售车源（标题、里程、城市、价格），点开跳到车商网页
- 实际排版里价格区放在 ACCESS 上面；扫描成功后自动存进图鉴，不需要手动保存

**手动改车型**：扫描结果上的"车型不对？"（置信度低于 0.5 时标黄）或详情页右上角的铅笔。填品牌和型号后，AI 拿同一张照片、以用户填的车型为准重新填年份、估价和性能，再重新查价。AI 用不了时可以"只改名称"：年份清空，估价和性能保留原来的。只改这一次扫描，车会移到新车型下。

### 4.3 图鉴页
- 顶部：已收集款数与稀有度分布（普通 / 少见 / 稀有 / 史诗 / 传说），点某一档就按它筛选
- 筛选：品牌、车身类型、稀有度；排序：最近扫描 / 估价 / 稀有度
- 网格展示（2 列），每格：照片缩略图 + 车型名 + 稀有度色条
- 点进去 = 车辆详情页（大卡片 + 历次扫描照片，点照片切换到那一次 + 首次扫描时间），可以删除这款车

### 4.4 设置页

**① 识别引擎**（最上面）
```
┌──────────────────────────────────┐
│ 识别引擎                          │
│ [Anthropic][OpenAI][Gemini][DeepSeek]  ← 厂商切换（没填 Key 的置灰）
│                                  │
│ 模型                         ⟳ 刷新│
│ ● claude-opus-5-5             推荐│
│ ○ claude-sonnet-5-5              │
│ ○ xxx-new-model  不确定能不能看图   │
│ ○ xxx-old-model   ⚠ 2027-03-01 停用│
│ 列表更新于 2026年12月20日 23:14     │
└──────────────────────────────────┘
```
- 厂商切换：分段按钮，没配置 Key 的厂商点了会弹出 Key 输入框
- 模型列表：动态拉取（见 7.4），只显示能看图或不确定的，带标签：推荐 / 不确定能不能看图 / ⚠ 即将停用（带日期）。超过 6 个先收起
- 已停用（retired）的模型**不显示**；即将停用的显示但标黄，并提示"建议换成 xxx"

**② API Keys**
```
Anthropic   sk-ant-••••••••3f2a   [测试] [删除]
OpenAI      未设置                 [添加]
Gemini      AIza••••••••Q9c       [测试] [删除]
DeepSeek    未设置                 [添加]
```
- 点"添加"弹出输入框，支持粘贴；保存后只显示首尾几位
- "测试"= 拉一次该厂商的模型列表，成功显示 ✓ 和可用视觉模型数量，失败显示原因（Key 无效 / 网络不通 / 额度不足）
- **自定义 Base URL**（走代理或中转）还没做，需要时再加

**③ 二手车价格**
- MarketCheck Key 的添加 / 测试 / 删除，和注册入口
- 价格地区：加拿大（CAD，默认）/ 美国（USD）

**④ 音效和震动**：两个开关，默认都开

**⑤ 图鉴数据**
- 导出：一个带照片的网页文件，每款车一张，通过系统分享面板保存或发送。只能看，不能导回 app
- 清空：确认后删除全部扫描记录和照片，不能恢复

---

## 5. 视觉风格

配色取自 app 图标（六瓣白花，底色从左上的蓝过渡到左下的紫、右下的粉）。界面不用绿色。颜色都定义在 `src/theme.ts`。

| 项目 | 规范 |
|---|---|
| 背景 | 深靛蓝 `#12102A`，四角透出图标的蓝、紫、粉；卡片 `#1D1A3D` |
| 主色 | 洋红 `#E0409A`（按钮、选中状态） |
| 辅色 | 天蓝 `#4BBDE4`（瞄准框、价格、成功），淡紫 `#AE92F9` |
| 扫描按钮、扫描线 | 图标渐变：蓝 → 紫 → 粉 |
| 字体 | 标题用窄体粗字（如 Oswald / Bebas Neue），字段名全大写、加字距；数字用等宽字体 |
| 稀有度颜色 | 普通 灰 `#A9A6C0` · 少见 天蓝 `#4BBDE4` · 稀有 蓝 `#6C86FF` · 史诗 紫 `#B884FF` · 传说 粉 `#FF5F96` |
| 动效 | 卡片弹簧滑出；扫描按钮弹簧回弹；扫描线循环 |
| 震动 | 按住时逐级加重，松手 rigid，识别成功 success，没扫到车 warning，失败 error |

---

## 6. 卡片字段规则

现实里查不到一辆车有没有锁、有没有装追踪器，所以这些字段做成 **"按车型推断 + 稳定随机"** 的趣味值：同一型号每次扫出来数值一致，看起来很真实。

| 字段 | 来源 | 规则 |
|---|---|---|
| 品牌 / 型号 / 代际 / 车身 / 颜色 | AI 识别 | 直接来自返回结果 |
| SELL VALUE（市场价） | 价格工具 | 同车型同代在售二手车要价的中位数；查不到时用 AI 估价（美元）并标明 |
| RANGE（价格区间） | 价格工具 | 在售要价的 25%–75% 分位 |
| COST TO REGISTER（上牌费） | 计算 | 价格 × 4%，取整到 10，币种跟随价格 |
| SECURITY（安保等级 1–5） | AI 推断 | 根据品牌定位和原厂防盗配置估计：经济车 1–2，主流 2–3，豪华 4，超跑 5 |
| TRACKER（追踪器） | 计算 | 安保 ≥ 4 时显示 DETECTED，否则按车型哈希值有 20% 概率出现 |
| ACCESS（车门状态） | 随机 | 每次扫描随机：LOCKED 85% / UNLOCKED 15%，纯氛围 |
| 性能条（速度 / 加速 / 操控 / 刹车） | AI 推断 | 1–10 分，按该车型真实性能相对打分 |
| 稀有度 | 计算 | 按价格折成美元分档（加元用固定比例 0.72，只影响分档）：<$15k 普通 · <$40k 少见 · <$90k 稀有 · <$250k 史诗 · ≥$250k 传说；另外 AI 标记为"经典车 / 限量车"的自动升一档 |

"稳定随机" = 用 `品牌+型号` 做哈希当随机种子，保证同一车型结果一致。

---

## 7. AI 识别（多厂商）

### 7.1 适配层设计
所有厂商实现同一个接口，app 其他部分只认这个接口，不关心背后是哪家：

```ts
type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'deepseek';

interface VisionProvider {
  /** 这个 Key 现在能用的对话模型，已去掉语音、画图等用途不对的 */
  listModels(apiKey: string): Promise<RemoteModel[]>;
  /** 识别一张图。返回的坐标已换算成这张图的像素 */
  recognize(apiKey: string, model: string, image: InputImage): Promise<RawRecognition>;
}
```

| 厂商 | 调用方式 | 怎么保证返回固定 JSON | 坐标 |
|---|---|---|---|
| Anthropic | `@anthropic-ai/sdk` | 结构化输出 `output_config.format`；支持的模型开 `fallbacks: "default"` | 像素 |
| OpenAI | REST，Responses API | `text.format` JSON Schema 严格模式 | 像素 |
| Google Gemini | REST，Interactions API（`store: false`，不在 Google 保存请求） | `response_format` 带 schema | 0–1000，换算成像素 |
| DeepSeek | REST，`/chat/completions` | JSON 模式，schema 写进提示词 | 0–1000，换算成像素 |

- 后三家直接用 `fetch` 调 REST：只用到两个接口，不值得多打包三个 SDK
- 不管哪家返回，最后都过一遍 **zod 校验**；校验不通过自动重试 1 次，再失败就提示"识别结果格式异常"
- 统一超时 60 秒，网络错误重试 1 次；错误提示里不会出现 Key
- 提示词四家共用一份（`src/ai/schema.ts` 的 `buildPrompt`），只有坐标说明按厂商不同
- **DeepSeek 注意**：只有 `deepseek-flash` 能看图，`deepseek-v4-pro` 不能，不会出现在列表里

**默认值**：首次使用默认 Anthropic `claude-opus-5-5`。每家另有一个"推荐模型"（来自模型清单，见 7.4），切换厂商时自动选中该厂商的推荐模型；用户手动选过的会记住。

### 7.2 返回 JSON 结构
```json
{
  "is_vehicle": true,
  "confidence": 0.86,
  "make": "Porsche",
  "model": "911 Carrera",
  "generation": "992",
  "year_range": "2019–2024",
  "listing_make": "Porsche",
  "listing_model": "911",
  "year_min": 2019,
  "year_max": 2024,
  "body_type": "coupe",
  "color": "white",
  "estimated_value_usd": 68500,
  "security_level": 4,
  "performance": { "speed": 9, "acceleration": 9, "handling": 9, "braking": 8 },
  "is_classic_or_limited": false,
  "note": "如果画面里有多辆车，只描述最居中最大的那辆"
}
```
- `listing_make` / `listing_model` / `year_min` / `year_max` 专门给价格工具用：二手车网站上的车系名，不带配置（"3 Series" 而不是 "330i"）
- `is_vehicle = false` → 提示"没扫到车辆，请对准车再试"
- `confidence < 0.5` → 卡片标 UNVERIFIED，允许手动修改车型
- 画面里多辆车 → 只识别最居中、最大的那辆（写在提示词里）

### 7.3 成本估算
- 每次扫描：图片约 1,000 token + 提示词约 500 token 输入，输出约 300 token
- Anthropic `claude-opus-5-5` 单次约 $0.02–0.04；小模型（Haiku / Flash 类）通常便宜一个数量级
- 设置页模型旁边可显示"约 $x / 次"（价格写在模型清单里，可选）

### 7.4 模型管理：切换 + 自动去掉弃用模型

**原则：不在代码里写死模型列表。** 模型列表由三层合并得到：

```
① 厂商实时列表（listModels）      → 这个 Key 现在能调用哪些模型
② 模型清单 models.json            → 哪些能看图、哪个推荐、是否弃用 / 停用日期 / 替代型号
③ 本地黑名单                       → 实际调用时报"模型不存在 / 已停用"的，自动记下
                    ↓ 合并
   设置页显示的模型 = ① 中存在  且  ② 不是 retired  且  不在 ③ 中
```

**② 模型清单 `models.json`**
```json
{
  "version": "2026-12-20",
  "recommended": {
    "anthropic": ["claude-opus-5-5", "claude-sonnet-5-5"]
  },
  "models": [
    {
      "provider": "gemini",
      "id": "some-old-model",
      "vision": true,
      "status": "deprecated",
      "shutdownDate": "2027-03-01",
      "replacement": "some-new-model"
    }
  ]
}
```
- `recommended`：每家按顺序排，第一个是默认；前面的用不了就试下一个
- `status`：`active` 正常 / `deprecated` 即将停用（显示黄色警告和日期）/ `retired` 已停用（不显示）
- app 里**内置一份**（`src/ai/models.json`），刷新时从 GitHub 仓库 main 分支拉同一个文件，拉不到就用已有的
- 更新方式：看到哪家宣布弃用，改 `models.json`、把 `version` 改成当天日期并推送，手机在 24 小时内的下次刷新时生效，不用重新打包
- 能从接口拿到的不写进清单：Anthropic 接口给看图能力和停用日期，OpenAI 给停用日期，DeepSeek 给看图能力。Gemini 两样都不给，全靠清单
- 实时列表里有、清单里没有的新模型：显示出来但标"不确定能不能看图"，用户可以试；识别成功一次后本地标记为可用

**刷新时机**
- app 启动时（距离上次超过 24 小时）
- 设置页手动点 ⟳
- 切换厂商时（距离上次超过 24 小时）

**运行时兜底**
- 调用报"模型不存在 / 已下线"（404、`model_not_found` 一类）→ 把该模型加进本地黑名单 → 自动切到清单里的 `replacement` 或该厂商推荐模型 → 自动重扫一次，结果下方提示"xxx 已不可用，换成 yyy"。只换一次，还不行就报错。手动刷新列表会清空黑名单
- 当前选中的模型变成 `deprecated` → 下次扫描时提示一次，建议切换，不强制
- 当前选中的模型变成 `retired` 或从实时列表消失 → 自动切换并提示

**官方弃用信息来源**（更新 `models.json` 时查）
- Anthropic：docs 里的 Model deprecations 页
- OpenAI：platform 文档的 Deprecations 页
- Gemini：ai.google.dev/gemini-api/docs/deprecations
- DeepSeek：api-docs.deepseek.com 的 News / 模型列表

### 7.5 二手车价格工具

**数据来源：MarketCheck API**（`GET /v2/search/car/active`）。它每天汇总加拿大和美国车商网站上的在售车源。

| 方案 | 结论 |
|---|---|
| **MarketCheck** | 采用。覆盖加拿大和美国，一次请求直接返回中位数、分位数和车源链接；免费版每月 500 次；手机可直接调用 |
| Auto.dev | 官网只写美国车商，没找到覆盖加拿大的说明 |
| 直接抓 AutoTrader 等网站 | 不做。没有找到公开接口，抓取可能违反条款，也不绕过网站的反爬 |
| 让 AI 联网搜价格 | 不做。更慢、更贵，结果也不稳定 |

**工具接口**（`src/pricing/lookup.ts`）：`lookupPrice(车系 + 年份, AI 估价, 依赖) → PriceQuote`。由 app 在识别后直接调用，不经过 AI 决定，所以换哪家识别模型都能用。

```
识别完成 → 先显示车型和特效，同时查价
  ① 24 小时内查过同车系同年份   → 用缓存，不耗额度
  ② 所选地区在售 ≥ 3 辆         → 中位数 + 区间 + 车源
  ③ 不足 3 辆，换另一个国家查    → 同上，按那个国家的币种显示
  ④ 还是不足 / 没 Key / 出错     → AI 估价，并写明原因
```

- 每辆新车用 1–2 次额度；"没查到"也缓存，避免冷门车反复消耗
- 单次请求超时 10 秒；出错不缓存，下次扫描会重试
- Key 存在 SecureStore。MarketCheck 的 Key 放在网址参数里，所以错误提示不带网址
- 价格是车商**要价**，不是成交价，也没有按车况、里程、配置修正

---

## 8. 数据模型

SQLite 只有一张表 `scans`，每次成功的扫描一行。图鉴里的一格（一款车）由 `car_id` 分组得到，所以次数、首次时间、封面不会和扫描记录对不上。代码在 `src/db/collection.ts`。

| 列 | 内容 |
|---|---|
| `id` | 自增编号 |
| `car_id` | 车系名转成的编号，如 `audi-q8`。用查价的车系名而不是 AI 写的型号，这样 "Q8" 和 "Q8 55 TFSI" 算同一款；同车系的不同代也算同一款 |
| `photo` | 照片文件名。文件在 app 私有目录 `scans/`，只记文件名是因为 iOS 更新 app 后绝对路径会变 |
| `raw` | AI 原始 JSON |
| `price` | 价格工具的结果（7.5）。先入库，查完价再补上；没补上就用 AI 估价 |
| `access` | LOCKED / UNLOCKED |
| `provider` / `model` | 这次用的哪家、哪个模型 |
| `scanned_at` | 时间 |

- 图鉴里的封面、价格和稀有度取最近一次扫描；稀有度是读取时算的，改分档规则不用迁移数据
- 扫描失败、取消或没扫到车不入库
- 内容损坏的记录会跳过，不影响其他车
- 地区设置和价格缓存在 localStorage，API Key 在 SecureStore

---

## 9. 项目结构（计划）

```
WAink/
├─ app/                      # expo-router 页面
│  ├─ (tabs)/
│  │  ├─ index.tsx           # 扫描页
│  │  ├─ collection.tsx      # 图鉴
│  │  └─ settings.tsx        # 设置
│  ├─ car/[id].tsx           # 车辆详情
│  └─ scan-result.tsx        # 卡片 Modal
├─ src/
│  ├─ ai/
│  │  ├─ providers/          # anthropic.ts / openai.ts / gemini.ts / deepseek.ts
│  │  ├─ registry.ts         # 合并实时列表 + models.json + 本地黑名单
│  │  ├─ models.json         # 内置模型清单（远程有新版时覆盖）
│  │  ├─ recognize.ts        # 入口：取当前厂商/模型 → 调用 → 校验 → 兜底切换
│  │  ├─ models.ts           # 列表合并和选模型的规则
│  │  ├─ errors.ts           # 四家统一的错误
│  │  └─ schema.ts           # 共用提示词、JSON Schema、zod 校验
│  ├─ settings/keys.ts       # 各厂商 API Key（SecureStore）
│  ├─ pricing/               # 价格工具：marketcheck.ts 请求，lookup.ts 缓存和兜底
│  ├─ settings/preferences.ts # 地区、厂商和模型选择、缓存（localStorage，由 expo-sqlite 提供）
│  ├─ game/stats.ts          # 稀有度、上牌费、追踪器、稳定随机
│  ├─ db/                    # collection.ts 图鉴读写，photos.ts 照片文件，export*.ts 导出
│  ├─ feedback.ts            # 音效和震动
│  ├─ components/            # VehicleCard、ScanOverlay、StatBar…
│  └─ theme.ts               # 颜色、字体
└─ DESIGN.md
```

---

## 10. 里程碑

| 阶段 | 内容 | 完成标准 |
|---|---|---|
| M1 骨架 | Expo 项目、3 个 Tab、主题色 | 手机 Expo Go 能打开 |
| M2 相机 | 取景、拍照、压缩、扫描动画 | 能拍照并看到扫描动画 |
| M3 识别 | 适配层 + Anthropic 先跑通；设置页 Key 输入 / 测试 | 拍真车能得到正确车型 |
| M3.5 多厂商 | OpenAI / Gemini / DeepSeek 适配器、模型列表合并、弃用兜底 | 四家都能切换并识别；停用模型不出现 |
| M4 卡片 | 卡片 UI、字段规则、数字滚动、二手车价格工具 | 扫完能打开完整卡片，看到市场价和来源 |
| M5 图鉴 | SQLite 存储、网格、筛选、详情页 | 扫过的车都能在图鉴里找到 |
| M6 打磨 | 音效、变焦、置信度低时手动改车型、清空 / 导出图鉴、边界情况 | 日常可用 |

---

## 11. 待你确认

1. **价格地区**：默认加拿大（CAD），可在设置里换成美国（USD）。不再提供 `¥`，因为没有中国的数据来源
2. **远程模型清单**：用这个仓库里的 `src/ai/models.json`
3. **iPhone 安装**：没有 Mac 的话 iPhone 只能用 Expo Go 跑（足够自用）；要独立安装包需要 Apple 开发者账号（$99/年）+ EAS 云构建。
4. **扫描按钮**：已定为按住对准、松开扫描
