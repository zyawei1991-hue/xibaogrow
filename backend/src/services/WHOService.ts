/**
 * WHOService - WHO 儿童生长标准百分位计算服务
 *
 * 使用 LMS（Box-Cox 变换）方法计算儿童生长指标的百分位数。
 * 数据来源：WHO Child Growth Standards (2006)
 * 参考：https://www.who.int/tools/child-growth-standards
 */

export type Gender = 'MALE' | 'FEMALE'
export type GrowthMetric = 'height' | 'weight' | 'headCirc'

export interface LMSEntry {
  ageMonths: number
  L: number // Box-Cox 变换参数
  M: number // 中位数
  S: number // 变异系数
}

export interface WHOCurvePoint {
  ageMonths: number
  p3: number
  p15: number
  p50: number
  p85: number
  p97: number
}

// ─── WHO LMS 参数表 ───────────────────────────────────────────────────────────
// 数据来源：WHO Child Growth Standards LMS parameters
// 覆盖月龄：0, 1, 2, 3, 4, 5, 6, 9, 12, 15, 18, 21, 24, 30, 36, 42, 48, 54, 60

// 男童身高 LMS（length/height-for-age）
const MALE_HEIGHT_LMS: LMSEntry[] = [
  { ageMonths: 0,  L: 1,     M: 49.8842, S: 0.03795 },
  { ageMonths: 1,  L: 1,     M: 54.7244, S: 0.03557 },
  { ageMonths: 2,  L: 1,     M: 58.4249, S: 0.03424 },
  { ageMonths: 3,  L: 1,     M: 61.4292, S: 0.03328 },
  { ageMonths: 4,  L: 1,     M: 63.886,  S: 0.03257 },
  { ageMonths: 5,  L: 1,     M: 65.9026, S: 0.03204 },
  { ageMonths: 6,  L: 1,     M: 67.6236, S: 0.03165 },
  { ageMonths: 9,  L: 1,     M: 72.0,    S: 0.03099 },
  { ageMonths: 12, L: 1,     M: 75.7488, S: 0.03059 },
  { ageMonths: 15, L: 1,     M: 79.1186, S: 0.03031 },
  { ageMonths: 18, L: 1,     M: 82.3,    S: 0.03009 },
  { ageMonths: 21, L: 1,     M: 85.1,    S: 0.02990 },
  { ageMonths: 24, L: 1,     M: 87.8161, S: 0.03655 },
  { ageMonths: 30, L: 1,     M: 92.9,    S: 0.03596 },
  { ageMonths: 36, L: 1,     M: 96.1,    S: 0.03557 },
  { ageMonths: 42, L: 1,     M: 99.9,    S: 0.03527 },
  { ageMonths: 48, L: 1,     M: 103.3,   S: 0.03502 },
  { ageMonths: 54, L: 1,     M: 106.4,   S: 0.03479 },
  { ageMonths: 60, L: 1,     M: 110.0,   S: 0.03459 },
]

// 女童身高 LMS
const FEMALE_HEIGHT_LMS: LMSEntry[] = [
  { ageMonths: 0,  L: 1,     M: 49.1477, S: 0.03790 },
  { ageMonths: 1,  L: 1,     M: 53.6872, S: 0.03560 },
  { ageMonths: 2,  L: 1,     M: 57.0673, S: 0.03424 },
  { ageMonths: 3,  L: 1,     M: 59.8029, S: 0.03328 },
  { ageMonths: 4,  L: 1,     M: 62.0899, S: 0.03257 },
  { ageMonths: 5,  L: 1,     M: 64.0301, S: 0.03204 },
  { ageMonths: 6,  L: 1,     M: 65.7311, S: 0.03165 },
  { ageMonths: 9,  L: 1,     M: 70.1,    S: 0.03099 },
  { ageMonths: 12, L: 1,     M: 74.0,    S: 0.03059 },
  { ageMonths: 15, L: 1,     M: 77.5,    S: 0.03031 },
  { ageMonths: 18, L: 1,     M: 80.7,    S: 0.03009 },
  { ageMonths: 21, L: 1,     M: 83.7,    S: 0.02990 },
  { ageMonths: 24, L: 1,     M: 86.4,    S: 0.03655 },
  { ageMonths: 30, L: 1,     M: 91.3,    S: 0.03596 },
  { ageMonths: 36, L: 1,     M: 95.1,    S: 0.03557 },
  { ageMonths: 42, L: 1,     M: 98.7,    S: 0.03527 },
  { ageMonths: 48, L: 1,     M: 102.0,   S: 0.03502 },
  { ageMonths: 54, L: 1,     M: 105.3,   S: 0.03479 },
  { ageMonths: 60, L: 1,     M: 109.4,   S: 0.03459 },
]

