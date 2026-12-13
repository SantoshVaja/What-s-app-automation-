import ExcelJS from 'exceljs';
import { z } from 'zod';
import type { Product, ProductQuestion, ProductVariant } from '../shared/types.ts';

export const ProductQuestionSchema = z.object({
  key: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(300),
  type: z.enum(['choice', 'text', 'number']),
  required: z.boolean().default(true),
  options: z.array(z.string().trim().min(1)).optional(),
  min: z.number().int().min(0).optional(),
  max: z.number().int().min(1).optional(),
});

export const ProductVariantSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(120),
  skuSuffix: z.string().trim().min(1).max(40),
  attributes: z.record(z.string(), z.string()),
  priceDelta: z.number().default(0),
  stock: z.number().int().min(0),
});

export const ProductInputSchema = z.object({
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(80).default('General'),
  description: z.string().trim().max(1000).default(''),
  basePrice: z.number().min(0),
  currency: z.string().trim().min(3).max(6).default('USD'),
  stockQuantity: z.number().int().min(0),
  imageUrl: z.string().trim().max(500).default(''),
  variants: z.array(ProductVariantSchema).default([]),
  questionSchema: z.array(ProductQuestionSchema).default([]),
  active: z.boolean().default(true),
});

export function parseCsvText(csvContent: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvContent.length; i++) {
    const ch = csvContent[i];
    const next = csvContent[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length < 2) {
    return [];
  }

  const headers = nonEmpty[0].map((h) => h.trim().toLowerCase());
  const records: Array<Record<string, string>> = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const row = nonEmpty[i];
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) {
        record[header] = (row[idx] ?? '').trim();
      }
    });
    records.push(record);
  }
  return records;
}

function parseQuestionShorthand(raw: string): ProductQuestion[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    return z.array(ProductQuestionSchema).parse(parsed);
  }
  // Shorthand format: "Colour:choice:Black|White; Size:choice:S|M|L; Quantity:number"
  return trimmed
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [labelPart, typePart = 'text', optionsPart = ''] = part.split(':').map((s) => s.trim());
      const key = labelPart.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const type = typePart === 'choice' || typePart === 'number' ? typePart : 'text';
      const options =
        type === 'choice' && optionsPart
          ? optionsPart.split('|').map((o) => o.trim()).filter(Boolean)
          : undefined;
      return {
        key,
        label: labelPart,
        prompt:
          type === 'number'
            ? `How many / what ${labelPart.toLowerCase()} would you like?`
            : `Which ${labelPart.toLowerCase()} would you like?`,
        type,
        required: true,
        options,
        ...(type === 'number' ? { min: 1 } : {}),
      };
    });
}

function parseVariantsColumn(raw: string): ProductVariant[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed);
  return z.array(ProductVariantSchema).parse(parsed);
}

export function normalizeImportedRows(
  rawRows: Array<Record<string, unknown>>,
): {
  items: Array<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>;
  errors: Array<{ row: number; error: string }>;
} {
  const items: Array<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>> = [];
  const errors: Array<{ row: number; error: string }> = [];

  rawRows.forEach((raw, idx) => {
    try {
      const lower: Record<string, string> = {};
      for (const [k, v] of Object.entries(raw)) {
        lower[k.trim().toLowerCase()] = v === undefined || v === null ? '' : String(v).trim();
      }

      const sku = lower.sku;
      const name = lower.name || lower.product_name;
      const category = lower.category || 'General';
      const description = lower.description || '';
      const basePrice = Number(lower.base_price ?? lower.price ?? '0');
      const currency = (lower.currency || 'USD').toUpperCase();
      const stockQuantity = Number.parseInt(lower.stock_quantity ?? lower.stock ?? '0', 10);
      const activeRaw = (lower.active || 'true').toLowerCase();
      const active = !['false', '0', 'no', 'inactive'].includes(activeRaw);
      const imageUrl = lower.image_url || '';

      const questionsRaw = lower.question_schema || lower.questions || '';
      const questionSchema = questionsRaw
        ? parseQuestionShorthand(questionsRaw)
        : [
            {
              key: 'quantity',
              label: 'Quantity',
              prompt: 'How many would you like?',
              type: 'number' as const,
              required: true,
              min: 1,
            },
          ];

      const variantsRaw = lower.variants || '';
      const variants = variantsRaw ? parseVariantsColumn(variantsRaw) : [];

      const validated = ProductInputSchema.parse({
        sku,
        name,
        category,
        description,
        basePrice,
        currency,
        stockQuantity,
        imageUrl,
        variants,
        questionSchema,
        active,
      });
      items.push(validated);
    } catch (err) {
      errors.push({
        row: idx + 2,
        error: err instanceof Error ? err.message : 'Invalid row format',
      });
    }
  });

  return { items, errors };
}

