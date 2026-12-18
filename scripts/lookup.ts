import { lookupWord } from "../src/index.ts";

const args = Bun.argv.slice(2);
let includeExamples = false;
let asJson = false;
const wordTokens: string[] = [];

for (const arg of args) {
  if (arg === "--examples") {
    includeExamples = true;
  } else if (arg === "--json") {
    asJson = true;
  } else {
    wordTokens.push(arg);
  }
}

const query = wordTokens.join(" ").trim();
if (!query) {
  console.error("Usage: bun run lookup <word...> [--examples] [--json]");
  process.exit(1);
}

const result = await lookupWord(query, { includeExamples });

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

if (!result.found) {
  console.log(`未找到「${result.query}」的释义。`);
  process.exit(0);
}

const phonetics: string[] = [];
if (result.phonetic?.us) phonetics.push(`US /${result.phonetic.us}/`);
if (result.phonetic?.uk) phonetics.push(`UK /${result.phonetic.uk}/`);

console.log(
  phonetics.length > 0 ? `${result.word}  (${phonetics.join("  ")})` : result.word,
);

if (result.examTypes.length > 0) {
  console.log(`考试标签: ${result.examTypes.join(" / ")}`);
}

console.log("\n[基础释义]");
if (result.basicMeanings.length === 0) {
  console.log("  (无)");
} else {
  for (const item of result.basicMeanings) {
    console.log(`  - ${item.raw}`);
  }
}

console.log(
  result.specialTotalPapers
    ? `\n[专业领域] (论文统计样本: ${result.specialTotalPapers})`
    : "\n[专业领域]",
);
if (result.specialDomains.length === 0) {
  console.log("  (无)");
} else {
  for (const domain of result.specialDomains) {
    const termsSummary = domain.terms
      .map((t) => (t.citeCount > 0 ? `${t.term} (引用 ${t.citeCount})` : t.term))
      .join("；");
    console.log(`  [${domain.major}] ${termsSummary}`);

    if (includeExamples) {
      for (const term of domain.terms) {
        if (!term.example) continue;
        if (term.example.en) console.log(`    EN: ${term.example.en}`);
        if (term.example.zh) console.log(`    ZH: ${term.example.zh}`);
        if (term.example.docTitle) console.log(`    来源: ${term.example.docTitle}`);
      }
    }
  }
}

if (result.bilingualExamples.length > 0) {
  console.log("\n[双语例句]");
  for (const [idx, ex] of result.bilingualExamples.entries()) {
    console.log(`  ${idx + 1}. ${ex.en}`);
    console.log(`     ${ex.zh}`);
  }
}

if (result.aiDefinition) {
  console.log("\n[AI 释义]");
  console.log(result.aiDefinition.content);
}