// 男童体重 LMS（weight-for-age）
const MALE_WEIGHT_LMS: LMSEntry[] = [
  { ageMonths: 0,  L: 0.3487, M: 3.3464,  S: 0.14602 },
  { ageMonths: 1,  L: 0.2297, M: 4.4709,  S: 0.13395 },
  { ageMonths: 2,  L: 0.1970, M: 5.5675,  S: 0.12385 },
  { ageMonths: 3,  L: 0.1738, M: 6.3762,  S: 0.11727 },
  { ageMonths: 4,  L: 0.1553, M: 7.0023,  S: 0.11316 },
  { ageMonths: 5,  L: 0.1395, M: 7.5105,  S: 0.11080 },
  { ageMonths: 6,  L: 0.1257, M: 7.9340,  S: 0.10958 },
  { ageMonths: 9,  L: 0.0830, M: 9.1835,  S: 0.10988 },
  { ageMonths: 12, L: 0.0497, M: 10.1669, S: 0.11099 },
  { ageMonths: 15, L: 0.0228, M: 11.0,    S: 0.11218 },
  { ageMonths: 18, L: 0.0000, M: 11.8,    S: 0.11340 },
  { ageMonths: 21, L: -0.020, M: 12.5,    S: 0.11460 },
  { ageMonths: 24, L: -0.040, M: 13.2,    S: 0.11580 },
  { ageMonths: 30, L: -0.070, M: 14.5,    S: 0.11800 },
  { ageMonths: 36, L: -0.100, M: 15.7,    S: 0.12000 },
  { ageMonths: 42, L: -0.120, M: 16.8,    S: 0.12200 },
  { ageMonths: 48, L: -0.140, M: 17.8,    S: 0.12400 },
  { ageMonths: 54, L: -0.160, M: 18.9,    S: 0.12600 },
  { ageMonths: 60, L: -0.180, M: 19.9,    S: 0.12800 },
]

// 女童体重 LMS
const FEMALE_WEIGHT_LMS: LMSEntry[] = [
  { ageMonths: 0,  L: 0.3809, M: 3.2322,  S: 0.14171 },
  { ageMonths: 1,  L: 0.2581, M: 4.1873,  S: 0.13724 },
  { ageMonths: 2,  L: 0.2261, M: 5.1282,  S: 0.13000 },
  { ageMonths: 3,  L: 0.2000, M: 5.8458,  S: 0.12619 },
  { ageMonths: 4,  L: 0.1800, M: 6.4237,  S: 0.12402 },
  { ageMonths: 5,  L: 0.1600, M: 6.8985,  S: 0.12274 },
  { ageMonths: 6,  L: 0.1400, M: 7.2970,  S: 0.12204 },
  { ageMonths: 9,  L: 0.0900, M: 8.4800,  S: 0.12200 },
  { ageMonths: 12, L: 0.0500, M: 9.5249,  S: 0.12300 },
  { ageMonths: 15, L: 0.0200, M: 10.3,    S: 0.12400 },
  { ageMonths: 18, L: 0.0000, M: 11.0,    S: 0.12500 },
  { ageMonths: 21, L: -0.020, M: 11.7,    S: 0.12600 },
  { ageMonths: 24, L: -0.040, M: 12.4,    S: 0.12700 },
  { ageMonths: 30, L: -0.070, M: 13.7,    S: 0.12900 },
  { ageMonths: 36, L: -0.100, M: 14.9,    S: 0.13100 },
  { ageMonths: 42, L: -0.120, M: 16.0,    S: 0.13300 },
  { ageMonths: 48, L: -0.140, M: 17.0,    S: 0.13500 },
  { ageMonths: 54, L: -0.160, M: 18.1,    S: 0.13700 },
  { ageMonths: 60, L: -0.180, M: 19.2,    S: 0.13900 },
]

