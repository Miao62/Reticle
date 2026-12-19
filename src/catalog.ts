import { lenses, edge, paraxial, plateIndex, substrates } from './optics/bench'
import { slabShift, slabPower } from './optics/reference'
import { spec } from './optics/constants'
import integrals from './optics/integrals.json' with { type: 'json' }
const format = (v: number[]) => v.map((x) => x.toFixed(4)).join(' / ')
export type Exhibit = {
  name: string
  en: string
  formula: string
  finish: string
  size: string
  action: string
  span: number
  wall: number
  elevation: number
  roll: number
  yaw: number
  tilt: number
  focus: [number, number, number]
  zoom: number
  framing: number
  description: string
  observe: string
  facts: [string, string][]
  data: string
}
export const catalog: Exhibit[] = [
  {
    name: '硅晶圆',
    en: 'Silicon wafer',
    formula: 'c-Si ⟨100⟩',
    finish: '图案化测试晶圆',
    size: 'Ø 300 × 0.775 mm',
    action: '观察衍射',
    span: 300,
    wall: 0.775,
    elevation: 47,
    roll: 15,
    yaw: 0,
    tilt: 0,
    focus: [15, 0.3875, 10],
    zoom: 3.1,
    framing: 1,
    description: '抛光的单晶硅呈深灰色。表面细密的周期结构会把白光沿不同方向分开，形成随光源移动的窄彩带。',
    observe: '按住 Shift 横向扫光，再切换到裸硅。比较同一角度下彩带与灯箱倒影的变化。',
    facts: [
      ['晶向', '⟨100⟩'],
      ['光栅周期', '1,200 nm'],
      ['一级衍射角', '27.28° · 550 nm 正入射'],
      ['正入射反射率', '35.67% · 589 nm']
    ],
    data: '实测汇编 · Green 2008，300 K 本征硅。芯片版图和衍射效率为程序化示意。氧化层按熔融石英折射率计算。'
  },
  {
    name: '蓝宝石衬底',
    en: 'Sapphire substrate',
    formula: 'α-Al₂O₃',
    finish: 'C 面光学基片',
    size: 'Ø 50.8 × 0.430 mm',
    action: '看见折射',
    span: 50.8,
    wall: 0.43,
    elevation: 45,
    roll: 8,
    yaw: -9,
    tilt: 0,
    focus: [1, 0.215, 2],
    zoom: 3.3,
    framing: 1,
    description: '这片无色刚玉只有 0.430 mm 厚。光线穿过两面平行的晶片后仍保持原方向，整束光却会横向偏移。',
    observe: '双抛时观察三线靶。改成单抛后，背面散射使线组模糊，正面依然保留清晰的高光。',
    facts: [
      ['定位平边', '16 mm'],
      ['普通光 / 非常光', '1.76809 / 1.76002'],
      ['双界面透射', '85.70% · 正入射'],
      ['45° 横移', '0.1714 mm']
    ],
    data: '拟合 · Malitson & Dodge 普通光色散方程。背面磨砂采用像素足迹与散射核近似，未模拟完整偏振传播。'
  },
  {
    name: '钛合金',
    en: 'Titanium alloy',
    formula: 'Ti-6Al-4V',
    finish: '喷砂与精车法兰',
    size: 'Ø 36 × 12 mm',
    action: '阳极氧化',
    span: 36,
    wall: 0.18,
    elevation: 35,
    roll: -12,
    yaw: 13,
    tilt: 0,
    focus: [7, 6, 1],
    zoom: 2.65,
    framing: 0.88,
    description:
      '同一块钛合金，喷砂面把高光散开，精车环则留下一圈窄亮边。表面氧化膜的厚度决定哪些波长相互增强。',
    observe: '缓慢增加膜厚，或切到七级阶梯。转动法兰时留意同一膜厚的颜色如何随角度变化。',
    facts: [
      ['沉头通孔', '6 × Ø 2.84 mm'],
      ['薄膜', 'TiO₂ · 0–160 nm'],
      ['纯钛 F₀', format(integrals.report.Ti.F0)],
      ['Rakić-BB F₀', format(integrals.report.TiBB.F0)]
    ],
    data: '代理 · 采用 Johnson & Christy 1974 纯钛实测光谱。两行 F₀ 均为 D65 线性 RGB。氧化膜采用 Cauchy 近似，电压换算约 2.2 nm/V。'
  },
  {
    name: '黑曜石',
    en: 'Obsidian',
    formula: 'SiO₂',
    finish: '贝壳断口与单面抛光',
    size: '约 48 mm',
    action: '透射背光',
    span: 48,
    wall: 0.1,
    elevation: 36,
    roll: 8,
    yaw: 18,
    tilt: 14,
    focus: [-6, 1, 4],
    zoom: 2.65,
    framing: 0.98,
    description:
      '火山玻璃的厚处几乎不透光。破碎留下的弧形断口在薄刃处相交，背光经过较短的玻璃光程，会透出烟茶色。',
    observe: '打开背光，横向移动灯箱。寻找断口边缘的透光细线，再转到抛光面观察镜像。',
    facts: [
      ['折射率', '1.49'],
      ['1 mm 透射', '35% / 21% / 13%'],
      ['5 mm 红光透射', '0.525%'],
      ['切削面', '6 个椭球面']
    ],
    data: '拟合 · 吸收系数按一组烟茶色样本的目标透射率设定。贝壳状纹理由程序生成，光程来自实体交点。'
  },
  {
    name: '银',
    en: 'Silver',
    formula: 'Ag 999',
    finish: '高抛光圆角银锭',
    size: '42 × 22 × 7 mm',
    action: '观察倒影',
    span: 42,
    wall: 0.5,
    elevation: 30,
    roll: 5,
    yaw: -24,
    tilt: 0,
    focus: [-7, 3.4, 6.4],
    zoom: 2.9,
    framing: 0.91,
    description:
      '未硫化的银对可见光有极高的反射率。深色肩线来自摄影棚里的黑旗，弧面会把灯箱和黑旗的交界压缩成细线。',
    observe: '移动条灯，观察高光越过锭面和圆角时的宽度变化。打开同形对照可排除轮廓差异。',
    facts: [
      ['正入射反射率', '98.78% · 589 nm'],
      ['粗糙度', '0.11'],
      ['线性 F₀', format(integrals.report.Ag.F0)],
      ['表层', '无硫化膜']
    ],
    data: '实测 · Babar & Weaver 纯银。发丝划痕和顶面起伏为工艺示意。'
  },
  {
    name: '铂金',
    en: 'Platinum',
    formula: 'Pt 950',
    finish: '缎面厚壁素圈',
    size: 'Ø 22 × 6.4 mm',
    action: '掠射扫光',
    span: 22,
    wall: 0.12,
    elevation: 29,
    roll: -14,
    yaw: 0,
    tilt: 0,
    focus: [1, 2.5, 10.55],
    zoom: 2.55,
    framing: 0.88,
    description:
      '缎面外圈把灯箱拉成柔和的光带，抛光内壁与两道亮切边保留更清晰的反射。三处都使用同一套铂的光学常数。',
    observe: '让条灯沿戒圈扫过。留意边缘转亮时，缎面和镜面倒影各自保持的宽度。',
    facts: [
      ['正入射反射率', '65.86% · 589 nm'],
      ['外圈 / 切边', '0.23 / 0.12'],
      ['线性 F₀', format(integrals.report.Pt.F0)],
      ['75° 反射', format(integrals.report.Pt.F75)]
    ],
    data: '拟合与代理 · Pt 950 采用 Rakić-BB 纯铂复折射率。未计入合金中其他元素。'
  },
  {
    name: '红宝石',
    en: 'Ruby',
    formula: 'Al₂O₃:Cr³⁺',
    finish: '八角阶梯式切割',
    size: '9 × 7 mm',
    action: '激发荧光',
    span: 9,
    wall: 0.28,
    elevation: 61,
    roll: 6,
    yaw: 34,
    tilt: -3,
    focus: [1, 0.86, 1.8],
    zoom: 2.6,
    framing: 0.79,
    description:
      '红宝石和无色蓝宝石同为刚玉。微量铬离子选择性吸收可见光，又能在紫外激发下发出接近 694 nm 的红光。',
    observe: '先在影棚里转动切面，观察亮暗翻转。切换到 UV365，再关闭 405 nm 漏光，分辨反射与荧光。',
    facts: [
      ['台宽比', '58.5%'],
      ['亭深', ((spec.ruby.depth / 7) * 100).toFixed(2) + '%'],
      ['主亭角', '45.8°'],
      ['吸收系数', '0.572508 mm⁻¹ · 560 nm']
    ],
    data: '拟合 · 300 ppma Cr³⁺ 为参考浓度。三波段色散、二色性及荧光效率用近似模型，激发强度随光源变化。'
  },
  {
    name: '不锈钢',
    en: 'Stainless steel',
    formula: 'AISI 316L',
    finish: '连续折弯拉丝试片',
    size: '60 × 24 × 2 mm',
    action: '旋转拉丝',
    span: 60,
    wall: 0.28,
    elevation: 32,
    roll: 8,
    yaw: 17,
    tilt: 0,
    focus: [-6, -3, 0],
    zoom: 2.6,
    framing: 0.98,
    description:
      '细密平行的加工痕迹使高光沿两个方向扩散的程度不同。拉丝方向跟随折弯弧长连续变化，切边单独抛光。',
    observe: '保持光源和试片静止，把拉丝方向转过 90°，比较平面和弯曲段的高光主轴。',
    facts: [
      ['展开长度', '60 mm'],
      ['中性层半径', '8 mm'],
      ['纵 / 横粗糙度', '0.16 / 0.42'],
      ['正入射反射率', '65.45% · 589 nm']
    ],
    data: '代理 · Karlsson 奥氏体不锈钢数据用于 316L。双轴微表面粗糙度为工艺近似。'
  },
  {
    name: '氚管',
    en: 'Tritium vial',
    formula: '³H / ZnS',
    finish: '厚壁自发光毛细管',
    size: '12 × Ø 2 mm',
    action: '关闭灯光',
    span: 12,
    wall: 0.25,
    elevation: 29,
    roll: -14,
    yaw: -6,
    tilt: 0,
    focus: [3.94, 0, 0],
    zoom: 2.45,
    framing: 1,
    description: '氚衰变释放的能量使内壁硫化锌粉层持续发光。明亮环境会掩盖这束微光，暗适应后才更容易看清。',
    observe: '关灯后等待约 2.5 秒。把时间拨到 12.32 年，线性发光功率会降为一半。关闭辉光可检查玻璃和端封。',
    facts: [
      ['壁厚', '0.25 mm'],
      ['玻璃折射率', '1.47'],
      ['半衰期', '12.32 年'],
      ['发射峰', '470 / 530 / 590 nm']
    ],
    data: '拟合 · 采用有限发射层和高斯谱。默认等辐射功率，年限仅计氚衰变。暗适应为加速视觉模拟。'
  },
  {
    name: '蓝宝石',
    en: 'Blue sapphire',
    formula: 'Al₂O₃ · Fe / Ti',
    finish: '圆形混合式切割',
    size: 'Ø 9 × 5.82 mm',
    action: '铁钛致色',
    span: 9,
    wall: 0.21,
    elevation: 66,
    roll: 0,
    yaw: -15,
    tilt: 8,
    focus: [1.93, 1.5, 1.23],
    zoom: 2.45,
    framing: 0.83,
    description:
      '蓝宝石和红宝石都属于刚玉。铁和钛之间的电荷转移使一部分黄橙光被吸收，经过长光程的刻面呈现更深的蓝色。',
    observe:
      '转动冠部，寻找从亮蓝翻到深蓝的风筝形刻面。把吸收强度拉到零，再打开同形对照，以同一套阶梯切工查看三种刚玉。',
    facts: [
      ['冠部主角', '34.0°'],
      ['亭部主角', '43.1°'],
      ['台宽比', '54%'],
      ['有效平面', '73 面，含 16 面腰棱']
    ],
    data: '采用无色刚玉的 Malitson & Dodge 色散。铁钛吸收和二色性按三波段拟合，百分数代表相对光学厚度。未加入红宝石的铬荧光。'
  },
  {
    name: '黄金',
    en: 'Gold',
    formula: 'Au 999.9',
    finish: '玑镂纹足金圆章',
    size: 'Ø 30 × 3 mm',
    action: '表面工艺',
    span: 30,
    wall: 0.18,
    elevation: 49,
    roll: 9,
    yaw: -4,
    tilt: 0,
    focus: [2.7, 1.29, 4.02],
    zoom: 3.2,
    framing: 0.94,
    description:
      '纯金会吸收较多短波可见光。扫过章面的白光带在掠射时趋向浅色，而浅刻的花纹将不同方向的反光分离。',
    observe:
      '在镜面和细缎面之间来回移动。关闭玑镂纹，比较浮雕与素面的光带。再到金属对照中选银，固定粗糙度后比较反射色。',
    facts: [
      ['正入射反射率', (integrals.report.Au.R589 * 100).toFixed(2) + '% · 589 nm'],
      ['线性 F₀', format(integrals.report.Au.F0)],
      ['齿边', '144 齿'],
      ['光谱积分', 'D65 · 360–780 nm']
    ],
    data: '采用 Babar & Weaver 2015 纯金复折射率。章面刻纹为法线近似，齿边为实际几何。线性 RGB 是光谱到显示色域的转换，单通道可以超过 1。'
  },
  ...substrates.map((slab, i): Exhibit => {
    const n = plateIndex(11 + i, 589),
      sic = i === 0
    return {
      name: sic ? '碳化硅衬底' : '氮化镓衬底',
      en: sic ? 'Silicon carbide' : 'Gallium nitride',
      formula: sic ? '4H-SiC' : 'α-GaN',
      finish: sic ? '导电型单晶' : '自支撑单晶',
      size: 'Ø ' + 2 * slab.radius + ' × ' + slab.thickness.toFixed(3) + ' mm',
      action: sic ? '透射与吸收' : '缺陷发光',
      span: slab.radius * 2,
      wall: slab.thickness,
      elevation: 47,
      roll: sic ? -12 : 11,
      yaw: sic ? 14 : -12,
      tilt: 0,
      focus: [slab.radius * 0.26, slab.thickness / 2, slab.radius * 0.12],
      zoom: 2.85,
      framing: 0.99,
      description: sic
        ? '4H 碳化硅的折射率很高，前表面的倒影很亮。含氮晶片对可见光的吸收随样品而变，透过晶体的光会带上颜色。'
        : '氮化镓在可见光下较透明。部分样品经近紫外光激发时能看到宽带黄色发光，这与晶体中的缺陷有关。',
      observe: sic
        ? '拉低体吸收强度。白靶会逐渐清晰，条灯的前表面倒影仍在原处。移去靶板，观察高反射与薄边。'
        : '在影棚光和 UV 365 之间切换，关闭 405 nm 漏光并调节黄带强度。扫光可以改变激发光斑的位置。',
      facts: [
        ['定位平边', slab.flat + ' mm'],
        ['普通光 n · 589 nm', n.toFixed(5)],
        ['无吸收双界面透射', (100 * slabPower(n).T).toFixed(2) + '%'],
        ['45° 横移', slabShift(Math.PI / 4, n, slab.thickness).toFixed(4) + ' mm']
      ],
      data:
        (sic
          ? 'Wang 等，2013。体色采用一组含氮晶片的示意吸收系数，滑杆不代表实测掺杂浓度。'
          : 'Barker 与 Ilegems，1973。约 2.2 eV 黄带为示意，亮度与空间分布未做绝对标定，不代表所有 GaN 晶片。') +
        '传播取 589 nm 普通光标量折射率。圆形测试图属于下方靶板。'
    }
  }),
  ...lenses.map((l, i): Exhibit => {
    const { efl, bfl } = paraxial(l)
    const radius = (r: number) => (r ? (r > 0 ? '+' : '') + r.toFixed(1) : '∞')
    return {
      name: l.name,
      en: l.en,
      formula: 'N-BK7',
      finish: '球面单透镜',
      size: 'Ø 25 × ' + l.d.toFixed(1) + ' mm',
      action: '成像实验',
      span: 25,
      wall: Math.min(l.d, edge(l)),
      elevation: [46, 36, 43, 32][i],
      roll: [-9, 8, -10, 10][i],
      yaw: 0,
      tilt: 0,
      focus: [4.45, l.d * 0.5 - 1, 5.44],
      zoom: 2.48,
      framing: 0.85,
      description: l.note,
      observe:
        '进入成像实验，正对镜片，拉动靶板间距。分辨率星可以检查放大和畸变。光路图用平行入射光标出近轴焦点，虚焦点用虚线表示。',
      facts: [
        ['曲率 R₁ / R₂', radius(l.r1) + ' / ' + radius(l.r2) + ' mm'],
        ['边缘厚度', edge(l).toFixed(2) + ' mm'],
        ['有效焦距', efl.toFixed(2) + ' mm'],
        ['后焦距', bfl.toFixed(2) + ' mm'],
        ['折射率 / 阿贝数', '1.51680 / 64.17']
      ],
      data: '自定义镜片尺寸，采用 SCHOTT N-BK7 色散式。三波段分别求交两面，计入有限次内反射与全反射。焦距为 587.56 nm 近轴值。增透膜按 550 nm 设计的单层 MgF₂ 计算。'
    }
  })
]
export const metalIds = [2, 4, 5, 7, 10]
export const crystalIds = [1, 6, 9]
export const lensIds = lenses.map((_, i) => 13 + i)
export const groups = [
  { label: '全部', ids: catalog.map((_, i) => i) },
  { label: '晶圆与衬底', ids: [0, 1, 11, 12] },
  { label: '金属', ids: metalIds },
  { label: '宝石与玻璃', ids: [3, 6, 9] },
  { label: '光学透镜', ids: lensIds },
  { label: '自发光', ids: [8] }
]
export const two = (i: number) => String(i + 1).padStart(2, '0')
