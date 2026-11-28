# 窗边 · FlipClock

一座放在窗边的 3D 翻页钟。窗外是你所在城市此刻的天空和天气，而这片天空也照亮了这座钟。

纯静态网页，没有构建步骤，也不需要 API Key。打开 `index.html` 就能用，也可以直接部署到 GitHub Pages。

## 设计

- **天气照亮时钟。** 天空颜色按当地真实的日出、日落时间渐变：黎明、金色时刻、白天、黄昏、夜晚。阴天时天色会褪成灰调。外壳上的高光跟着太阳或月亮在窗里的位置移动，打雷时闪电会照亮整座钟。
- **双位数翻牌。** 时和分各是一整块双位数翻牌。从 09 到 10 时，两个数字印在同一张牌上一起翻落，落下时有一点回弹，下方还垫着一叠备用的牌页。
- **真实的厚度。** 外壳由多层切片叠出厚度，跟随鼠标倾斜时能看到侧边，鼠标不动时会缓慢自转。
- **Solari 字牌。** 下排每个字符都会逐个滚过字母表，翻到目标字符，轮流显示城市和气温、天气和最高/最低温、体感温度、日出日落、湿度、风速。
- **两种翻转。** 小翻页表示时间流逝，整座钟翻面表示切换内容：点击时钟或按 `T` 翻到背面，查看未来 16 小时预报。
- **窗外的天气**：晴（白天有太阳，夜晚有星空和按真实月相绘制的月亮）、多云、阴、雾、毛毛雨、雨、雷雨、雪。下雨时窗玻璃上会凝起水珠，偶尔有大水珠滑落，留下一串细小的水痕。风速和风向会影响雨丝的倾斜和云的漂移方向。

## 材质

| 石墨 | 瓷白 | 霜玻璃 |
| --- | --- | --- |
| 深色铝壳，象牙色数字 | 陶瓷白壳，墨色数字 | 半透明磨砂玻璃，能透出窗外的天气 |

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `F` | 全屏（静置 3 秒后控件和光标会自动隐藏） |
| `T` | 翻面，查看天气详情 |
| `M` | 切换材质 |
| `W` | 预览不同天气效果 |
| `S` | 开关翻页声（用 Web Audio 实时合成） |

## 数据来源

- 天气：[Open-Meteo](https://open-meteo.com/)，免费、无需 Key，每 15 分钟刷新
- 位置：默认按网络地址粗略定位（[BigDataCloud](https://www.bigdatacloud.com/)，不会弹出权限请求）。在设置里可以改用浏览器精确定位，或直接搜索城市
- 选好的城市和设置保存在浏览器本地

## 调试参数

| 参数 | 例子 | 作用 |
| --- | --- | --- |
| `demo` | `?demo` | 使用内置的示例天气，不联网 |
| `weather` | `?weather=storm` | 固定窗外天气：`clear` `clouds` `rain` `storm` `snow` `fog` |
| `hour` | `?hour=17.5` | 把天空调到某个时刻（只影响天空，不影响时钟） |
| `material` | `?material=frost` | 指定材质：`graphite` `porcelain` `frost` |

例如：`index.html?demo&weather=snow&hour=7&material=porcelain`

## 部署到 GitHub Pages

仓库 Settings → Pages → Source 选 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)`。几分钟后就能在 `https://lafreze.github.io/FlipClock/` 打开。

## 结构

```
index.html
css/style.css      材质、外壳、翻牌、背面、界面
js/flip.js         FlipCard 翻牌组件和 Solari 字牌
js/scene.js        天空、太阳月亮、云、雨、玻璃水珠、雪、闪电、雾
js/weather.js      Open-Meteo / 定位 / 天气代码映射
js/icons.js        天气线条图标
js/sound.js        合成的翻页声
js/main.js         时钟、3D 倾斜、翻面、设置面板
```

参考了 [SolariDisplay](https://github.com/spite/SolariDisplay) 的双位数翻牌、OneFlipClock 的整钟翻面，以及 WebClock 的材质切换。
