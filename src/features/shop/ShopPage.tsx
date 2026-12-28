import { Eye, EyeOff, FileSpreadsheet, ImageOff, Link2, Loader2, MousePointerClick, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { rankClosetMatches } from '../../../server/closet-search/match'
import { SearchField } from '../../shared/components/SearchField'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { formatVnd, shopApi, type ManagedShopProduct, type ManagedShopProductStatus, type ShopImportResult, type ShopProduct } from '../../services/shop-api'
import type { AuthUser } from '../../types/auth'
import { appLanguage, t } from '../../i18n'
import { shopCollections, type ShopCollection, type ShopProductDetails } from '../../../server/shop/types'
import { policyCopy } from '../../shared/account/policy-catalog'
import { partnerPath } from '../../shared/account/public-paths'
import { BuyerDetails, ShopDetailsFields } from './ShopProductDetails'
import { shopDetailsCopy } from './shop-details-copy'
import { safeExternalHref } from '../../lib/safe-url'

const emptyForm = { affiliateUrl: '', title: '', priceVnd: '', imageUrl: '', subId: '' }

const collectionButton = 'min-h-11 rounded-full border border-ink/20 px-3 text-sm font-medium aria-pressed:border-sage-700 aria-pressed:bg-sage-500/15'

function productTerms({ details }: ShopProduct) {
  if (!details) return []
  const { maker, origin, material, collection } = details
  const collectionTerms = collection ? Object.values(shopDetailsCopy).map(copy => copy.collections[collection]) : []
  return [maker ?? '', origin ?? '', material ?? '', ...collectionTerms]
}

const statusMeta: Record<ManagedShopProductStatus, { label: string; className: string }> = {
  active: { label: t('Đang bán'), className: 'bg-emerald-50 text-emerald-700' },
  hidden: { label: t('Đã ẩn'), className: 'bg-black/[0.05] text-ink/70' },
  pending: { label: t('Chờ duyệt'), className: 'bg-amber-50 text-amber-800' },
  rejected: { label: t('Bị từ chối'), className: 'bg-red-50 text-red-700' },
}

export function ShopPage({ user }: { user: AuthUser }) {
  const language = appLanguage()
  const copy = shopDetailsCopy[language]
  const [selectedCollection, setSelectedCollection] = useState<ShopCollection | null>(null)
  const isManager = user.role === 'admin' || user.role === 'koc'
  const [products, setProducts] = useState<ShopProduct[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const reload = useCallback(async () => {
    try {
      setProducts(await shopApi.list())
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không tải được cửa hàng.'))
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const collections = shopCollections.filter(collection => products?.some(product => product.details?.collection === collection))
  const activeCollection = selectedCollection && collections.includes(selectedCollection) ? selectedCollection : null
  const matches = rankClosetMatches(
    (products ?? []).filter(product => !activeCollection || product.details?.collection === activeCollection),
    query, product => product.title, productTerms,
  )
  return (
    <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <header className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{t('Cửa hàng')}</h1>
        {Boolean(products?.length) && (
          <div className="w-full sm:w-[420px]">
            <SearchField label={t('Tìm trong cửa hàng')} placeholder={copy.browse} value={query} onChange={setQuery} />
          </div>
        )}
        {(query.trim() || activeCollection) && <p role="status" className="text-xs text-ink/70">{copy.found(matches.length)}</p>}
        <p className="text-xs text-ink/65 sm:ml-auto">{t('Giá tham khảo, giá thật xem trên Shopee.')}</p>
        {collections.length > 0 && <div role="group" aria-label={copy.collection} className="flex w-full flex-wrap gap-2">
          <button type="button" aria-pressed={!activeCollection} className={collectionButton} onClick={() => setSelectedCollection(null)}>{copy.all}</button>
          {collections.map(collection => <button key={collection} type="button" className={collectionButton}
            aria-pressed={activeCollection === collection} onClick={() => setSelectedCollection(collection)}>{copy.collections[collection]}</button>)}
        </div>}
      </header>

      {isManager && <ShopManager isKoc={user.role === 'koc'} onChanged={() => void reload()} />}

      {error && <p role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {!products ? (
        !error && <div className="grid min-h-64 place-items-center text-ink/50"><Loader2 className="animate-spin" /></div>
      ) : products.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-black/10 bg-white/60 p-10 text-center text-sm text-ink/65">
          <ShoppingBag className="mx-auto mb-3 text-ink/50" />{t('Cửa hàng chưa có sản phẩm nào.')}</div>
      ) : matches.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-black/15 p-6 text-center text-sm">{t('Chưa tìm thấy sản phẩm phù hợp với từ khóa.')}</p>
      ) : (
        <section className="grid items-start gap-3 min-[410px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {matches.map(product => <ProductCard key={product.id} product={product} />)}
        </section>
      )}
    </main>
  )
}

function ProductImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className="grid aspect-square w-full place-items-center bg-sand-100 text-ink/65"><ImageOff size={28} /></div>
  }
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="aspect-square w-full object-cover" />
}

function ProductCard({ product }: { product: ShopProduct }) {
  const language = appLanguage()
  const copy = shopDetailsCopy[language]
  const [expanded, setExpanded] = useState(false)
  const price = formatVnd(product.priceVnd)
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-white shadow-xs transition hover:border-black/15 hover:shadow-md">
      <ProductImage key={product.imageUrl ?? ''} src={product.imageUrl} alt={product.title} />
      <div className="flex min-w-0 flex-1 flex-col p-3">
        <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{product.title}</h2>
        {price && <p className="mt-1.5 text-base font-bold text-[#ee4d2d]">{price}</p>}
        {product.details?.collection && <p className="mt-1 text-xs text-ink/75">{copy.collections[product.details.collection]}</p>}
        <details onToggle={event => setExpanded(event.currentTarget.open)} className="mt-2 border-y border-ink/10">
          <summary className="cursor-pointer py-3 text-sm font-medium">{copy.buyerDetails}</summary>
          {expanded && <BuyerDetails product={product} language={language} />}
        </details>
        <div className="mt-auto pt-3">
          <a
            href={safeExternalHref(product.buyUrl)}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#b5361c] px-2 py-2 text-center text-xs font-bold text-white transition hover:bg-[#982a17] active:scale-95"
          >
            <ShoppingBag size={14} aria-hidden="true" className="shrink-0" />{' '}{t('Mua trên Shopee')}</a>
          <p className="mt-1.5 text-center text-xs text-ink/65">{copy.affiliate}</p>
        </div>
      </div>
    </article>
  )
}

function ShopManager({ isKoc, onChanged }: { isKoc: boolean; onChanged: () => void }) {
  const [items, setItems] = useState<ManagedShopProduct[] | null>(null)
  const language = appLanguage()
  const [form, setForm] = useState(emptyForm)
  const [details, setDetails] = useState<ShopProductDetails>({})
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [importResult, setImportResult] = useState<ShopImportResult | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ManagedShopProduct | null>(null)
  const [editing, setEditing] = useState<{ id: string; title: string; priceVnd: string; imageUrl: string; details: ShopProductDetails; originalDetails: ShopProductDetails } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const reload = useCallback(async () => {
    try {
      setItems(await shopApi.listManaged())
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : t('Không tải được sản phẩm của bạn.') })
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key)
    setMessage(null)
    try {
      const text = await action()
      if (text) setMessage({ tone: 'ok', text })
      await reload()
      onChanged()
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : t('Thao tác thất bại.') })
    } finally {
      setBusy('')
    }
  }

  const validDetails = (value: ShopProductDetails) => {
    if (value.collection !== 'local-workshop' || (value.maker?.trim() && value.origin?.trim())) return true
    setMessage({ tone: 'error', text: shopDetailsCopy[language].requiredLocal })
    return false
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!validDetails(details)) return
    void run('create', async () => {
      await shopApi.create({ ...form, details })
      setDetails({})
      setForm(emptyForm)
      return isKoc ? t('Đã gửi sản phẩm. Sản phẩm sẽ hiện trong cửa hàng sau khi được duyệt.') : t('Đã thêm sản phẩm.')
    })
  }

  const importFile = (file: File) => {
    setImportResult(null)
    void run('import', async () => {
      const result = await shopApi.importFile(file)
      setImportResult(result)
    })
  }

  const startEdit = (item: ManagedShopProduct) => {
    const saved = item.details ?? {}
    setEditing({
      id: item.id, title: item.title, priceVnd: item.priceVnd === null ? '' : String(item.priceVnd),
      imageUrl: item.imageUrl ?? '', details: saved, originalDetails: saved,
    })
  }

  const saveEdit = (event: FormEvent) => {
    event.preventDefault()
    if (!editing || !validDetails(editing.details)) return
    const { id, details: editedDetails, originalDetails, ...input } = editing
    const original = items?.find(item => item.id === id)
    void run(id, async () => {
      const updated = await shopApi.update(id, editedDetails === originalDetails ? input : { ...input, details: editedDetails })
      setEditing(null)
      return isKoc && original?.status !== 'pending' && updated.status === 'pending'
        ? shopDetailsCopy[language].waiting : t('Đã lưu thay đổi.')
    })
  }

  const field = (key: keyof typeof emptyForm, label: string, placeholder: string, required = false) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-ink/70">
      {label}
      <input
        value={form[key]}
        required={required}
        placeholder={placeholder}
        onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}
        className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500"
      />
    </label>
  )

  return (
    <section className="mb-8 rounded-[26px] border border-black/[0.08] bg-white/70 p-4 shadow-xs sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">{t('Quản lý sản phẩm')}</h2>
          <p className="text-xs text-ink/65">{t('Lấy link trong Shopee Affiliate (Hoa hồng Sản phẩm → Lấy link, hoặc Custom Link). Đặt Sub_id để đối soát đơn trong Báo cáo chuyển đổi.')}</p>
          <a href={partnerPath} className="inline-flex min-h-11 items-center text-sm font-semibold underline">{policyCopy[language].partners}</a>
          {isKoc && <p className="mt-1 text-xs font-semibold text-amber-800">{t('Sản phẩm mới cần được duyệt trước khi hiện trong cửa hàng.')}</p>}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) importFile(file)
          }}
        />
        <button
          type="button"
          disabled={busy === 'import'}
          onClick={() => fileInput.current?.click()}
          className="flex items-center gap-2 rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-bold text-ink/80 transition hover:bg-black/5 active:scale-95 disabled:opacity-50"
        >
          {busy === 'import' ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />} Import Excel/CSV
        </button>
      </div>

      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2">{field('affiliateUrl', 'Link affiliate *', 'https://s.shopee.vn/...', true)}</div>
        <div className="sm:col-span-2 lg:col-span-3">{field('title', t('Tên sản phẩm *'), t('Áo phao unisex dáng dài'), true)}</div>
        {field('priceVnd', t('Giá (VNĐ)'), '194000')}
        <div className="sm:col-span-2">{field('imageUrl', t('Link ảnh'), 'https://down-vn.img.susercontent.com/file/...')}</div>
        {field('subId', 'Sub_id', 'fitsy')}
        <ShopDetailsFields value={details} onChange={setDetails} language={language} />
        <button
          type="submit"
          disabled={busy === 'create'}
          className="flex items-center justify-center gap-2 self-end rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black active:scale-95 disabled:opacity-50"
        >
          {busy === 'create' ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}{' '}{t('Thêm')}</button>
      </form>

      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl px-3 py-2 text-xs ${message.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-sage-50 text-sage-800'}`}>
          {message.text}
        </p>
      )}
      {importResult && (
        <div role="status" className="mt-3 rounded-xl bg-sage-50 px-3 py-2 text-xs text-sage-900">{t('Đã thêm')}{' '}{importResult.created}{' '}{t('sản phẩm')}{isKoc && importResult.created ? t(' (đang chờ duyệt)') : ''}{importResult.duplicates ? t(', bỏ qua {0} link trùng', importResult.duplicates) : ''}
          {importResult.errors.length ? t(', {0} dòng lỗi:', importResult.errors.length) : '.'}
          {importResult.errors.length > 0 && (
            <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-red-700">
              {importResult.errors.map(item => <li key={item.row}>{t('Dòng')}{' '}{item.row}: {item.message}</li>)}
            </ul>
          )}
        </div>
      )}

      <div className="mt-5">
        {!items ? (
          <div className="grid h-20 place-items-center text-ink/50"><Loader2 className="animate-spin" size={18} /></div>
        ) : items.length === 0 ? (
          <p className="text-center text-xs text-ink/65">{t('Chưa có sản phẩm nào. Dán link ở trên hoặc import file.')}</p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {items.map(item => editing?.id === item.id ? (
              <li key={item.id} className="py-3">
                <form onSubmit={saveEdit} className="grid gap-2.5 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/70 sm:col-span-2">{t('Tên sản phẩm')}<input required value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/70">{t('Giá (VNĐ)')}<input value={editing.priceVnd} placeholder="194000" onChange={event => setEditing({ ...editing, priceVnd: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/70">{t('Link ảnh (down-vn.img.susercontent.com)')}<input value={editing.imageUrl} placeholder="https://down-vn.img.susercontent.com/file/..." onChange={event => setEditing({ ...editing, imageUrl: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                    {isKoc && <span className="font-normal text-ink/65">{shopDetailsCopy[language].reviewHint}</span>}
                  </label>
                  <ShopDetailsFields value={editing.details} onChange={details => setEditing({ ...editing, details })} language={language} />
                  <div className="flex justify-end gap-2 sm:col-span-2">
                    <button type="button" onClick={() => setEditing(null)} className="rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-bold text-ink/70 transition hover:bg-black/5 active:scale-95">{t('Huỷ')}</button>
                    <button type="submit" disabled={busy === item.id} className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white transition hover:bg-black active:scale-95 disabled:opacity-50">
                      {busy === item.id && <Loader2 size={13} className="animate-spin" />}{' '}{t('Lưu')}</button>
                  </div>
                </form>
              </li>
            ) : (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <div className={`size-12 shrink-0 overflow-hidden rounded-xl ${item.status === 'hidden' || item.status === 'rejected' ? 'opacity-55' : ''}`}><ProductImage key={item.imageUrl ?? ''} src={item.imageUrl} alt={item.title} /></div>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-semibold ${item.status === 'hidden' || item.status === 'rejected' ? 'text-ink/70' : 'text-ink'}`}>{item.title}</p>
                  {item.status === 'rejected' && (item.reviewNote || isKoc) && <p className="mt-0.5 text-xs text-red-700">{item.reviewNote ? t('Lý do: {0}', item.reviewNote) : ''}{item.reviewNote && isKoc ? ' · ' : ''}{isKoc ? t('Đổi ảnh để gửi duyệt lại.') : ''}</p>}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/65">
                    {/* Nhãn trạng thái nằm ở dòng phụ để tên sản phẩm không bị ép mất chỗ trên màn hình hẹp. */}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusMeta[item.status].className}`}>{statusMeta[item.status].label}</span>
                    {formatVnd(item.priceVnd) && <span>{formatVnd(item.priceVnd)}</span>}
                    <span className="flex items-center gap-1"><MousePointerClick size={11} />{item.clickCount} click</span>
                    {item.subId && <span>Sub_id: {item.subId}</span>}
                    <a href={safeExternalHref(item.affiliateUrl)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-ink"><Link2 size={11} />Link</a>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  className="grid size-8 place-items-center rounded-full text-ink/60 transition hover:bg-black/5 hover:text-ink"
                  aria-label={t('Sửa sản phẩm')}
                  title={t('Sửa sản phẩm')}
                >
                  <Pencil size={16} />
                </button>
                {(item.status === 'active' || item.status === 'hidden') && (
                  <button
                    type="button"
                    disabled={busy === item.id}
                    onClick={() => void run(item.id, () => shopApi.setStatus(item.id, item.status === 'active' ? 'hidden' : 'active'))}
                    className="grid size-8 place-items-center rounded-full text-ink/60 transition hover:bg-black/5 hover:text-ink"
                    aria-label={item.status === 'active' ? t('Ẩn sản phẩm') : t('Hiện sản phẩm')}
                    title={item.status === 'active' ? t('Ẩn khỏi cửa hàng') : t('Hiện lại')}
                  >
                    {item.status === 'active' ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPendingDelete(item)}
                  className="grid size-8 place-items-center rounded-full text-ink/60 transition hover:bg-red-50 hover:text-red-600"
                  aria-label={t('Xoá sản phẩm')}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('Xoá sản phẩm')}
        description={t('Xoá "{0}" khỏi cửa hàng? Số click đã đếm cũng bị xoá. Muốn giữ số liệu thì dùng nút ẩn.', pendingDelete?.title ?? '')}
        isBusy={busy === pendingDelete?.id}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete
          if (!target) return
          void run(target.id, () => shopApi.remove(target.id)).then(() => setPendingDelete(null))
        }}
      />
    </section>
  )
}
