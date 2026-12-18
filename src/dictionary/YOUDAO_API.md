# 有道词典 API 说明文档

本文档记录 `src/dictionary/youdao.ts` 所对接的有道词典公开非认证接口，包括原始请求链接、请求头、查询参数、响应结构与本项目的数据字段映射关系。

---

## 1. 词典查询接口（`jsonapi`）

### 1.1 原始请求链接

- **请求方法**：`GET`
- **基础地址**：`https://dict.youdao.com/jsonapi`
- **请求头**：`Accept: application/json`

**原始构造形式（以查询 `matrix` 为例）**：

```text
https://dict.youdao.com/jsonapi?jsonversion=2&client=mobile&q=matrix&dicts={"count":99,"dicts":[["ec","special","simple","aiDefinition","blng_sents_part"]]}
```

**URL 编码后的实际请求链接**：

```text
https://dict.youdao.com/jsonapi?jsonversion=2&client=mobile&q=matrix&dicts=%7B%22count%22%3A99%2C%22dicts%22%3A%5B%5B%22ec%22%2C%22special%22%2C%22simple%22%2C%22aiDefinition%22%2C%22blng_sents_part%22%5D%5D%7D
```

### 1.2 查询参数说明

| 参数名 | 示例值 / 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `jsonversion` | `2` | 是 | 返回 JSON 协议版本号，固定为 `"2"`。 |
| `client` | `mobile` | 是 | 客户端标识，固定使用 `"mobile"` 以获取精简且包含 AI 释义的聚合结构。 |
| `q` | `matrix` | 是 | 待查询词条。由 `normalizeQuery()` 去除首尾空白并将连续空白折叠为单个空格；为空时本地直接抛出异常。 |
| `dicts` | `{"count":99,"dicts":[["ec","special","simple","aiDefinition","blng_sents_part"]]}` | 是 | 指定服务端按需返回的词典模块集合，避免拉取无关大字段。 |

### 1.3 `dicts` 模块清单与字段映射

本项目仅请求以下 5 个有道子词典模块，并在 `parseYoudaoResponse()` 中将其映射为 `WordLookupResult`：

| `dicts` 模块名 | 原始 JSON 路径示例 | 映射目标字段 | 用途说明 |
| :--- | :--- | :--- | :--- |
| `simple` | `data.simple.word[0]` (`return-phrase` / `usphone` / `ukphone`) | `word`、`phonetic.us`、`phonetic.uk` | 提供词条规范写法及美音/英音音标（优先于 `ec` 中的同名字段）。 |
| `ec` | `data.ec.exam_type`、`data.ec.word[0].trs[].tr[].l.i` | `examTypes`、`basicMeanings` | 提供考纲标签（去重）以及分条基础中文释义（由 `parseBasicMeaning()` 拆分 `pos` 词性与释义正文）。 |
| `special` | `data.special.total`、`data.special.entries[].entry` (`major` / `trs[].tr`) | `specialDomains`、`specialTotalPapers` | 提供按学科（`major`）聚合的专业术语翻译 `nat` 与论文引用次数 `cite`，按引用次数降序排列并支持 `includeExamples` 解析 `engSent` / `chnSent` / `docTitle`。 |
| `aiDefinition` | `data.aiDefinition.words[0]` (`word` / `content` / `type` / `suggest`) | `aiDefinition` | 提供有道 AI 释义原文 `rawContent`（保留 `<span class="highlight-important">...</span>` 高亮片段）、去标签文本 `content` 及提取出的 `highlights` 数组。 |
| `blng_sents_part` | `data.blng_sents_part["sentence-pair"][]` (`sentence` / `sentence-eng` / `sentence-translation` / `source`) | `bilingualExamples` | 提供双语例句，默认最多截取 3 句（`DEFAULT_MAX_BILINGUAL_EXAMPLES = 3`）。 |

### 1.4 响应解析兼容性说明

1. **单对象与数组混用**：有道 `jsonapi` 部分字段来源于 XML 转 JSON，当子项只有 1 条时（如 `ec.word`、`trs`、`special.entries`、`blng_sents_part["sentence-pair"]`），可能直接返回对象而非单元素数组。源码统一通过 `toArray()` 归一化处理。
2. **空块表现**：当单词没有专业领域释义或 AI 释义时，对应字段可能为空字符串（`""`）而非对象，源码通过 `isRecord()` 防护跳过。
3. **HTML 安全清理**：`aiDefinition.rawContent` 中的 `<span class="highlight-important">` 与 Markdown 粗体/列表由 `src/ui/ai-markdown.ts` 的 `parseAiDefinitionBlocks()` 解析为结构化 AST 块，在界面层全部使用 `textContent` 构建 DOM，不使用 `innerHTML`。

---

## 2. 单词发音接口（`dictvoice`）

### 2.1 原始请求链接

- **请求方法**：`GET`
- **基础地址**：`https://dict.youdao.com/dictvoice`

**美音请求示例（`type=2`）**：

```text
https://dict.youdao.com/dictvoice?audio=monitor&type=2
```

**英音请求示例（`type=1`）**：

```text
https://dict.youdao.com/dictvoice?audio=monitor&type=1
```

### 2.2 查询参数说明

| 参数名 | 取值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `audio` | URL 编码后的英文单词或短语 | 是 | 与查词相同先做空格规范化，再经 `encodeURIComponent()` 编码。 |
| `type` | `1`（英音 UK）或 `2`（美音 US） | 是 | `buildYoudaoAudioUrl(word, accent)` 默认 `accent = "us"`，映射为 `type=2`。 |

### 2.3 响应与 Zotero 端播放实现

- **典型响应**：`HTTP 200 OK`，`Content-Type: audio/mpeg`，响应体为标准 MP3（ID3v2）音频流。
- **Zotero 阅读器播放机制**：Zotero PDF 阅读器 iframe 存在 CSP 限制，直接将外部音频链接写入页面 `<audio>` 会被拦截。参照 `zotero-pdf-translate` 的实现方式，`adapters/zotero/controller.ts` 通过 `Zotero.getMainWindow().Audio` 在主窗口作用域直接实例化 `new AudioCtor(url)` 并调用 `.play()`（同时在重播时先暂停上一个未播完的实例）。

---

## 3. 相关源码位置

| 文件 | 职责与核心导出 |
| :--- | :--- |
| [youdao.ts](youdao.ts) | `YOUDAO_JSONAPI_URL`、`YOUDAO_DICTS_CONFIG`、`buildYoudaoLookupUrl`、`buildYoudaoAudioUrl`、`parseYoudaoResponse`、`lookupWord` |
| [domains.ts](domains.ts) | `YOUDAO_ACADEMIC_DOMAINS`（48 个学科分类）、`splitSpecialDomains` |
| [types.ts](types.ts) | `WordLookupResult`、`WordPhonetic`、`BasicMeaning`、`SpecialDomainMeaning`、`BilingualExample`、`AiDefinition`、`LookupOptions` |
| [../ui/ai-markdown.ts](../ui/ai-markdown.ts) | `parseAiDefinitionBlocks`、`AiContentBlock`、`InlineSegment` |