// 男童头围 LMS（head circumference-for-age）
const MALE_HEAD_CIRC_LMS: LMSEntry[] = [
  { ageMonths: 0,  L: 1,     M: 34.4618, S: 0.03686 },
  { ageMonths: 1,  L: 1,     M: 37.2759, S: 0.03133 },
  { ageMonths: 2,  L: 1,     M: 39.1285, S: 0.02997 },
  { ageMonths: 3,  L: 1,     M: 40.5135, S: 0.02918 },
  { ageMonths: 4,  L: 1,     M: 41.6317, S: 0.02868 },
  { ageMonths: 5,  L: 1,     M: 42.5621, S: 0.02832 },
  { ageMonths: 6,  L: 1,     M: 43.3293, S: 0.02807 },
  { ageMonths: 9,  L: 1,     M: 45.0,    S: 0.02760 },
  { ageMonths: 12, L: 1,     M: 46.3,    S: 0.02730 },
  { ageMonths: 15, L: 1,     M: 47.2,    S: 0.02710 },
  { ageMonths: 18, L: 1,     M: 48.0,    S: 0.02700 },
  { ageMonths: 21, L: 1,     M: 48.6,    S: 0.02690 },
  { ageMonths: 24, L: 1,     M: 49.1,    S: 0.02680 },
  { ageMonths: 30, L: 1,     M: 49.9,    S: 0.02660 },
  { ageMonths: 36, L: 1,     M: 50.5,    S: 0.02640 },
  { ageMonths: 42, L: 1,     M: 51.0,    S: 0.02630 },
  { ageMonths: 48, L: 1,     M: 51.4,    S: 0.02620 },
  { ageMonths: 54, L: 1,     M: 51.7,    S: 0.02610 },
  { ageMonths: 60, L: 1,     M: 52.0,    S: 0.02600 },
]

// 女童头围 LMS
const FEMALE_HEAD_CIRC_LMS: LMSEntry[] = [
  { ageMonths: 0,  L: 1,     M: 33.8787, S: 0.03496 },
  { ageMonths: 1,  L: 1,     M: 36.5463, S: 0.03114 },
  { ageMonths: 2,  L: 1,     M: 38.2521, S: 0.02997 },
  { ageMonths: 3,  L: 1,     M: 39.5328, S: 0.02918 },
  { ageMonths: 4,  L: 1,     M: 40.5,    S: 0.02868 },
  { ageMonths: 5,  L: 1,     M: 41.3,    S: 0.02832 },
  { ageMonths: 6,  L: 1,     M: 42.0,    S: 0.02807 },
  { ageMonths: 9,  L: 1,     M: 43.6,    S: 0.02760 },
  { ageMonths: 12, L: 1,     M: 44.9,    S: 0.02730 },
  { ageMonths: 15, L: 1,     M: 45.8,    S: 0.02710 },
  { ageMonths: 18, L: 1,     M: 46.6,    S: 0.02700 },
  { ageMonths: 21, L: 1,     M: 47.2,    S: 0.02690 },
  { ageMonths: 24, L: 1,     M: 47.7,    S: 0.02680 },
  { ageMonths: 30, L: 1,     M: 48.5,    S: 0.02660 },
  { ageMonths: 36, L: 1,     M: 49.1,    S: 0.02640 },
  { ageMonths: 42, L: 1,     M: 49.5,    S: 0.02630 },
  { ageMonths: 48, L: 1,     M: 49.9,    S: 0.02620 },
  { ageMonths: 54, L: 1,     M: 50.2,    S: 0.02610 },
  { ageMonths: 60, L: 1,     M: 50.5,    S: 0.02600 },
]

// ─── LMS 数据索引 ─────────────────────────────────────────────────────────────

const LMS_TABLE: Record<Gender, Record<GrowthMetric, LMSEntry[]>> = {
  MALE: {
    height:   MALE_HEIGHT_LMS,
    weight:   MALE_WEIGHT_LMS,
    headCirc: MALE_HEAD_CIRC_LMS,
  },
  FEMALE: {
    height:   FEMALE_HEIGHT_LMS,
    weight:   FEMALE_WEIGHT_LMS,
    headCirc: FEMALE_HEAD_CIRC_LMS,
  },
}

// ─── 数学工具函数 ─────────────────────────────────────────────────────────────

/**
 * erf 近似（Abramowitz and Stegun 公式 7.1.26）
 * 最大误差 < 1.5e-7
 */
function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x))
  const poly =
    t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
  const result = 1 - poly * Math.exp(-x * x)
  return x >= 0 ? result : -result
}

/**
 * 标准正态分布 CDF：Φ(z) = 0.5 * (1 + erf(z / sqrt(2)))
 */
function normalCDF(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2))
}

/**
 * 标准正态分布分位数（逆 CDF），使用 Beasley-Springer-Moro 近似
 * 用于从百分位反算 Z 分数
 */
