import { formatScoreVi } from '../../plugins/outfit-rule-engine/engine'
import type { OutfitScoreBreakdown } from '../../plugins/outfit-rule-engine/types'
import { scoreCriteria } from '../../../server/starter/score-comparison'
import { t } from '../../i18n'

export function OutfitScoreDetails({ result, temperatureC, city }: { result: OutfitScoreBreakdown; temperatureC?: number; city?: string }) {
  if (result.vetoed) return null

  return (
    <details className="mt-2 rounded-lg border border-black/10 px-3 py-2">
      <summary className="cursor-pointer text-xs font-bold">{t('Xem điểm theo tiêu chí')}</summary>
      <div className="mt-3 text-xs">
        <p className="font-semibold">{t('Mức phối ·')}{' '}{result.bandLabel}</p>
        <div aria-hidden="true" className="relative mt-2 h-2 overflow-hidden rounded-full bg-black/10">
          <div className="h-full bg-sage-700 motion-safe:transition-[width] motion-safe:duration-300" style={{width:result.score+'%'}}/>
          {[50,70,85,95].map(boundary=><span key={boundary} className="absolute inset-y-0 border-l border-white" style={{left:boundary+'%'}}/>)}
        </div>
        <details className="mt-1"><summary className="cursor-pointer">{t('Cách đọc thang điểm')}</summary>
          <p>{t('Dưới 50: lệch tông. Từ 50: an toàn. Từ 70: hài hòa. Từ 85: nổi bật. Từ 95: editorial.')}</p>
        </details>
      </div>
      <dl className="mt-2 space-y-2">
        {Object.entries(result.axes).map(([key, value]) => {
          const { label, max } = scoreCriteria[key as keyof typeof scoreCriteria]
          return (
            <div key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-3">
              <dt className="text-xs">{label}</dt>
              <dd className="text-xs tabular-nums">{formatScoreVi(value)} / {max}</dd>
              <div aria-hidden="true" className="col-span-2 mt-1 h-1 overflow-hidden rounded bg-black/10">
                <div className="h-full bg-ink" style={{ width: `${100 * value / max}%` }} />
              </div>
            </div>
          )
        })}
      </dl>
      <p className="mt-2 text-xs">{temperatureC === undefined
        ? (city ? t('Chưa có dự báo. Điểm thời tiết đang dùng mức mặc định.') : t('Chưa chọn thời tiết nên tiêu chí này dùng điểm mặc định.'))
        : city ? t('Dự báo {0}: {1} °C (Open-Meteo).', city, temperatureC)
        : t('Điểm thời tiết dựa trên nhiệt độ bạn nhập: {0} °C.', temperatureC)}</p>
    </details>
  )
}
