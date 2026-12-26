<p align="center">
  <img src="brand/reticle-icon-256.png" width="88" alt="Reticle 光学分划标志">
</p>

<h1 align="center">Reticle · 分划</h1>
<p align="center"><em>An Optical Study of Matter</em></p>

<p align="center">
  <a href="https://github.com/Miao62/Reticle/releases/download/v1.3.0/Reticle.exe"><b>下载 Windows x64 版 v1.3.0</b></a>　·　
  <a href="https://github.com/Miao62/Reticle/releases/tag/v1.3.0">发布说明</a>　·　
  <a href="docs/MATTER.md">物态仿真</a>　·　
  <a href="docs/BENCH.md">光学实验台</a>　·　
  <a href="docs/OPTICS.md">光学笔记</a>　·　
  <a href="docs/VERIFICATION.md">测试记录</a>
</p>

![晶圆上移动的衍射彩带、转动中的切割蓝宝石和透镜后逐渐放大的字母 F](docs/images/tour.webp)

把一束白光扫过硅晶圆，看彩带沿芯片阵列移动。转动一颗蓝宝石，观察相邻的刻面怎样由亮蓝变成深蓝。再把一张字母靶放到透镜下方，慢慢拉远，直到字母倒过来。

**Reticle 是一座可离线使用的三维实验室。** 观察 17 件标本及各自的实验，在一米长的光学导轨上自由搭建光路，或给水、空气和果冻施加扰动。动图由程序逐帧渲染，静态截图取自 Windows 桌面版。

## Matter Lab · 物态仿真

![由程序实际运行画面拼成的动图，左上为双波源，右上为溃坝，左下为圆柱绕流，右下为可提起的果冻](docs/matter/motion.webp)

按 **M** 打开「物态仿真」。把静水深度从 16 mm 调到 36 mm，看看一圈波纹要多久才能抵达槽壁。切换到「流体水箱」，点一次「溃坝」，然后用鼠标逆着水流拖动。

| 流体水箱 | 风洞绕流 |
| --- | --- |
| ![打开水闸后粒子形成自由表面](docs/matter/dam.png) | ![圆柱背后的金色烟迹随尾流翻卷](docs/matter/tracer.png) |
| 点「持续晃动」再打开粒子视图，观察水花从哪里来。 | 把圆柱拖到一边，切换涡量视图，辨别尾流的旋转方向。 |

| 果冻受压 | 提起再释放 |
| --- | --- |
| ![按压使红色果冻向两侧鼓起](docs/matter/press.png) | ![拖动果冻的一侧，提起并离开平台](docs/matter/lift.png) |
| 调低硬度，点击「按压」观察高度与应变。 | 捏住果冻上缘向上拖。松开后调低阻尼，观察余振。 |

按空格暂停，用句点键逐步推进。**P** 开启悬停测量，**I** 收起面板。右侧曲线记录最近四秒的仿真数据。三种介质由四组数值模型实时驱动，水箱与空气使用二维计算域，果冻使用三维节点网络。

[四个实验与物理近似](docs/MATTER.md)　·　[数值验证和桌面实测](docs/MATTER_VERIFICATION.md)

## Optical Bench · 光学实验台

![在同一条导轨上组合正透镜、光阑与负透镜，右侧屏幕接收到倒立的线对靶](docs/bench/custom.png)

按 **B** 切换工作区。先选「凸透镜成像」，把物距从 400 mm 缩到 200 mm，再移到焦距以内。观察光束何时平行、实像何时消失，以及虚像为何无法投到屏上。点左上角的实验名可切换到双透镜组合、光阑实验或空白实验台。

[实验台操作及模型](docs/BENCH.md)　·　[上图可导入的实验快照](docs/bench/positive-negative.json)　·　[实验台验证记录](docs/BENCH_VERIFICATION.md)

## 第一次打开

