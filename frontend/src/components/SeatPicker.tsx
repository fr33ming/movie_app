/**
 * SeatPicker.tsx —— 座位格子图（选座购票用）
 * 后端返回 rows×cols 的布局 + 座位状态；col_no 跳号处渲染成过道。
 * 三种格子：空（可选）/ 售（置灰）/ 我选的（高亮）；自己的旧座 mine 高亮但可点。
 */
import type { SeatMap } from '../types'

const CELL = 22 // 座位格子边长（px）
const GAP = 4
const AISLE = 14 // 过道宽度（px）

export default function SeatPicker({ map, selected, disabled, onToggle }: {
  map: SeatMap
  selected: number[]              // 已选座位在 seats 数组里的下标
  disabled: boolean               // 选座数量已达上限时禁止再选
  onToggle: (index: number) => void
}) {
  if (map.seats.length === 0) return <div className="empty">该场次暂无座位图</div>
  const selectedSet = new Set(selected)
  // 按排分组，保持后端给的排/座顺序
  const byRow = new Map<number, typeof map.seats>()
  for (const s of map.seats) {
    if (!byRow.has(s.row)) byRow.set(s.row, [])
    byRow.get(s.row)!.push(s)
  }
  return (
    <div className="flex flex-col items-center gap-1.5 overflow-x-auto py-1">
      <div className="mb-1 text-center text-[11px] tracking-[0.5em] text-slate-500">银 幕</div>
      {[...byRow.keys()].sort((a, b) => a - b).map(row => (
        <div className="flex items-center justify-center"
          key={row} style={{ gap: GAP }}>
          <span className="w-5 shrink-0 text-center text-[10px] text-slate-500">{row}</span>
          {byRow.get(row)!.map((s, i) => {
            const idx = map.seats.indexOf(s)
            const isSel = selectedSet.has(idx)
            // 自己的旧座在库里也是'售'，但只要没被取消就始终可点（取消/恢复）
            const clickable = isSel || (s.mine && !s.party_by)
            const cls = s.party_by
              ? 'bg-sky-500 cursor-not-allowed'   // 队友已选（也是'售'，要优先判）
              : isSel
                ? 'bg-amber-500 cursor-pointer'   // 含旧座：点一下取消
                : s.mine
                  ? 'bg-amber-500/40 ring-1 ring-amber-500 cursor-pointer'  // 已取消的旧座
                  : s.status === '售'
                    ? 'bg-slate-800 cursor-not-allowed'
                    : 'bg-slate-500 hover:bg-slate-400 cursor-pointer'
            // 该排第一个座位前面若因跳号出现空位，插一个过道占位
            const prev = byRow.get(row)![i - 1]
            const aisle = i > 0 && s.col - prev.col > 1 ? <span key={`a${i}`} style={{ width: AISLE }} /> : null
            return (
              <span key={s.col} className="flex" style={{ gap: GAP }}>
                {aisle}
                <button title={`${row}排${s.col}座${s.party_by ? `（${s.party_by} 已选）`
                  : isSel && s.mine ? '（我的旧座，点击取消）'
                  : isSel ? '（已选，点击取消）'
                  : s.mine ? '（已取消的旧座，点击恢复）'
                  : s.status === '售' ? '（已售）' : ''}`}
                  disabled={s.party_by || (!clickable && s.status === '售') ||
                    (disabled && !isSel)}
                  className={`shrink-0 rounded-[3px] ${cls}`}
                  style={{ width: CELL, height: CELL }}
                  onClick={() => onToggle(idx)} />
              </span>
            )
          })}
          <span className="w-5 shrink-0" />
        </div>
      ))}
      <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5"><i className="inline-block rounded-[3px] bg-slate-500" style={{ width: CELL - 6, height: CELL - 6 }} />可选</span>
        <span className="flex items-center gap-1.5"><i className="inline-block rounded-[3px] bg-amber-500" style={{ width: CELL - 6, height: CELL - 6 }} />已选</span>
        <span className="flex items-center gap-1.5"><i className="inline-block rounded-[3px] bg-slate-800" style={{ width: CELL - 6, height: CELL - 6 }} />已售</span>
        {map.seats.some(s => s.party_by) && (
          <span className="flex items-center gap-1.5"><i className="inline-block rounded-[3px] bg-sky-500" style={{ width: CELL - 6, height: CELL - 6 }} />小伙伴已选</span>
        )}
      </div>
    </div>
  )
}