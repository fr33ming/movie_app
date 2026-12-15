/**
 * ScreeningDialog.tsx —— 管理员排片小弹窗（新增/修改场次）
 * 上半部分：影城 / 影厅 / 日期 三个下拉框（没全选好之前时间轴不可选）；
 * 中间：四个时间小框（时:分 - 时:分，冒号固定显示、用户不用输入，与时间轴双向同步）；
 * 下半部分：8:00 ~ 次日 2:00 的排片时间轴（一小时一刻度）：
 *   已排场次 = 深灰长条（条内写片名，始末时间写在长条上方），条后 20 分钟清场段 = 浅灰面积，都不可选；
 *   空档 = 白色；鼠标悬停出现半小时一跳的长条预览（以鼠标为中点，上方标始末时间），
 *   只在空档上出现/可点击，点击一下变成预选长条，上方出现 -10 -5 / +5 +10 平移按钮（时长不变）。
 * 时间冲突（含清场 20 分钟）时"确认场次"按钮不可点。
 */
import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import type { Cinema, OccupiedSlot, Room } from '../types'

/** 一条排片草稿（弹窗确认后回传给影片表单） */
export interface ScreeningDraft {
  id?: number            // 已入库的场次才有 id
  cinema_id: number
  room_id: number
  cinema_name?: string   // 展示用（确认时随草稿带回）
  room_name?: string
  date: string           // "YYYY-MM-DD"
  start: string          // "HH:MM"
  end: string            // "HH:MM"
}

const OPEN_MIN = 8 * 60      // 营业窗口起点 08:00
const WINDOW = 18 * 60       // 窗口总长 18 小时（08:00 ~ 次日 02:00）
const CLEANUP = 20           // 散场后清场分钟数（不可排片）
const SNAP = 30              // 时间轴吸附/预览步长（半小时）
const STRIP_H = 30           // 时间轴条高（px）

/** "HH:MM" → 相对 08:00 的分钟数；凌晨 0~7 点视为次日（02:00 → 1080）；非法返回 null */
function hmToMin(hm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hm || '').trim())
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  if (h < 8) h += 24
  return h * 60 + min - OPEN_MIN
}

