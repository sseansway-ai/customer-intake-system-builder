# XLSX 无损导入导出与 OCR 图片安全

## 1. XLSX 无损导入

目标：将源工作簿的**全部工作表、表头、数据行与单元格值**原样导入，保留字段顺序、数据类型、数字格式、公式与超链接；业务映射作为独立一层，不破坏源数据保真。

### 流程

1. 上传 `.xlsx` / `.xlsm`，计算 SHA-256；相同文件直接返回既有批次（去重）。
2. 用 ExcelJS 遍历全部 sheet，逐单元格记录：地址、值、类型、数字格式、公式、超链接。
3. 写入 `import_batches` / `import_sheets` / `import_cells`。
4. 识别表头行，生成表头清单；异常（表头拼写、空表头、尾部备注行）写入 `import_anomalies`。
5. 按字段映射规则把数据行转为客户记录，写入 `import_customer_map`；无联系方式的行跳过映射但**保留原始单元格**。
6. 导入后逐单元格校验，汇总匹配数与差异数。

### 实测基准

对 `Customer List(1).xlsx`：2 工作表、50 表头、508 行、10,043 数据单元格，校验 10,093 单元格全部匹配、0 差异；映射 504 客户，4 行跳过，6 项异常。

### 原则

- 先原样存储，再业务映射；映射失败不影响源数据可还原。
- 文本以字符串写入，避免表格注入。
- 导入数据增量同步到云库对应 5 表。

## 2. Excel 导出

| 接口 | 说明 |
| --- | --- |
| `GET /api/export/customers?q=&stage=&source=&tag=` | 按当前筛选导出全部匹配客户（不受分页），含客户列表与导出说明 |
| `GET /api/export/import/:id` | 还原源工作簿（工作表、类型、数字格式、公式、超链接保真） |
| `GET /api/export/import/:id/report` | 校验报告（总览、工作表明细、异常清单、映射、未映射行） |

导出需登录，权限与读取数据一致。实测 507 客户导出约 130 KB；源工作簿还原 10,093 单元格与库内一致。

## 3. OCR 名片识别

- 引擎：Tesseract.js 6，本地识别，无外部 API Key；模型 `chi_sim.traineddata` + `eng.traineddata` 随源码置于 `data/tessdata/`（约 7.4 MB），可离线。
- 语言：`OCR_LANG=chi_sim+eng`（默认），支持 `chi_sim` / `eng`，前端可逐次覆盖；服务端白名单校验。
- 中文归一化：OCR 会在汉字间插入多余空格，先做 CJK 空格归一化，再按中英文标签与启发式规则映射字段。
- 字段映射：姓名/职位/公司/电话/手机/邮箱/网址/地址等，每个字段给置信度，前端高亮自动填充字段供人工校对。
- 接口：`GET /api/ocr/languages`（公开）、`POST /api/ocr/scan`（`lang` + `image`）、`POST /api/ocr/parse-text`。
- 精度边界：清晰印刷体效果好；手写或复杂版式必须人工校对。

## 4. 图片本地化与安全（关键）

图片资源只能来自本地已有文件，不接受任何外部 URL 或路径。

### 文件名校验 `safeCardImageName(value)`

仅允许本地裸文件名，白名单扩展名：`jpg` `jpeg` `png` `webp` `gif` `bmp`。拒绝：

- `http://` `https://` `//` 等协议相对/绝对 URL
- `../` 路径穿越
- 反斜杠 `\` 与路径分隔符 `/`
- 查询串 `?`、片段 `#`
- 控制字符与空字符
- 任何包含目录组件的输入

### 存储与读取

- 上传写入 `UPLOAD_DIR`（默认 `uploads/`）；数据库 `card_image` 只存校验后的裸文件名。
- `cardImagePath(name)` 必须把路径限定在 `uploads/` 内，拼接后再次校验解析路径前缀。
- `GET /uploads/:name` 需登录；非法文件名 400，文件缺失 404，存在才返回图片。
- 前端 `isLocalCardImage()` 校验后再设 `src`；`onerror` 显示 `.image-missing` 占位，不加载任何外部资源。
- 云库只存文件名与 OCR 文本，不存图片本体；云 Storage 不接入。

### 状态字段

`toPublicCustomer()` 输出 `card_image_available` 与 `card_image_reason`，让前端明确区分"无图""缺失""非法"，而不是静默空图。