1. 从 [v1.3.0 发布页](https://github.com/Miao62/Reticle/releases/tag/v1.3.0) 下载 **Reticle.exe**，将它放到想保留的文件夹。应用免安装，无需管理员权限。也可以按下文从源码构建。
2. 使用 64 位 Windows 10 或 11，需要 [Microsoft Edge WebView2 Evergreen 运行时](https://developer.microsoft.com/microsoft-edge/webview2/) 和支持 WebGL 2、浮点颜色附件的显卡驱动。缺少运行时可从微软页面安装 x64 版。日常使用无需安装 Node.js。
3. 双击启动。按 `M` 进入物态仿真，按 `B` 打开光学实验台。在展馆按 `G` 打开图鉴，选中标本后按空格进入实验。`F11` 切换全屏，`Ctrl + S` 保存 PNG。

此版本的 EXE 未做代码签名，Windows 可能提示未知发布者。可在程序所在文件夹打开 PowerShell，运行下方命令并与 [SHA256SUMS.txt](https://github.com/Miao62/Reticle/releases/download/v1.3.0/SHA256SUMS.txt) 核对。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Reticle.exe
```

![图鉴按晶圆与衬底、金属、宝石与玻璃、光学透镜和自发光分类展示 17 件标本](docs/images/gallery.jpg)

## 从一颗蓝宝石开始

| 10 · 蓝宝石 | 11 · 黄金 |
| --- | --- |
| ![圆形混合式切割蓝宝石的台面、冠部和亭部回光](docs/images/sapphire.jpg) | ![玑镂纹足金圆章的放射刻纹、Au 印记与齿边](docs/images/gold.jpg) |
| 选择「铁钛致色」，把吸收强度从零逐渐拉高。切工保持原样，经过较长光程的区域先变暗。 | 按住 Shift 左右拖动，让条形灯箱扫过圆章。关掉玑镂纹再调粗糙度，看清两种表面处理对反光的影响。 |

**同一块刚玉，换一种颜色会怎样？** 在蓝宝石上打开「对照」，两边会换成同一套阶梯切工。可以分别选择无色刚玉、蓝宝石和红宝石，再切到 UV 365 观察。图鉴中的 02 号仍是带定位平边的无色蓝宝石衬底，10 号则有独立的 73 面圆形切工。

![同一阶梯切工下的蓝宝石和红宝石，左右联动](docs/images/corundum.jpg)

## 让一张靶板穿过两种衬底

![碳化硅与氮化镓衬底透过同一类测试靶，白色光带来自前表面的镜面反射](docs/images/substrates.jpg)

| 12 · 4H-SiC 碳化硅衬底 | 13 · GaN 氮化镓衬底 |
| --- | --- |
| ![带定位平边的碳化硅衬底透射靶板和吸收强度面板](docs/images/sic.jpg) | ![关闭可见漏光后，氮化镓衬底上出现的黄带发光示意](docs/images/gan.jpg) |
| 在「透射与吸收」中降低吸收强度。留意透过衬底的白靶和表面反光，二者的亮度变化不同。 | 打开「缺陷发光」，关闭 405 nm 漏光，拖动扫光条。黄色区域跟随激发光斑移动。这里模拟的是部分样品的黄带发光。 |

## 把 F 从正像变成倒像

按 `Shift + 5` 选中双凸透镜，点「对照」。左边是双凸镜，右边是双凹镜。两边的镜片直径都是 25 mm，共用底部的靶板间距滑杆。跟踪 F 旁的橙色圆点就能辨别方向。

| 靶距 6 mm | 靶距 96 mm |
| --- | --- |
| ![近处的字母在双凸镜中放大，在双凹镜中缩小](docs/images/lens-pair.jpg) | ![靶距增加到 96 毫米，双凸镜里的字母倒转，双凹镜中的正像继续缩小](docs/images/lens-far.jpg) |
| 左边的 F 放大，右边的 F 缩小。圆点都在右下。 | 左边的圆点翻到左上，右边仍在右下。点击图片可看大图。 |

![平凸镜成像实验，含近轴焦点、平行光路图、增透膜和翻面开关](docs/images/lens.jpg)

| 标本 | 有效焦距 | 建议试一试 |
| --- | ---: | --- |
| 14 · 双凸 | +27.62 mm | 将字母网格换成分辨率星，观察边缘变形 |
| 15 · 平凸 | +39.67 mm | 打开「翻面」，查看后焦距和边缘光线的变化 |
| 16 · 双凹 | −22.80 mm | 沿光路图中的虚线寻找虚焦点 |
| 17 · 正弯月 | +56.02 mm | 切到斜视，转动镜片，辨认两个曲面各自的反光 |

焦距取 N-BK7 在 587.56 nm 的近轴值。侧栏光路图使用平行入射光，主画面从相机向靶板追迹。两者的几何关系和近似条件见[光学笔记](docs/OPTICS.md)。

## 操作速查

| 操作 | 作用 |
| --- | --- |
| 拖动 · 滚轮 · 双击 | 旋转、缩放、围绕所点位置进入微距。支持单指拖动、双指捏合和双触 |
| `Shift` + 拖动 | 左右移动条形灯箱，也可以先点「扫光」 |
| `G` · `←` / `→` | 打开图鉴、循环切换标本 |
| `1`–`9` · `0` · `Shift + 1`–`Shift + 8` | 对应 01–09、10、10–17 号标本 |
| 空格 · `Esc` · `R` | 开关实验、逐层退出、复位当前展品 |
| 「材料档案」 | 阅读标本数据与观察提示，调整曝光、色调映射、辉光和采样质量 |
| `B` · `M` | 打开光学实验台、物态仿真，再按同一快捷键返回展馆 |
| `F11` · `Ctrl + S` | 切换全屏、保存包含界面的 PNG 截图 |

## 本地运行与隐私

桌面窗口由 Win32 创建，WebView2 在窗口内运行 Three.js 与 GLSL。界面、着色器、缩略图和光学表都封装在 EXE 内，应用不启动本机服务器，不需要账号，也没有内置分析上报。运行时本身的更新与数据行为由 Microsoft 和系统设置管理。

首次启动会在 `%LOCALAPPDATA%\Reticle` 写入版本化的微软加载器及 WebView2 本地配置。光学实验台快照保存在这个用户配置中。物态仿真的各组参数和进度只保留至本次关闭程序。卸载或清除本地配置前，先把要保留的实验导出为 JSON。截图和 JSON 文件由系统保存对话框选择路径。保存在其他位置的文件会在移除应用后保留。

## 从源码构建

在 Windows x64 中准备 Node.js 24、npm、MinGW-w64 的 `g++` 与 `windres`，以及 Windows 自带的 `tar.exe`。在仓库根目录运行以下命令。

```powershell
npm ci
npm run desktop
```

成品位于 `release\Reticle.exe`。首次构建会下载固定版本的 [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4402.50) 并校验 SHA-256。若已经下载对应的 `.nupkg`，可先将 `WEBVIEW2_SDK_PACKAGE` 环境变量设为该文件路径。`npm run dev` 用于调试渲染和界面，原生全屏与保存功能在桌面版中提供。

- [物态仿真](docs/MATTER.md) 介绍浅水波、粒子流体、风洞和软体的交互与计算模型。
- [光学笔记与全套标本](docs/OPTICS.md) 说明模型、数据和实验边界。
- [测试与复现](docs/VERIFICATION.md) 记录自动检查、性能条件和已验证的平台。
- [数值来源](data/README.md) 和 [第三方许可](THIRD_PARTY.md) 列出光学数据、Three.js 和 WebView2 的出处与许可。

本项目适合观察和教学。颜色、发光强度和材料缺陷分布有示意成分，不能据此鉴定样品或替代光学测量。
