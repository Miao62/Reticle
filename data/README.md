# 光学数值来源

光谱表用于本地积分，色散公式用于计算折射率。几何、照明、靶板与图鉴缩略图都由本项目的渲染代码生成。使用桌面版时，无需从网络下载素材。

- [CIE 1931 2°](https://cie.co.at/datatable/cie-1931-colour-matching-functions-2-degree-observer) 和 [CIE D65](https://cie.co.at/datatable/cie-standard-illuminant-d65) 的 1 nm 原表分别按 360–780 nm 每 5 nm 取样。合并后的 cie.csv 列为波长、x̄、ȳ、z̄、D65。两张表均来自国际照明委员会（CIE，2019）。合并表和光谱积分结果按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 标注，详见[数据说明与相关许可](../THIRD_PARTY.md)。原始文件 MD5 分别为 17cca777db64b17170f06f67ce9d3ab7 和 03d4eb9b837c60671627c946fb534deb。CIE 数据 DOI 为 10.25039/CIE.DS.xvudnb9b 与 10.25039/CIE.DS.hjfjmt59。
- 其余文件为 [refractiveindex.info 数据库](https://github.com/polyanskiy/refractiveindex.info-database/tree/main/database/data) 中的 CC0 数值和出处，保留了源文件的文献说明。文件与数据库路径一一对应。

| 本地文件 | 数据库路径 |
| --- | --- |
| Au.yml | main/Au/nk/Babar.yml |
| SiC.yml | main/SiC/nk/Wang-4H-o.yml |
| GaN.yml | main/GaN/nk/Barker-o.yml |
| Ag.yml | main/Ag/nk/Babar.yml |
| Pt.yml | main/Pt/nk/Rakic-BB.yml |
| Steel.yml | other/alloys/stainless steel/nk/Karlsson-austenitic.yml |
| Ti.yml | main/Ti/nk/Johnson.yml |
| TiBB.yml | main/Ti/nk/Rakic-BB.yml |
| Si.yml | main/Si/nk/Green-2008.yml |
| Sapo.yml | main/Al2O3/nk/Malitson-o.yml |
| Sape.yml | main/Al2O3/nk/Malitson-e.yml |

运行 `npm run luts` 可用本目录数值重新生成全部表。角度表逐波长对 n、k 线性插值，归一化到 D65 的 Y=1，采用 XYZ 到线性 sRGB 的 D65 变换。16 位浮点表仅在编码时裁剪负色域分量。氚管的高斯发射谱采用等积分辐射功率，不乘 D65。氧化钛折射率采用 Cauchy 近似，氧化硅折射率采用 Malitson 熔融石英公式。
SiC.yml 与 GaN.yml 提供普通光色散的来源和有效波长区间。[bench.ts](../src/optics/bench.ts) 直接实现对应公式，并包含 N-BK7 色散、镜面曲率和衬底尺寸。这两份 YML 不参与金属积分。参阅[光学笔记](../docs/OPTICS.md)中的材料出处与使用边界。
