import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  FileSpreadsheet,
  Link2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { Product, ProductQuestion, ProductVariant } from '../../shared/types';
import { api } from '../lib/api';

interface CatalogViewProps {
  products: Product[];
  sellerWhatsAppNumber?: string;
  onDataChanged: () => Promise<void>;
}

const EMPTY_PRODUCT: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> = {
  sku: '',
  name: '',
  category: 'General',
  description: '',
  basePrice: 0,
  currency: 'USD',
  stockQuantity: 10,
  imageUrl: '',
  variants: [],
  questionSchema: [
    {
      key: 'quantity',
      label: 'Quantity',
      prompt: 'How many units would you like to order?',
      type: 'number',
      required: true,
      min: 1,
    },
  ],
  active: true,
};

export function CatalogView({
  products,
  sellerWhatsAppNumber = '',
  onDataChanged,
}: CatalogViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusWaNumber, setStatusWaNumber] = useState(sellerWhatsAppNumber);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [formState, setFormState] = useState<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>(
    structuredClone(EMPTY_PRODUCT),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Import state
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    created: number;
    updated: number;
    errors: Array<{ row: number; error: string }>;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const categories = ['all', ...Array.from(new Set(products.map((p) => p.category)))];

  const filtered = products.filter((p) => {
    const matchesCategory = categoryFilter === 'all' || p.category === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  function openAddModal() {
    setEditingId(null);
    setFormState(structuredClone(EMPTY_PRODUCT));
    setError(null);
    setShowProductModal(true);
  }

  function openEditModal(product: Product) {
    setEditingId(product.id);
    setFormState({
      sku: product.sku,
      name: product.name,
      category: product.category,
      description: product.description,
      basePrice: product.basePrice,
      currency: product.currency,
      stockQuantity: product.stockQuantity,
      imageUrl: product.imageUrl,
      variants: structuredClone(product.variants || []),
      questionSchema: structuredClone(product.questionSchema || []),
      active: product.active,
    });
    setError(null);
    setShowProductModal(true);
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await api.updateProduct(editingId, formState);
      } else {
        await api.createProduct(formState);
      }
      setShowProductModal(false);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct(product: Product) {
    setError(null);
    try {
      await api.deleteProduct(product.id);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product.');
    }
  }

  function addQuestion() {
    const nextIdx = formState.questionSchema.length + 1;
    const newQ: ProductQuestion = {
      key: `option_${nextIdx}`,
      label: `Option ${nextIdx}`,
      prompt: `Which option ${nextIdx} would you like?`,
      type: 'choice',
      required: true,
      options: ['Standard', 'Premium'],
    };
    setFormState((prev) => ({
      ...prev,
      questionSchema: [...prev.questionSchema, newQ],
    }));
  }

  function updateQuestion(index: number, patch: Partial<ProductQuestion>) {
    setFormState((prev) => {
      const next = [...prev.questionSchema];
      next[index] = { ...next[index], ...patch };
      return { ...prev, questionSchema: next };
    });
  }

  function moveQuestion(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= formState.questionSchema.length) return;
    setFormState((prev) => {
      const next = [...prev.questionSchema];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, questionSchema: next };
    });
  }

  function removeQuestion(index: number) {
    setFormState((prev) => ({
      ...prev,
      questionSchema: prev.questionSchema.filter((_, i) => i !== index),
    }));
  }

  function addVariant() {
    const idx = formState.variants.length + 1;
    const newVar: ProductVariant = {
      id: `var-${Date.now()}-${idx}`,
      label: `Variant ${idx}`,
      skuSuffix: `V${idx}`,
      attributes: { Colour: 'Default' },
      priceDelta: 0,
      stock: 5,
    };
    setFormState((prev) => ({
      ...prev,
      variants: [...prev.variants, newVar],
    }));
  }

  function updateVariant(index: number, patch: Partial<ProductVariant>) {
    setFormState((prev) => {
      const next = [...prev.variants];
      next[index] = { ...next[index], ...patch };
      return { ...prev, variants: next };
    });
  }

  function removeVariant(index: number) {
    setFormState((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== index),
    }));
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportResult(null);
    setImportError(null);
    setImporting(true);

    try {
      const ext = file.name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv';
      if (ext === 'csv') {
        const csvText = await file.text();
        const res = await api.importProducts({ format: 'csv', csvText });
        setImportResult(res);
      } else {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const contentBase64 = btoa(binary);
        const res = await api.importProducts({ format: 'xlsx', contentBase64 });
        setImportResult(res);
      }
      await onDataChanged();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  const totalUnits = products.reduce((sum, p) => sum + p.stockQuantity, 0);
  const lowStockCount = products.filter((p) => p.stockQuantity <= 5).length;

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Product Catalog & AI Question Flows
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Define generic products, stock, variants, and the exact questions the AI asks per item.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/?shop=1`;
                await navigator.clipboard.writeText(url);
                setCopiedLinkId('store-shop');
                setTimeout(() => setCopiedLinkId(null), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
            >
              {copiedLinkId === 'store-shop' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied Store Link
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  Free Status Store Link
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => api.downloadAuthenticatedFile('/api/products/template?format=csv', 'products_template.csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              CSV Sample
            </button>
            <button
              type="button"
              onClick={() => api.downloadAuthenticatedFile('/api/products/template?format=xlsx', 'products_template.xlsx')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel Sample
            </button>
            <button
              type="button"
              onClick={() => {
                setImportResult(null);
                setImportError(null);
                setImportFileName(null);
                setShowImportModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV / Excel
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Product
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-sm">
          <div>
            <p className="text-xs text-slate-500">Total Products</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {products.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Active Listings</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {products.filter((p) => p.active).length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Inventory Units</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {totalUnits}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Low Stock (≤ 5)</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
              {lowStockCount}
            </p>
          </div>
        </div>
      </div>

      {/* Filters & Status Link Number */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, or category..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <input
            type="text"
            value={statusWaNumber}
            onChange={(e) => setStatusWaNumber(e.target.value)}
            placeholder="Your WhatsApp # (e.g. 15551234567) for Status links"
            className="w-full sm:w-72 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat === 'all' ? 'All Categories' : cat}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {/* Product Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Package className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">No products found</p>
          <p className="text-xs text-slate-500 mt-1">
            Add a product manually or upload a CSV / Excel catalog file.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((product) => (
            <div
              key={product.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start gap-4 p-5">
                  <div className="w-20 h-20 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                      <span className="font-mono">{product.sku}</span>
                      <span aria-hidden="true">·</span>
                      <span>{product.category}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 mt-0.5 truncate">
                      {product.name}
                    </h3>
                    <div className="mt-1.5 flex items-center gap-3 text-sm">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {product.currency} {product.basePrice.toFixed(2)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          product.stockQuantity <= 5 ? 'text-amber-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {product.stockQuantity} in stock
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-4 space-y-2">
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {product.description || 'No description provided.'}
                  </p>
                  <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
                    <span>
                      Questions: <strong className="text-slate-800">{product.questionSchema.length}</strong>
                      {' · '}
                      Variants: <strong className="text-slate-800">{product.variants.length}</strong>
                    </span>
                    <span className={product.active ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                      {product.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(product)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const url = `${window.location.origin}/?chat=${encodeURIComponent(product.id)}`;
                    await navigator.clipboard.writeText(url);
                    setCopiedLinkId(`chat-${product.id}`);
                    setTimeout(() => setCopiedLinkId(null), 2000);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 whitespace-nowrap"
                >
                  {copiedLinkId === `chat-${product.id}` ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      Auto-Chat Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const digits = statusWaNumber.replace(/[^\d]/g, '');
                    const inquiry = `Hi, I saw ${product.name} (${product.sku}) on your WhatsApp Status and want to buy it.`;
                    const link = digits
                      ? `https://wa.me/${digits}?text=${encodeURIComponent(inquiry)}`
                      : inquiry;
                    await navigator.clipboard.writeText(link);
                    setCopiedLinkId(product.id);
                    setTimeout(() => setCopiedLinkId(null), 2000);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  {copiedLinkId === product.id ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      wa.me Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteProduct(product)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product & Dynamic Question Builder Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingId ? 'Edit Product & Question Flow' : 'Add Generic Product'}
              </h2>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">SKU</label>
                  <input
                    type="text"
                    required
                    value={formState.sku}
                    onChange={(e) => setFormState({ ...formState, sku: e.target.value })}
                    placeholder="e.g. HOME-LAMP-05"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Product Name</label>
                  <input
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="e.g. Cordless Brass Table Lamp"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                  <input
                    type="text"
                    required
                    value={formState.category}
                    onChange={(e) => setFormState({ ...formState, category: e.target.value })}
                    placeholder="e.g. Lighting, Beauty, Electronics"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Currency</label>
                    <input
                      type="text"
                      required
                      value={formState.currency}
                      onChange={(e) => setFormState({ ...formState, currency: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Base Price</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formState.basePrice}
                      onChange={(e) => setFormState({ ...formState, basePrice: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Stock</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={formState.stockQuantity}
                      onChange={(e) =>
                        setFormState({ ...formState, stockQuantity: Number.parseInt(e.target.value || '0', 10) })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formState.description}
                  onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="prod-active"
                  type="checkbox"
                  checked={formState.active}
                  onChange={(e) => setFormState({ ...formState, active: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <label htmlFor="prod-active" className="text-sm text-slate-700">
                  Product is active and available for WhatsApp inquiries
                </label>
              </div>

              {/* Dynamic Question Flow Editor */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Product-Specific Questions (Asked in Order)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Customize what the AI collects before generating an order summary.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Question
                  </button>
                </div>

                <div className="space-y-3">
                  {formState.questionSchema.map((q, idx) => (
                    <div key={`${q.key}-${idx}`} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input
                          type="text"
                          value={q.label}
                          onChange={(e) => {
                            const label = e.target.value;
                            updateQuestion(idx, {
                              label,
                              key:
                                q.key === 'quantity'
                                  ? 'quantity'
                                  : label.toLowerCase().replace(/[^a-z0-9]+/g, '_') || `field_${idx}`,
                            });
                          }}
                          placeholder="Label (e.g. Colour)"
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-medium"
                        />
                        <select
                          value={q.type}
                          onChange={(e) =>
                            updateQuestion(idx, { type: e.target.value as ProductQuestion['type'] })
                          }
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        >
                          <option value="choice">Multiple Choice</option>
                          <option value="text">Free Text</option>
                          <option value="number">Number / Quantity</option>
                        </select>
                        <input
                          type="text"
                          value={q.prompt}
                          onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                          placeholder="Question prompt sent to customer"
                          className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {q.type === 'choice' ? (
                          <input
                            type="text"
                            value={(q.options || []).join(', ')}
                            onChange={(e) =>
                              updateQuestion(idx, {
                                options: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="Comma-separated choices: Black, Silver, Gold"
                            className="flex-1 min-w-[220px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                          />
                        ) : (
                          <span className="text-xs text-slate-500">
                            {q.type === 'number'
                              ? 'Validated against available product stock automatically.'
                              : 'Accepts customer text input up to 300 characters.'}
                          </span>
                        )}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, -1)}
                            className="p-1 text-slate-500 hover:text-slate-900"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, 1)}
                            className="p-1 text-slate-500 hover:text-slate-900"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeQuestion(idx)}
                            className="p-1 text-red-600 hover:text-red-800"
                            title="Remove Question"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Variants Editor */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Product Variants (Optional)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Override price delta and stock per attribute combination.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addVariant}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Variant
                  </button>
                </div>
                {formState.variants.map((v, idx) => (
                  <div key={v.id} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <input
                      type="text"
                      value={v.label}
                      onChange={(e) => updateVariant(idx, { label: e.target.value })}
                      placeholder="Label"
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                    />
                    <input
                      type="text"
                      value={v.skuSuffix}
                      onChange={(e) => updateVariant(idx, { skuSuffix: e.target.value })}
                      placeholder="SKU Suffix"
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                    />
                    <input
                      type="text"
                      value={Object.entries(v.attributes)
                        .map(([k, val]) => `${k}=${val}`)
                        .join(', ')}
                      onChange={(e) => {
                        const attrs: Record<string, string> = {};
                        e.target.value.split(',').forEach((pair) => {
                          const [k, val] = pair.split('=').map((s) => s.trim());
                          if (k && val) attrs[k] = val;
                        });
                        updateVariant(idx, { attributes: attrs });
                      }}
                      placeholder="Colour=Black, Size=L"
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        value={v.priceDelta}
                        onChange={(e) => updateVariant(idx, { priceDelta: Number(e.target.value) })}
                        placeholder="+Price"
                        className="w-1/2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                      />
                      <input
                        type="number"
                        min="0"
                        value={v.stock}
                        onChange={(e) =>
                          updateVariant(idx, { stock: Number.parseInt(e.target.value || '0', 10) })
                        }
                        placeholder="Stock"
                        className="w-1/2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeVariant(idx)}
                      className="text-xs text-red-600 hover:text-red-800 justify-self-end px-2"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              {error && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  {saving ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV / Excel Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-semibold text-slate-900">Import Products (CSV or Excel)</h2>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
              <p>
                Upload a <span className="font-mono">.csv</span> or <span className="font-mono">.xlsx</span> file. Existing SKUs are updated in place; new SKUs are created automatically.
              </p>
              <p>
                Question shorthand example:{' '}
                <span className="font-mono text-slate-800">
                  Colour:choice:Black|White; Size:choice:S|M|L; Quantity:number
                </span>
              </p>
            </div>

            <label className="block border-2 border-dashed border-slate-300 hover:border-emerald-600 rounded-xl p-8 text-center cursor-pointer transition-colors">
              <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              <span className="text-sm font-medium text-slate-800 block">
                {importing
                  ? 'Parsing & importing catalog...'
                  : importFileName || 'Choose a .csv or .xlsx spreadsheet'}
              </span>
              <input
                type="file"
                accept=".csv,.xlsx"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            {importError && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {importError}
              </div>
            )}

            {importResult && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                <p className="font-semibold text-emerald-800">
                  Import complete: {importResult.created} created · {importResult.updated} updated
                </p>
                {importResult.errors.length > 0 && (
                  <div className="text-red-700 space-y-1">
                    {importResult.errors.map((err, i) => (
                      <p key={i}>
                        Row {err.row}: {err.error}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
