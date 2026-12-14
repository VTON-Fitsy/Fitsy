import { useState } from 'react'
import { Check, Clock, ChevronRight, Trophy, Send, X, Plus, Sparkles } from 'lucide-react'
import type { SharedOutfit, SocialPerson, SocialPoll, SocialSnapshot } from '../../../server/social/types'
import { AudiencePicker, PollPrivacy, audienceBody, audienceCount, audienceOption, type AudienceValue } from './PollAudience'
import { Avatar } from '../../shared/components/Avatar'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { ModerationMenu } from './ModerationMenu'
import type { Act } from './SocialPage'
import { thumbnailProps } from '../../services/image-url'
import { usernameHandle } from '../../shared/social/username'
import { t } from '../../i18n'

const btnBase = 'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition'
const btnPrimary = `${btnBase} bg-[#16171b] text-white hover:bg-black shadow-sm`
const btnGhost = `${btnBase} border border-black/[0.09] bg-white/70 text-ink/60 hover:bg-white hover:text-ink`
const btnSuccess = `${btnBase} border border-sage-300 bg-sage-50 text-sage-800 hover:bg-sage-100`

const inspirationHref = (postId: string) => `/bang-tin?koc=${encodeURIComponent(postId)}`

/**
 * "Lấy cảm hứng từ <KOC>" dưới một phương án (chỉ có khi chủ bộ đồ bật ghi nguồn và bài KOC còn đăng).
 * onOpen: mở chi tiết bài ngay trên trang; không có thì đi tới /bang-tin?koc=<id>.
 */
export function InspirationCredit({ inspiration, onOpen, link = true }: { inspiration: NonNullable<SharedOutfit['inspiration']>; onOpen?: (postId: string) => void; link?: boolean }) {
  const content = <><Sparkles size={11} aria-hidden="true" className="shrink-0" /><span className="truncate">{t('Lấy cảm hứng từ')}{' '}<b className="font-bold">{inspiration.koc.name}</b></span></>
  const className = 'inline-flex max-w-full items-center gap-1 text-[11px] font-semibold text-sage-700'
  if (!link) return <span className={className}>{content}</span>
  return (
    <a
      href={inspirationHref(inspiration.postId)}
      onClick={onOpen ? (event) => { event.preventDefault(); onOpen(inspiration.postId) } : undefined}
      className={`${className} hover:underline`}
    >
      {content}
    </a>
  )
}