export async function parseExcelBuffer(buffer: Buffer): Promise<Array<Record<string, string>>> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    return [];
  }

  const headers: string[] = [];
  const rows: Array<Record<string, string>> = [];

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell, colNumber) => {
        headers[colNumber] = String(cell.value ?? '').trim().toLowerCase();
      });
      return;
    }
    const obj: Record<string, string> = {};
    let hasContent = false;
    headers.forEach((header, colNumber) => {
      if (!header) return;
      const cellVal = row.getCell(colNumber).value;
      const strVal =
        cellVal && typeof cellVal === 'object' && 'text' in cellVal
          ? String((cellVal as { text: unknown }).text)
          : String(cellVal ?? '');
      const trimmed = strVal.trim();
      if (trimmed) hasContent = true;
      obj[header] = trimmed;
    });
    if (hasContent) {
      rows.push(obj);
    }
  });

  return rows;
}

export function buildSampleCsv(): string {
  const headers = [
    'sku',
    'name',
    'category',
    'description',
    'base_price',
    'currency',
    'stock_quantity',
    'active',
    'questions',
  ];
  const sampleRows = [
    [
      'MUG-CER-01',
      'Speckled Stoneware Mug',
      'Kitchen & Home',
      'Hand-glazed 350ml ceramic mug safe for dishwasher and microwave.',
      '24.00',
      'USD',
      '30',
      'true',
      'Glaze Colour:choice:Sandstone|Slate Blue|Sage; Quantity:number',
    ],
    [
      'TECH-HUB-02',
      'USB-C 7-in-1 Aluminum Hub',
      'Electronics',
      '4K HDMI, 100W PD charging, SD/TF card reader, and dual USB 3.0 ports.',
      '49.00',
      'USD',
      '18',
      'true',
      'Finish:choice:Space Gray|Silver; Cable Length:choice:15cm|30cm; Quantity:number',
    ],
    [
      'SKIN-BALM-03',
      'Botanical Lip & Hand Balm Duo',
      'Beauty & Care',
      'Cold-pressed shea and calendula moisture balm set.',
      '19.50',
      'USD',
      '40',
      'true',
      'Scent:choice:Unscented|Eucalyptus Mint|Sweet Orange; Gift Wrap:choice:Yes|No; Quantity:number',
    ],
  ];

  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  return [headers.join(','), ...sampleRows.map((r) => r.map(escape).join(','))].join('\n');
}

export async function buildSampleExcelBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Products');
  sheet.columns = [
    { header: 'sku', key: 'sku', width: 16 },
    { header: 'name', key: 'name', width: 32 },
    { header: 'category', key: 'category', width: 18 },
    { header: 'description', key: 'description', width: 44 },
    { header: 'base_price', key: 'base_price', width: 12 },
    { header: 'currency', key: 'currency', width: 10 },
    { header: 'stock_quantity', key: 'stock_quantity', width: 14 },
    { header: 'active', key: 'active', width: 10 },
    { header: 'questions', key: 'questions', width: 52 },
  ];

  sheet.addRows([
    {
      sku: 'MUG-CER-01',
      name: 'Speckled Stoneware Mug',
      category: 'Kitchen & Home',
      description: 'Hand-glazed 350ml ceramic mug safe for dishwasher and microwave.',
      base_price: 24.0,
      currency: 'USD',
      stock_quantity: 30,
      active: 'true',
      questions: 'Glaze Colour:choice:Sandstone|Slate Blue|Sage; Quantity:number',
    },
    {
      sku: 'TECH-HUB-02',
      name: 'USB-C 7-in-1 Aluminum Hub',
      category: 'Electronics',
      description: '4K HDMI, 100W PD charging, SD/TF reader, and dual USB 3.0 ports.',
      base_price: 49.0,
      currency: 'USD',
      stock_quantity: 18,
      active: 'true',
      questions: 'Finish:choice:Space Gray|Silver; Cable Length:choice:15cm|30cm; Quantity:number',
    },
  ]);

  sheet.getRow(1).font = { bold: true };
  const arrayBuf = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuf);
}
