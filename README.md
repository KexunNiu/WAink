# WAink

GTA6 WAiNK 风格的扫车 App（自用）。拍一辆真车，AI 识别车型，生成游戏风格的车辆卡片并收进图鉴。

设计方案见 [DESIGN.md](DESIGN.md)。

## 进度

- [x] M1 骨架：Expo 项目、扫描 / 图鉴 / 设置三个 Tab、图标配色主题
- [x] M2 相机：取景、拍照压缩（长边 1024px）、变焦、扫描动画、震动
- [x] M3 识别（Anthropic）：API Key 设置、车型识别、彩色光边包车特效
- [x] M3.5 多厂商（OpenAI / Gemini / DeepSeek）与模型管理
- [x] M4 车辆卡片
- [x] M5 图鉴
- [x] M6 打磨：音效、手动改车型、导出 / 清空图鉴、取消和重试

## 运行

需要 Node.js 20+。手机上安装 **Expo Go**（App Store / Google Play）。

```bash
npm install
npx expo start
```

用 Expo Go 扫终端里的二维码即可在手机上打开（手机和电脑需在同一局域网）。

浏览器预览：`npx expo start --web`

## 检查

```bash
npm run typecheck
npm run lint
```