export function PollComposer({ data, outfits, act, onDone, onCreateOutfit }: { data: SocialSnapshot; outfits: SharedOutfit[]; act: Act; onDone: () => void; onCreateOutfit: () => void }) {
  const [selected, setSelected] = useState<string[]>([])
  const [audience, setAudience] = useState<AudienceValue>({ audience: 'friends', excludedIds: [], recipientIds: [] })
  const [hours, setHours] = useState<number | null>(null)
  const [title, setTitle] = useState('')
  const [review, setReview] = useState(false)
  const count = audienceCount(audience, data.friends)
  const ready = selected.length >= 2 && count !== 0 && (audience.audience !== 'public' || data.friends.length > 0 || Boolean(data.me.creator))
  const duration = hours ?? 24
  const durationLabel = (value: number) => value === 24 ? t('1 ngày') : t('{0} giờ', value)
  const audienceSummary = () => {
    const names = (ids: string[]) => data.friends.filter(friend => ids.includes(friend.id)).map(friend => friend.name).join(', ')
    if (audience.audience === 'friends_except') return t('Bạn bè, trừ {0}', names(audience.excludedIds) || t('không ai'))
    if (audience.audience === 'specific') return names(audience.recipientIds)
    return audienceOption(audience.audience).hint
  }

  return (
    <div className="mb-6 rounded-[22px] border border-black/[0.07] bg-white/80 p-5 shadow-sm backdrop-blur-sm">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-bold text-ink">{t('Tạo bình chọn')}</h2>
        <button onClick={onDone} className="grid size-7 place-items-center rounded-full text-ink/35 hover:bg-black/[0.06] transition" aria-label={t('Đóng')}>
          <X size={15} />
        </button>
      </div>

      {review ? (
        <div className="space-y-3">
          <div className="rounded-2xl bg-sage-50 border border-sage-200 p-4 text-sm">
            <h3 className="font-bold text-ink mb-1">{title || t('Mình nên chọn bộ nào?')}</h3>
            <p className="text-xs text-ink/50">{selected.length} outfit · {durationLabel(duration)}</p>
            <p className="mt-2 text-xs"><span className="font-semibold text-ink">{audienceOption(audience.audience).label.replace('…', '')}: </span>{audienceSummary()}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void act('poll-create', { outfitIds: selected, title, ...(hours ? { hours } : {}), ...audienceBody(audience) }).then(ok => { if (ok) onDone() })} className={btnPrimary}>
              <Send size={13} />{' '}{t('Gửi bình chọn')}</button>
            <button className={btnGhost} onClick={() => setReview(false)}>{t('Sửa lại')}</button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Outfit grid */}
          <div>
            <label className="block text-xs font-medium text-ink/50 mb-2">{t('1. Chọn 2–3 outfit')}</label>
            {outfits.length === 0 ? (
              <button onClick={onCreateOutfit} className={`${btnGhost} w-full justify-center py-6 border-dashed`}>
                <Plus size={14} />{' '}{t('Tạo outfit mới trong Phòng thử')}</button>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {outfits.map((o, i) => {
                  const checked = selected.includes(o.id)
                  const disabled = !checked && selected.length >= 3
                  return (
                    <label
                      key={o.id}
                      aria-disabled={disabled || undefined}
                      className={`group relative overflow-hidden rounded-2xl border-2 transition-all duration-200 ${
                        checked
                          ? 'cursor-pointer border-sage-700 bg-sage-50 shadow-[0_10px_24px_rgba(55,88,65,0.16)] ring-4 ring-sage-200/80'
                          : disabled
                            ? 'cursor-not-allowed border-black/[0.05] bg-black/[0.025] opacity-45'
                            : 'cursor-pointer border-black/[0.08] bg-sage-50/40 hover:-translate-y-0.5 hover:border-sage-400 hover:shadow-md'
                      }`}
                    >
                      <input type="checkbox" aria-label={`Outfit ${i + 1}`} checked={checked} disabled={disabled} className="sr-only" onChange={() => setSelected(checked ? selected.filter(id => id !== o.id) : [...selected, o.id])} />
                      <img
                        {...thumbnailProps(o.frontImageUrl)}
                        alt={`Outfit ${i + 1}`}
                        loading="lazy"
                        decoding="async"
                        className={`h-40 w-full object-contain transition-transform duration-200 ${checked ? 'scale-[0.97]' : 'group-hover:scale-[1.02]'}`}
                      />
                      {checked && (
                        <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-sage-800 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg ring-2 ring-white/90">
                          <Check size={12} strokeWidth={3} />{t('Đã chọn')}</span>
                      )}
                      <p className={`border-t py-2 text-center text-[11px] font-bold transition-colors ${checked ? 'border-sage-700 bg-sage-800 text-white' : 'border-black/[0.05] text-ink/50'}`}>
                        Outfit {i + 1}
                      </p>
                      {o.inspiration && (
                        <span className="block border-t border-black/[0.05] bg-white px-2 py-1.5 text-center">
                          <InspirationCredit inspiration={o.inspiration} link={false} />
                        </span>
                      )}
                    </label>
                  )
                })}
              </div>
            )}
            {outfits.length > 0 && (
              <button className={`mt-2 ${btnGhost} text-[10px]`} onClick={onCreateOutfit}><Plus size={11} />{' '}{t('Thêm outfit mới')}</button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-ink/50 mb-1">{t('2. Ghi chú')}</label>
            <input value={title} maxLength={120} placeholder={t('Mình nên chọn bộ nào?')} onChange={e => setTitle(e.target.value)} className="w-full rounded-xl border border-black/[0.09] bg-white px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-sage-400 placeholder:text-ink/25" />
          </div>

          <div>
            <h3 className="block text-xs font-medium text-ink/50 mb-1.5">{t('3. Thời hạn nhận bình chọn')}{' '}<span className="text-ink/35">{t('(bỏ trống: 1 ngày)')}</span></h3>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 6, 12, 24].map(value => (
                <button key={value} type="button" aria-pressed={hours === value} onClick={() => setHours(hours === value ? null : value)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${hours === value ? 'border-ink bg-ink text-white' : 'border-black/[0.09] bg-white text-ink/60 hover:border-black/20'}`}>
                  {durationLabel(value)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-medium text-ink/50 mb-1.5">{t('4. Gửi cho ai')}</h3>
            <AudiencePicker value={audience} onChange={setAudience} friends={data.friends} />
          </div>

          <button disabled={!ready} onClick={() => setReview(true)} className={btnPrimary}>
            <ChevronRight size={14} />{' '}{t('Xem lại')}</button>
        </div>
      )}
    </div>
  )
}

/** canVote=false: tài khoản KOL/KOC không bỏ phiếu. onOpenKocPost: mở bài KOC truyền cảm hứng ngay trên trang. */
export function PollCard({ poll, me, act, onZoom, friends = [], onProfile, canVote = true, onOpenKocPost, onNotice }: { poll: SocialPoll; me: string; act: Act; onZoom: (url: string) => void; friends?: SocialPerson[]; onProfile?: (id: string) => void; canVote?: boolean; onOpenKocPost?: (postId: string) => void; onNotice?: (text: string) => void }) {
  const owner = poll.owner.id === me
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const show = owner || !!poll.myVote || poll.closed
  const total = poll.votes.length
  const maximum = Math.max(0, ...poll.outfits.map(o => poll.votes.filter(v => v.outfitId === o.id).length))
  const remaining = Math.max(0, Math.ceil((poll.expiresAt - Date.now()) / 60000))

  const remainingText = remaining >= 60
    ? t('{0} giờ {1} phút', Math.floor(remaining / 60), remaining % 60)
    : t('{0} phút', remaining)
  const status = poll.closed
    ? t('Đã kết thúc')
    : owner || !canVote
      ? t('Đang bình chọn')
      : poll.myVote
        ? t('Đã bình chọn')
        : t('Chờ bạn chọn')

  return (
    <article id={`poll-${poll.id}`} className="social-poll mb-6 overflow-hidden rounded-[26px] border border-black/[0.07] bg-white/85 shadow-[0_14px_36px_rgba(40,54,47,0.06)] backdrop-blur-sm">
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-black/[0.055] px-5 py-4 sm:px-6">
        <button type="button" disabled={!onProfile} onClick={() => onProfile?.(poll.owner.id)} className="shrink-0 rounded-full disabled:cursor-default" aria-label={t('Xem trang cá nhân {0}', poll.owner.name)}>
          <Avatar name={poll.owner.name} src={poll.owner.avatar} className="size-11 text-xs" />
        </button>
        <div className="min-w-0 flex-1">
          {onProfile
            ? <button type="button" onClick={() => onProfile(poll.owner.id)} className="block max-w-full truncate text-left text-sm font-bold text-ink hover:underline">{poll.owner.name}</button>
            : <p className="truncate text-sm font-bold text-ink">{poll.owner.name}</p>}
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink/40">
            {/* L18: trạng thái "Đã kết thúc" đã có ở nhãn bên phải; ở đây chỉ còn thời gian và số phiếu. */}
            {!poll.closed && <><Clock size={11} />{t('Còn {0}', remainingText)}<span aria-hidden="true">·</span></>}
            {total}{' '}{t('phiếu')}</p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${
          poll.closed ? 'bg-black/[0.055] text-ink/55' : poll.myVote ? 'bg-sage-100 text-sage-700' : owner ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-600'
        }`}>
          {status}
        </span>
        {!owner && <ModerationMenu ownerId={poll.owner.id} ownerName={poll.owner.name} me={me} subject={{ kind: 'poll', id: poll.id }} act={act} onNotice={onNotice} className="-mr-2 shrink-0"/>}
      </header>

      <div className="px-5 pb-6 pt-5 sm:px-6">
        <h2 className="mb-4 font-display text-lg font-bold leading-snug text-ink sm:text-xl">{poll.title}</h2>

        {/* Vote strip */}
        <div className="social-vote-strip">
          {poll.outfits.map((o, i) => {
          const voters = poll.votes.filter(v => v.outfitId === o.id)
          const percent = total ? Math.round(voters.length / total * 100) : 0
          const isWinner = poll.winnerId === o.id
          const isSelected = poll.myVote === o.id

            return (
              <section key={o.id} className={`social-vote-option min-w-0 rounded-[20px] border p-3 transition ${isSelected ? 'border-sage-500 bg-sage-50/60 ring-2 ring-sage-200/60' : 'border-black/[0.07] bg-[#fafaf7]'}`}>
              {/* Images */}
              <div className="social-image-pair mb-3 rounded-xl overflow-hidden">
                <button className="flex-1 border-0 bg-transparent p-0" onClick={() => onZoom(o.frontImageUrl)}>
                  <img {...thumbnailProps(o.frontImageUrl)} alt={t('Outfit {0} mặt trước', i + 1)} loading="lazy" decoding="async" className="h-52 w-full object-contain bg-[#f1f0eb] rounded-xl hover:opacity-90 transition" />
                </button>
                {o.backImageUrl && (
                  <button className="flex-1 border-0 bg-transparent p-0" onClick={() => onZoom(o.backImageUrl!)}>
                    <img src={o.backImageUrl} alt={t('Outfit {0} mặt sau', i + 1)} loading="lazy" decoding="async" className="h-52 w-full object-contain bg-[#f1f0eb] rounded-xl hover:opacity-90 transition" />
                  </button>
                )}
              </div>

              <div className="mb-2 flex items-center gap-2">
                <h3 className="text-sm font-bold text-ink">{t('Phương án')}{' '}{i + 1}</h3>
                {isWinner && <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700"><Trophy size={9} />{' '}{t('Chính thức')}</span>}
              </div>
              {o.inspiration && <p className="-mt-1 mb-2 min-w-0"><InspirationCredit inspiration={o.inspiration} onOpen={onOpenKocPost} /></p>}

              {canVote && !owner && !poll.closed && (
                <button
                  aria-pressed={isSelected}
                  onClick={() => void act('vote', { id: poll.id, outfitId: o.id })}
                  className={isSelected ? btnSuccess : btnGhost}
                >
                  {isSelected ? t('✓ Đang chọn') : t('Chọn bộ này')}
                </button>
              )}

              {show && (
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-xs font-semibold text-ink/60">
                    <span>{percent}%</span>
                    <span>{voters.length}{' '}{t('phiếu')}</span>
                  </div>
                  <progress value={voters.length} max={Math.max(total, 1)} aria-label={t('Kết quả phương án {0}', i + 1)} className="w-full accent-sage-600 h-1.5 rounded-full" />
                  <div className="mt-2 flex flex-wrap gap-1">
                    {voters.map(v => (
                      <span key={v.user.id} title={usernameHandle(v.user.username) ?? v.user.name} className="flex items-center gap-1 rounded-full border border-black/[0.06] bg-white px-2 py-0.5 text-[10px] text-ink/60">
                        <Avatar name={v.user.name} src={v.user.avatar} className="size-4 text-[6px]" /> {v.user.name}
                      </span>
                    ))}
                  </div>
                  {owner && poll.closed && maximum > 0 && voters.length === maximum && (
                    <button className={`mt-2 ${btnSuccess}`} onClick={() => void act('poll-winner', { id: poll.id, outfitId: o.id })}>
                      <Trophy size={11} />{' '}{t('Lưu làm outfit chính thức')}</button>
                  )}
                </div>
              )}
              </section>
            )
          })}
        </div>

        {!show && canVote && (
          <p className="mt-3 text-center text-xs text-ink/40">{t('Chọn một bộ để xem kết quả. Bạn có thể đổi lựa chọn trước khi hết hạn.')}</p>
        )}

        <footer className="mt-5 flex flex-col gap-2 border-t border-black/[0.055] pt-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
          <PollPrivacy key={`${poll.id}-${poll.audience}-${poll.recipients.length}`} poll={poll} owner={owner} friends={friends} act={act} editable={canVote} />

          {owner && (
            <details className="text-xs sm:text-right">
              <summary className="cursor-pointer list-none font-semibold text-ink/45 transition hover:text-ink">{t('Quản lý')}</summary>
              <div className="mt-2 flex flex-wrap gap-2 sm:justify-end">
                {!poll.closed && (
                  <button onClick={() => void act('poll-close', { id: poll.id })} className={btnGhost}>{t('Đóng bình chọn')}</button>
                )}
                <button className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100" onClick={() => setConfirmDelete(true)}>{t('Xoá bình chọn')}</button>
              </div>
            </details>
          )}
          <ConfirmDialog
            open={confirmDelete}
            title={t('Xoá bình chọn')}
            description={t('Bình chọn và các lượt chọn sẽ bị xoá vĩnh viễn, không khôi phục được.')}
            isBusy={deleting}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={async () => {
              setDeleting(true)
              await act('poll-delete', { id: poll.id })
              setDeleting(false)
              setConfirmDelete(false)
            }}
          />
        </footer>
      </div>
    </article>
  )
}
