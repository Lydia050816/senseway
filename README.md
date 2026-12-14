# Senseway

**爱丁堡步行感官地图 · 气味研究演示版**
**An Edinburgh sensory walking map · Odour research demo**

[**打开体验版首页 · Open the Senseway demo**](https://lydia050816.github.io/senseway/?intro=video&v=f074274) · [直接进入地图 · Skip to the map](https://lydia050816.github.io/senseway/?view=map) · [中文](#中文) · [English](#english)

## 项目演示视频 · Project demo

Senseway 是一款以爱丁堡大学周边为试点的感官步行地图。项目探索如何把 OpenStreetMap 标注的潜在气味来源呈现在地图上，并帮助行人根据自己的感官偏好比较步行路线。

Senseway is a sensory walking map prototype for the area around the University of Edinburgh. It uses potential odour sources mapped in OpenStreetMap to explore how sensory preferences can inform walking-route choices.

[**在体验版观看视频 · Watch the film in the demo**](https://lydia050816.github.io/senseway/?intro=video&v=f074274) · [**在 YouTube 观看 Senseway 演示 · Watch the Senseway demo on YouTube**](https://www.youtube.com/watch?v=_Qjrs-C9Efc)


## 中文

### 研究问题与演示范围

Senseway 是一个包容性设计研究原型。它以爱丁堡大学周边及邻近街区为试点，探索如何在步行地图中呈现可能影响出行体验的感官信息，让行人能结合自己的偏好比较路线。

**这个 Demo 只实现了气味方面的数据建模、地图呈现和路线比较。** 界面中的噪声、光线和开阔度选项仍处于概念演示阶段，尚未建立数据模型，也不参与路线评分。地点搜索、地图浏览、设施查询和常规步行导航提供试用所需的基础功能。无台阶通行尚未核验。

### 数据来源与取样

气味模型使用 **2026 年 12 月 8 日**的 OpenStreetMap（OSM）数据快照。选取范围为北纬 **55.936°–55.951°**、西经 **3.227°–3.182°**，包括爱丁堡大学周边以及 Haymarket、Dalry、Fountainbridge 和 Tollcross 等街区。这两个经纬度区间界定的是**数据提取范围**，下表中以米为单位的半径则用于计算**单个来源周边的区域**。

取样依据是场所用途和设施标签。餐馆、咖啡馆等是按用途识别的场所，垃圾桶和垃圾投放点则是公共设施。表中的数量是实际进入模型的**来源点记录数**。

| 场所或设施 | OSM 标签 | 纳入数量 | 筛选半径 |
| --- | --- | ---: | ---: |
| 餐馆 | `amenity=restaurant` | 275 | 3 m |
| 快餐店 | `amenity=fast_food` | 149 | 3 m |
| 美食广场 | `amenity=food_court` | 0 | 3 m |
| 咖啡馆 | `amenity=cafe` | 249 | 6 m |
| 烘焙店 | `shop=bakery` | 12 | 6 m |
| 化妆品店 | `shop=cosmetics` | 2 | 5 m |
| 香水店 | `shop=perfumery` | 0 | 5 m |
| 公共垃圾桶 | `amenity=waste_basket` | 156 | 10 m |
| 垃圾投放或收集点 | `amenity=waste_disposal` | 72 | 10 m |
| 垃圾转运站 | `amenity=waste_transfer_station` | 0 | 10 m |
| 指定吸烟区 | `amenity=smoking_area` 或 `smoking=dedicated` | 0 | 10 m |
| **合计** | | **915** | |

零条记录表示该标签在本次提取结果中没有匹配项。OSM 的标注覆盖会影响结果，尤其是入口、垃圾设施和吸烟区等经常缺少完整记录的对象。

#### 怎样给场所确定位置

每条记录用一个点作为计算起点。对于店铺，如果场所点本身标注为入口，或其所在建筑只有一个可识别的入口且只匹配到一家店铺，就采用该入口。这样做是为了让计算位置尽可能接近行人会经过的地方。其余记录采用 OSM 标注的位置，面状记录在缺少合适点位时采用要素中心。当前共使用 **45 个入口、867 个地图点位和 3 个要素中心**。这些点位未经过逐一实地核验，入口也可能与实际排风口或气味产生位置有距离。

### 气味区域怎样计算

对任意位置 `x`，设 `dᵢ(x)` 是它到第 `i` 个来源点的距离（米），`hᵢ` 是上表对应类别的筛选半径（米）。第 `i` 个来源的贡献采用二维四次核函数（biweight kernel）。

![二维四次核。距离小于半径时，Kᵢ(x) = 3/(πhᵢ²) × [1 − (dᵢ(x)/hᵢ)²]²。距离达到或超过半径时，贡献为零。D(x) 为所有来源贡献之和。](assets/odour-kernel.svg)

1. **距离决定贡献。** 来源点处的分数最高，随距离平滑下降，在半径边界恰好降到零。举例来说，咖啡馆的半径是 6 m。在距来源点 3 m 处，单点贡献是该来源中心值的 `[1 − (3/6)²]² = 56.25%`。到 6 m 处，贡献为零。
2. **重叠区域累加。** 同一个位置如果靠近多个来源，会把各来源的贡献相加。地图填色反映这个总分。在连续平面上，`D(x) > 0` 的区域就是各来源筛选圆盘内部的并集。
3. **栅格生成实际边界。** 地图以约 **1 m × 1 m** 的单元计算，在每格中心求 `D(x)`，保留分数大于零的单元，再沿这些单元的外露边绘制轮廓。颜色用于区分模型分数，边界的细小阶梯来自栅格。每个栅格单元的尺寸只代表计算分辨率。

#### 为什么选这种方法

- **把范围与邻近程度都呈现出来。** 半径限定每个来源参与计算的范围。平滑衰减可以区分紧贴入口与从边缘经过的情况，重叠处也能反映多个来源共同影响模型分数。
- **让不同半径的来源有可比较的总权重。** 系数 `3/(πhᵢ²)` 使每个来源的核函数在二维连续平面上的积分为 1。扩大半径会把同样的总权重分布到更大范围，中心分值随之下降。半径较大的类别并未被假定为气味更强。
- **让原型参数容易核对和调整。** 3、5、6、10 m 是当前 Demo 的人工筛选参数，用于演示不同类别在街道尺度下的局部缓冲范围。它们来自设计设定，尚未由现场测量或文献中的通用扩散距离校准。模型目前没有为各来源加入单独的排放强度权重。

二维四次核用于空间点模式平滑。Gatrell 等人（1996，第 260 页）给出了固定带宽的空间核估计，Bivand 等人（2013，第 7.4 节，第 185 页）给出了标准化的二维核函数。Senseway 按来源类别设置带宽，并用叠加结果计算路线的接近程度。3–10 m 半径与路线筛选阈值是本项目的设定。 [参考文献](#references--参考文献)

### 气味分数怎样参与路线比较

Mapbox 提供常规步行路线。开启 **Avoid strong smells** 后，Senseway 检查有限数量的备选路线，包括最多两条较大范围的绕行，以及围绕常规路线中得分较高的路段尝试的最多八条局部绕行。

系统将路线拆成最长约 1 m 的小段，在各段中点计算 `D(x)`，再乘以该段长度并相加，得到路线总分 `S ≈ Σⱼ D(xⱼ) Δℓⱼ`。这个距离加权的总分会反映一段路线在潜在来源附近经过了多远。只有备选路线的总分**比常规路线低超过 10%**，且预计多走**不超过 5 分钟**时，才会作为低气味备选。评分要求路线落在提取边界向内缩约 10 m 的范围内，为边界外可能遗漏的来源留出余量。

### 如何解读结果

模型反映的是**与已标注潜在气味源的接近程度**。它没有使用实时气味测量，也未纳入风向、风速、营业时间、排风位置、建筑遮挡或个体对气味的不同敏感度。低分路线是本次检查中模型分数较低的选择，实际体验仍随时间、街道条件和个人感受变化。下一步可在不同时段进行实地步行记录，核查来源位置并据此调整半径与评分参数。

## English

### Research question and demo scope

Senseway is an inclusive design research prototype for walking around the University of Edinburgh and nearby neighbourhoods. It explores how walking maps can present sensory information so that people can compare routes in light of their own preferences.

**Odour is the only sensory dimension implemented in this demo.** It has a data model, a map layer and route comparison. Noise, lighting and openness are still interface concepts. They have no data models and play no part in route scoring. Place search, map browsing, facility information and standard walking directions support the demo. Routes have yet to be verified for step-free access.

### Source data and selection

The model uses an OpenStreetMap (OSM) snapshot dated **8 December 2026**. Its bounds are **55.936°–55.951° N** and **3.227°–3.182° W**, covering the university area and neighbourhoods including Haymarket, Dalry, Fountainbridge and Tollcross. The coordinates define the **data collection area**. The screening radius defines the **area around each individual source** in the model.

The sample includes places identified by their mapped use and facilities such as waste baskets. Counts are the **source records included in the model**.

| Place or facility | OSM tag | Records | Screening radius |
| --- | --- | ---: | ---: |
| Restaurant | `amenity=restaurant` | 275 | 3 m |
| Fast-food outlet | `amenity=fast_food` | 149 | 3 m |
| Food court | `amenity=food_court` | 0 | 3 m |
| Café | `amenity=cafe` | 249 | 6 m |
| Bakery | `shop=bakery` | 12 | 6 m |
| Cosmetics shop | `shop=cosmetics` | 2 | 5 m |
| Perfumery | `shop=perfumery` | 0 | 5 m |
| Public waste basket | `amenity=waste_basket` | 156 | 10 m |
| Waste disposal or collection point | `amenity=waste_disposal` | 72 | 10 m |
| Waste transfer station | `amenity=waste_transfer_station` | 0 | 10 m |
| Designated smoking area | `amenity=smoking_area` or `smoking=dedicated` | 0 | 10 m |
| **Total** | | **915** | |

A zero count means the extraction returned no matching record. Coverage depends on OSM mapping, especially for entrances, waste facilities and designated smoking areas.

Each record is represented by a point. A shop uses an entrance when its mapped point is itself tagged as one, or when a single identifiable building entrance can be matched to a single shop. This brings the modelled position closer to where a pedestrian may pass. Other records use the mapped point or, for a mapped area without a suitable point, the feature centre. The snapshot uses **45 entrances, 867 mapped points and 3 feature centres**. These locations await field verification and may differ from the actual position of an exhaust vent or other odour release point.

### Calculating the odour areas

For a location `x`, let `dᵢ(x)` be its distance in metres from source `i`, and let `hᵢ` be the category-specific screening radius in metres. Each source contributes a two-dimensional biweight kernel.

![Two-dimensional quartic kernel. Within the radius, Kᵢ(x) = 3/(πhᵢ²) × [1 − (dᵢ(x)/hᵢ)²]². At or beyond the radius it is zero. D(x) sums the source contributions.](assets/odour-kernel.svg)

1. **Distance controls the contribution.** The score peaks at the source, falls smoothly and reaches zero at the radius. For a café with a 6 m radius, its contribution at 3 m is 56.25% of its value at the source. At 6 m it is zero.
2. **Overlapping contributions add together.** When a location is within range of several sources, the map colour reflects the sum. On a continuous plane, the positive area is the union of the interiors of the screening discs.
3. **The visible outline comes from a grid.** The map evaluates the score at the centre of each approximately **1 m × 1 m** cell, retains cells with a positive score and outlines their exposed edges. The grid accounts for small steps along the outline. Cell size describes computational resolution.

The cutoff keeps each source local, while smooth decay distinguishes passing immediately by an entrance from skirting the edge of its area. The factor `3/(πhᵢ²)` gives each kernel a total integral of 1 on a continuous plane. Increasing the radius spreads the same weight over more space and lowers the peak. The 3, 5, 6 and 10 m radii are manually chosen demo parameters for street-scale screening. They await calibration against field observations. The prototype assigns no separate emissions weight to individual sources.

The quartic kernel is used in spatial point-pattern smoothing. Gatrell et al. (1996, p. 260) give the fixed-bandwidth spatial estimator, and Bivand et al. (2013, §7.4, p. 185) give the standardised two-dimensional kernel. Senseway assigns bandwidths by source category and uses the summed scores to compare routes. The 3–10 m radii and route selection thresholds are specific to this demo. [References](#references--参考文献)

### Comparing walking routes

Mapbox provides a baseline walking route. With **Avoid strong smells** enabled, Senseway checks a limited set of alternatives, including up to two broader detours and up to eight local detours around sections of the baseline with higher scores.

The model divides each route into intervals of up to approximately 1 m, evaluates `D(x)` at each midpoint and multiplies by interval length. Adding those contributions gives the route score `S ≈ Σⱼ D(xⱼ) Δℓⱼ`. This accounts for how far a route travels near mapped sources. A lower-odour alternative must score **more than 10% below** the baseline and add **no more than five minutes** of estimated walking time. Routes are scored within an approximately 10 m inset from the extraction boundary to allow for unmapped sources beyond it.

### Interpreting the result

The scores describe **proximity to mapped potential odour sources**. The model uses no live odour measurements and does not account for wind, operating hours, ventilation outlets, building obstructions or individual sensitivity. A lower score identifies the lower-scoring option among the routes checked. Walking observations at different times could help verify source positions and refine the radii and scoring assumptions.

## References · 参考文献

- Gatrell, A. C., Bailey, T. C., Diggle, P. J., & Rowlingson, B. S. (1996). Spatial point pattern analysis and its application in geographical epidemiology. *Transactions of the Institute of British Geographers*, 21(1), 256–274. [论文 · Article](https://eprints.lancs.ac.uk/id/eprint/19531/) · [全文第 260 页 · Full text, p. 260](https://fenix.ciencias.ulisboa.pt/downloadFile/281612415665591/point_epidemology.pdf#page=5)
- Bivand, R. S., Pebesma, E., & Gómez-Rubio, V. (2013). *Applied Spatial Data Analysis with R* (2nd ed.). Springer. §7.4, p. 185. [章节 DOI · Chapter DOI](https://doi.org/10.1007/978-1-4614-7618-4_7) · [二维四次核公式 · Two-dimensional quartic kernel](https://hscharf.sdsu.edu/teaching/spatiotemporal/ASDAR_ch_7.pdf#page=13)

---

[Map platform · 地图平台 — Mapbox](https://www.mapbox.com/)
[Data attribution · 数据署名 — © OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright)
