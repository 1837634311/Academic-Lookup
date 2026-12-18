import type { SpecialDomainMeaning } from "./types.ts";

/**
 * 有道词典专业释义常用学科分类（参照 GB/T 13745 学科分类标准）。
 */
export const YOUDAO_ACADEMIC_DOMAINS: readonly string[] = [
  "计算机科学技术",
  "电子与通信技术",
  "信息与系统科学",
  "物理学",
  "数学",
  "统计学",
  "化学",
  "化学工程",
  "生物学",
  "医药科学",
  "材料科学",
  "机械工程",
  "动力与电气工程",
  "能源科学技术",
  "土木建筑工程",
  "交通运输工程",
  "航空航天科学技术",
  "地球科学",
  "环境科学技术",
  "力学",
  "测绘科学技术",
  "冶金工程技术",
  "矿山工程技术",
  "核科学技术",
  "水利工程",
  "安全科学技术",
  "天文学",
  "农学",
  "林学",
  "畜牧兽医科学",
  "水产学",
  "食品科学技术",
  "纺织科学技术",
  "心理学",
  "经济学",
  "管理学",
  "法学",
  "教育学",
  "语言学",
  "文学",
  "艺术学",
  "历史学",
  "哲学",
  "政治学",
  "社会学",
  "体育",
  "新闻学与传播学",
  "图书馆情报与文献学",
];

/**
 * 按用户偏好的学科顺序拆分为「常用领域」与「其他领域」。
 */
export function splitSpecialDomains(
  domains: readonly SpecialDomainMeaning[],
  preferredMajors: readonly string[],
): { preferred: SpecialDomainMeaning[]; others: SpecialDomainMeaning[] } {
  const byMajor = new Map<string, SpecialDomainMeaning>();
  for (const domain of domains) {
    byMajor.set(domain.major, domain);
  }

  const preferred: SpecialDomainMeaning[] = [];
  const preferredSet = new Set<string>();

  for (const major of preferredMajors) {
    if (preferredSet.has(major)) continue;
    const matched = byMajor.get(major);
    if (matched) {
      preferred.push(matched);
      preferredSet.add(major);
    }
  }

  const others: SpecialDomainMeaning[] = [];
  for (const domain of domains) {
    if (!preferredSet.has(domain.major)) {
      others.push(domain);
    }
  }

  return { preferred, others };
}