/** 相对 08:00 的分钟数 → "HH:MM"（跨零点按 24 小时制回绕） */
function minToHm(win: number): string {
  const t = (OPEN_MIN + win) % (24 * 60)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/** 时间轴上的灰条：已排场次（数据库）或尚未入库的兄弟场次（本地） */
interface Bar { key: string; start: number; end: number; title: string }

export default function ScreeningDialog({ initial, movieTitle, defaultSpan, localSlots, onConfirm, onClose }: {
  initial?: ScreeningDraft | null   // 修改模式：带入原信息
  movieTitle: string                // 本地灰条上显示的片名
  defaultSpan: number               // 预览长条的默认时长（分钟，取影片片长）
  localSlots: ScreeningDraft[]      // 表单里尚未入库的其它场次（画灰条 + 参与冲突判断）
  onConfirm: (draft: ScreeningDraft) => void
  onClose: () => void
}) {
  const [cinemas, setCinemas] = useState<Cinema[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [occupied, setOccupied] = useState<OccupiedSlot[]>([])

  const [cinemaId, setCinemaId] = useState<number | null>(null)
  const [roomId, setRoomId] = useState<number | null>(null)
  const [date, setDate] = useState('')
  const [selStart, setSelStart] = useState<number | null>(null)
  const [selEnd, setSelEnd] = useState<number | null>(null)
  const [hoverMin, setHoverMin] = useState<number | null>(null)  // 鼠标在时间轴上的位置（分钟）
  // 时间四个小框：开始时/开始分/结束时/结束分（用户只填数字，冒号固定显示）
  const [sh, setSh] = useState('')
  const [sm, setSm] = useState('')
  const [eh, setEh] = useState('')
  const [em, setEm] = useState('')

  // 打开时用原信息预填（修改模式）
  useEffect(() => {
    if (!initial) return
    setCinemaId(initial.cinema_id)
    setRoomId(initial.room_id)
    setDate(initial.date)
    setSelStart(hmToMin(initial.start))
    setSelEnd(hmToMin(initial.end))
    const [a, b] = initial.start.split(':')
    const [c, d] = initial.end.split(':')
    setSh(a ?? ''); setSm(b ?? ''); setEh(c ?? ''); setEm(d ?? '')
  }, [initial])

  // 影城列表（按拼音顺序）
  useEffect(() => {
    api<Cinema[]>('/cinemas').then(rows =>
      setCinemas([...rows].sort((a, b) => a.name.localeCompare(b.name, 'zh'))))
      .catch(() => {})
  }, [])

  // 换影城 → 拉影厅列表
  useEffect(() => {
    if (cinemaId == null) { setRooms([]); return }
    api<Room[]>(`/cinemas/${cinemaId}/rooms`)
      .then(setRooms)
      .catch(() => setRooms([]))
  }, [cinemaId])

  // 影厅 + 日期齐了 → 拉这一天的排片占用（时间轴灰条 + 冲突判断都靠它）
  useEffect(() => {
    if (roomId == null || !date) { setOccupied([]); return }
    api<OccupiedSlot[]>(`/rooms/${roomId}/screenings?date=${date}`)
      .then(setOccupied)
      .catch(() => setOccupied([]))
  }, [roomId, date])

  // 可选日期：今天起 30 天（修改时原日期不在范围内就补进去）
  const dates = useMemo(() => {
    const arr: string[] = []
    const now = new Date()
    for (let i = 0; i <= 30; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
      arr.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    }
    if (initial?.date && !arr.includes(initial.date)) arr.unshift(initial.date)
    return arr
  }, [initial])

  const weekOf = (ds: string) => {
    const d = new Date(`${ds}T00:00:00`)
    return '日一二三四五六'[d.getDay()]
  }

  // 灰条 = 数据库已排（不含自己）+ 表单里还没入库的兄弟场次
  const bars: Bar[] = useMemo(() => {
    const db: Bar[] = occupied.filter(o => o.id !== initial?.id)
      .map(o => ({ key: `db${o.id}`, start: o.start, end: o.end, title: o.title }))
    // 只统计当前影厅、当前日期下的本地场次，别的影城/影厅/日期互不影响
    const local: Bar[] = localSlots
      .filter(s => !s.id && s.room_id === roomId && s.date === date)
      .map((s, i) => ({ key: `local${i}`, start: hmToMin(s.start)!, end: hmToMin(s.end)!, title: movieTitle }))
      .filter(b => b.start != null && b.end != null && b.end > b.start)
    return [...db, ...local]
  }, [occupied, localSlots, initial, movieTitle, roomId, date])

  // 冲突：与任一灰条的时间区间（各自加 20 分钟清场）重叠
  const conflicts = (s: number, e: number) =>
    bars.some(b => s < b.end + CLEANUP && b.start < e + CLEANUP)

  const hasConflict = selStart != null && selEnd != null && conflicts(selStart, selEnd)
  const timelineReady = cinemaId != null && roomId != null && date !== ''   // 三项没齐时间轴不可选
  const ready = timelineReady && selStart != null && selEnd != null &&
    selEnd > selStart && !hasConflict

  // 预览参数：有预选时沿用其时长（平移不改变时长），否则默认取影片片长
  const span = selStart != null && selEnd != null
    ? selEnd - selStart
    : Math.max(10, defaultSpan || 120)
  // 预览长条以鼠标位置为中线（鼠标落在预览条中间），起点按半小时取整并夹在窗口内
  const previewStart = timelineReady && hoverMin != null
    ? Math.min(Math.max(0, Math.round((hoverMin - span / 2) / SNAP) * SNAP), Math.max(0, WINDOW - span))
    : null
  const previewEnd = previewStart != null ? previewStart + span : null
  // 预览只出现在空档上：碰到已排/清场的区域就不显示、也不能点击选中
  const previewVisible = previewStart != null && previewEnd != null &&
    !conflicts(previewStart, previewEnd)

  function applySelection(s: number, e: number) {
    setSelStart(s)
    setSelEnd(e)
    const [a, b] = minToHm(s).split(':')
    const [c, d] = minToHm(e).split(':')
    setSh(a); setSm(b); setEh(c); setEm(d)
  }

  // 四个时间小框手输：只收数字，四项都齐全且合法、start < end 时反向同步到时间轴
  function onPartChange(which: 'sh' | 'sm' | 'eh' | 'em', raw: string) {
    const v = raw.replace(/\D/g, '').slice(0, 2)
    const next = { sh, sm, eh, em, [which]: v }
    setSh(next.sh); setSm(next.sm); setEh(next.eh); setEm(next.em)
    if (next.sh === '' || next.sm === '' || next.eh === '' || next.em === '') return
    const s = hmToMin(`${next.sh}:${next.sm.padStart(2, '0')}`)
    const e = hmToMin(`${next.eh}:${next.em.padStart(2, '0')}`)
    if (s != null && e != null && s >= 0 && e <= WINDOW && s < e) {
      setSelStart(s)
      setSelEnd(e)
    }
  }

  // 微调按钮：整体平移（时长不变，始终对得上影片总时长）；
  // 平移到越界或撞上已排/清场区域就不动
  function shiftBar(delta: number) {
    if (selStart == null || selEnd == null) return
    const dur = selEnd - selStart
    const ns = selStart + delta
    const ne = ns + dur
    if (ns < 0 || ne > WINDOW) return
    if (conflicts(ns, ne)) return
    applySelection(ns, ne)
  }

  // 鼠标在轴上移动：预览以鼠标所在时间为中线（场次信息没选全时不可选）
  function onStripHover(e: React.MouseEvent<HTMLDivElement>) {
    if (!timelineReady) { setHoverMin(null); return }
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1)
    setHoverMin(ratio * WINDOW)
  }

  function onStripClick() {
    if (!previewVisible || previewStart == null || previewEnd == null) return
    applySelection(previewStart, previewEnd)
  }

  function confirm() {
    if (!ready || roomId == null || selStart == null || selEnd == null) return
    onConfirm({
      id: initial?.id,
      cinema_id: cinemaId!,
      room_id: roomId,
      cinema_name: cinemas.find(c => c.id === cinemaId)?.name,
      room_name: rooms.find(r => r.id === roomId)?.name,
      date,
      start: minToHm(selStart),
      end: minToHm(selEnd),
    })
  }

  const pct = (win: number) => `${(win / WINDOW) * 100}%`

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}>
      <div className="max-h-[90vh] w-[960px] max-w-full overflow-auto rounded-lg border border-slate-800 bg-slate-900 p-6"
        onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{initial ? '修改场次' : '新增场次'}</h2>
          <button className="btn btn-sm btn-ghost" onClick={onClose}>✕</button>
        </div>

        {/* 影城 / 影厅 / 日期 三个下拉框 */}
        <div className="grid grid-cols-3 gap-3">
          <div className="field">影城
            <select value={cinemaId ?? ''}
              onChange={e => {
                setCinemaId(e.target.value === '' ? null : Number(e.target.value))
                setRoomId(null); setOccupied([]); setHoverMin(null)
              }}>
              <option value="">请选择影城</option>
              {cinemas.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">影厅
            <select value={roomId ?? ''} disabled={cinemaId == null}
              onChange={e => {
                setRoomId(e.target.value === '' ? null : Number(e.target.value))
                setOccupied([]); setHoverMin(null)
              }}>
              <option value="">请选择影厅</option>
              {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div className="field">日期
            <select value={date} disabled={cinemaId == null}
              onChange={e => { setDate(e.target.value); setOccupied([]); setHoverMin(null) }}>
              <option value="">请选择日期</option>
              {dates.map(d => (
                <option key={d} value={d}>
                  {d.slice(5)} 周{weekOf(d)}{d === dates[0] ? '（今天）' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 时间框：时:分 - 时:分（四个小框，只填数字，冒号固定显示），与时间轴双向同步 */}
        <div className="mt-4 flex items-center gap-1.5 text-sm">
          <span className="mr-1 text-slate-400">时间</span>
          <input className="w-11 px-1 text-center" inputMode="numeric" maxLength={2}
            placeholder="时" value={sh} onChange={e => onPartChange('sh', e.target.value)} />
          <span className="text-slate-500">:</span>
          <input className="w-11 px-1 text-center" inputMode="numeric" maxLength={2}
            placeholder="分" value={sm} onChange={e => onPartChange('sm', e.target.value)} />
          <span className="mx-1 text-slate-500">-</span>
          <input className="w-11 px-1 text-center" inputMode="numeric" maxLength={2}
            placeholder="时" value={eh} onChange={e => onPartChange('eh', e.target.value)} />
          <span className="text-slate-500">:</span>
          <input className="w-11 px-1 text-center" inputMode="numeric" maxLength={2}
            placeholder="分" value={em} onChange={e => onPartChange('em', e.target.value)} />
          <span className="muted ml-2">营业时间 8:00 ~ 次日 2:00 · 每场散场后清场 20 分钟</span>
        </div>

        {/* 排片时间轴 */}
        <div className="mt-3 rounded-md border border-slate-800 bg-slate-950 p-3 select-none">
          <div className="relative" style={{ height: STRIP_H + 72 }}>
            {/* 顶部标签区：预览/预选的始末时间 + 平移按钮（顺序 -10 -5 / +5 +10） */}
            <div className="absolute inset-x-0 top-0" style={{ height: 24 }}>
              {previewVisible && previewStart != null && previewEnd != null && (
                <>
                  <span className="absolute top-0 -translate-x-1/2 text-[10px] whitespace-nowrap text-slate-400"
                    style={{ left: pct(previewStart) }}>{minToHm(previewStart)}</span>
                  <span className="absolute top-0 -translate-x-1/2 text-[10px] whitespace-nowrap text-slate-400"
                    style={{ left: pct(previewEnd) }}>{minToHm(previewEnd)}</span>
                </>
              )}
              {selStart != null && selEnd != null && (
                <>
                  <span className="absolute top-0 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap"
                    style={{ left: pct(selStart) }}>
                    <button className="rounded bg-slate-700 px-1 text-[10px] hover:bg-slate-600"
                      title="整体前移 10 分钟" onClick={() => shiftBar(-10)}>-10</button>
                    <button className="rounded bg-slate-700 px-1 text-[10px] hover:bg-slate-600"
                      title="整体前移 5 分钟" onClick={() => shiftBar(-5)}>-5</button>
                    <span className="ml-0.5 text-[10px] font-bold text-amber-500">{minToHm(selStart)}</span>
                  </span>
                  <span className="absolute top-0 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap"
                    style={{ left: pct(selEnd) }}>
                    <span className="mr-0.5 text-[10px] font-bold text-amber-500">{minToHm(selEnd)}</span>
                    <button className="rounded bg-slate-700 px-1 text-[10px] hover:bg-slate-600"
                      title="整体后移 5 分钟" onClick={() => shiftBar(5)}>+5</button>
                    <button className="rounded bg-slate-700 px-1 text-[10px] hover:bg-slate-600"
                      title="整体后移 10 分钟" onClick={() => shiftBar(10)}>+10</button>
                  </span>
                </>
              )}
            </div>

            {/* 已排场次两端时间：显示在长条上方（不放进长条内） */}
            <div className="absolute inset-x-0" style={{ top: 24, height: 16 }}>
              {bars.map(b => (
                <Fragment key={b.key}>
                  <span className="absolute top-0 text-[9px] leading-none whitespace-nowrap text-slate-400"
                    style={{ left: pct(b.start) }}>{minToHm(b.start)}</span>
                  <span className="absolute top-0 -translate-x-full text-[9px] leading-none whitespace-nowrap text-slate-400"
                    style={{ left: pct(b.end) }}>{minToHm(b.end)}</span>
                </Fragment>
              ))}
            </div>

            {/* 轴体：白色空档 + 已排场次 + 清场灰色面积 + 预览/预选 */}
            <div className={`absolute inset-x-0 overflow-hidden rounded bg-slate-300 ${
              timelineReady ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
              style={{ top: 40, height: STRIP_H }}
              onMouseMove={onStripHover}
              onMouseLeave={() => setHoverMin(null)}
              onClick={onStripClick}>
              {/* 散场后 20 分钟清场：整块浅灰色面积（直接按时间轴坐标定位，同样不可选） */}
              {bars.map(b => b.end < WINDOW && (
                <div key={`${b.key}-cleanup`} className="absolute top-0 bg-slate-400"
                  style={{ left: pct(b.end), width: pct(Math.min(CLEANUP, WINDOW - b.end)), height: '100%' }} />
              ))}
              {bars.map(b => (
                <div key={b.key}
                  className="absolute top-0 flex items-center overflow-hidden rounded-sm bg-slate-600 px-1"
                  style={{ left: pct(b.start), width: pct(b.end - b.start), height: '100%' }}>
                  <span className="w-full truncate text-center text-[10px] text-slate-100">{b.title}</span>
                </div>
              ))}
              {previewVisible && previewStart != null && previewEnd != null && (
                <div className="absolute top-0 rounded-sm bg-amber-500/40"
                  style={{ left: pct(previewStart), width: pct(previewEnd - previewStart), height: '100%' }} />
              )}
              {selStart != null && selEnd != null && (
                <div className={`absolute top-0 rounded-sm ring-1 ${hasConflict ? 'bg-rose-500 ring-rose-300' : 'bg-amber-500 ring-amber-300'}`}
                  style={{ left: pct(selStart), width: pct(selEnd - selStart), height: '100%' }} />
              )}
            </div>

            {/* 整点刻度 */}
            <div className="absolute inset-x-0" style={{ top: 40 + STRIP_H + 2, height: 30 }}>
              {Array.from({ length: WINDOW / 60 + 1 }, (_, i) => {
                const h = (8 + i) % 24
                const label = i === 0 ? '8点' : i >= 16 ? `次日${h}点` : `${h}`
                const edge = i === 0
                  ? { transform: 'translateX(0)', alignItems: 'flex-start' as const }
                  : i === WINDOW / 60
                    ? { transform: 'translateX(-100%)', alignItems: 'flex-end' as const }
                    : { transform: 'translateX(-50%)' }
                return (
                  <div key={i} className="absolute top-0 flex flex-col items-center"
                    style={{ left: pct(i * 60), ...edge }}>
                    <span className="h-1.5 w-px bg-slate-600" />
                    <span className="mt-0.5 whitespace-nowrap text-[9px] text-slate-500">{label}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* 底部按钮：冲突/信息不全时确认不可点 */}
        <div className="mt-5 flex items-center justify-end gap-2.5">
          {selStart != null && selEnd != null && hasConflict &&
            <span className="mr-auto text-[13px] text-rose-400">时间段与其它场次冲突</span>}
          <button className="btn btn-ghost" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={!ready} onClick={confirm}>确认场次</button>
        </div>
      </div>
    </div>
  )
}