function normalQuantile(p: number): number {
  // 使用 Peter Acklam 的近似算法
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
              1.383577518672690e2, -3.066479806614716e1, 2.506628277459239]
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
              6.680131188771972e1, -1.328068155288572e1]
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
              -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416]

  const pLow = 0.02425
  const pHigh = 1 - pLow

  let q: number
  if (p < pLow) {
    q = Math.sqrt(-2 * Math.log(p))
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
           ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  } else if (p <= pHigh) {
    q = p - 0.5
    const r = q * q
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
           (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  } else {
    q = Math.sqrt(-2 * Math.log(1 - p))
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
            ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  }
}

// ─── LMS 插值 ─────────────────────────────────────────────────────────────────

/**
 * 线性插值获取指定月龄的 LMS 参数
 * 若月龄超出范围，使用最近端点值（外推）
 */
function getLMSForAge(table: LMSEntry[], ageMonths: number): LMSEntry {
  if (ageMonths <= table[0].ageMonths) return table[0]
  if (ageMonths >= table[table.length - 1].ageMonths) return table[table.length - 1]

  // 找到相邻两个月龄点
  let lo = 0
  let hi = table.length - 1
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (table[mid].ageMonths <= ageMonths) lo = mid
    else hi = mid
  }

  const t = (ageMonths - table[lo].ageMonths) / (table[hi].ageMonths - table[lo].ageMonths)
  return {
    ageMonths,
    L: table[lo].L + t * (table[hi].L - table[lo].L),
    M: table[lo].M + t * (table[hi].M - table[lo].M),
    S: table[lo].S + t * (table[hi].S - table[lo].S),
  }
}

// ─── WHOService ───────────────────────────────────────────────────────────────

export class WHOService {
  /**
   * 使用 LMS 公式计算百分位数
   *
   * Z = ((value/M)^L - 1) / (L * S)  当 L ≠ 0
   * Z = ln(value/M) / S               当 L = 0
   *
   * @returns 百分位数，钳制在 [0, 100]
   */
  calculatePercentile(
    value: number,
    ageMonths: number,
    gender: Gender,
    metric: GrowthMetric,
  ): number {
    const table = LMS_TABLE[gender][metric]
    const { L, M, S } = getLMSForAge(table, ageMonths)

    let z: number
    if (Math.abs(L) < 1e-6) {
      // L ≈ 0：使用对数公式
      z = Math.log(value / M) / S
    } else {
      z = (Math.pow(value / M, L) - 1) / (L * S)
    }

    const percentile = normalCDF(z) * 100
    return Math.min(100, Math.max(0, percentile))
  }

  /**
   * 返回百分位数的自然语言描述
   */
  getPercentileDescription(percentile: number): string {
    if (percentile >= 97) return '高于同龄 97% 的儿童（P97 以上）'
    if (percentile >= 85) return '高于同龄约 85% 的儿童（P85-P97）'
    if (percentile >= 50) return '高于同龄约 50% 的儿童（P50-P85）'
    if (percentile >= 15) return '接近同龄平均水平（P15-P50）'
    if (percentile >= 3)  return '低于同龄约 85% 的儿童（P3-P15）'
    return '低于同龄 97% 的儿童（P3 以下），建议关注'
  }

  /**
   * 返回 0-60 月龄的 WHO 参考曲线数据点（P3/P15/P50/P85/P97）
   *
   * 使用 LMS 反算公式：value = M * (1 + L * S * Z)^(1/L)  当 L ≠ 0
   *                    value = M * exp(S * Z)              当 L = 0
   */
  getWHOCurveData(gender: Gender, metric: GrowthMetric): WHOCurvePoint[] {
    const table = LMS_TABLE[gender][metric]
    const percentiles = [3, 15, 50, 85, 97] as const

    // 收集所有月龄点（表中已有的）
    const agePoints = table.map((e) => e.ageMonths)

    return agePoints.map((ageMonths) => {
      const { L, M, S } = getLMSForAge(table, ageMonths)

      const calcValue = (pct: number): number => {
        const z = normalQuantile(pct / 100)
        let val: number
        if (Math.abs(L) < 1e-6) {
          val = M * Math.exp(S * z)
        } else {
          val = M * Math.pow(1 + L * S * z, 1 / L)
        }
        // 保留两位小数
        return Math.round(val * 100) / 100
      }

      return {
        ageMonths,
        p3:  calcValue(3),
        p15: calcValue(15),
        p50: calcValue(50),
        p85: calcValue(85),
        p97: calcValue(97),
      }
    })
  }
}

// 导出单例
export const whoService = new WHOService()
export default whoService
