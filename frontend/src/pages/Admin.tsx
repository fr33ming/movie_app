/**
 * Admin.tsx —— 影片管理页（仅管理员可见）
 * 电影弹窗：片名/类型/片长/导演/海报/简介/场次，全部必填；
 *   海报 = 上传磁盘图片文件（读成 dataURL 随表单提交）；
 *   场次 = 列表（每条带修改/删除）+ "新增场次"按钮 → 排片时间轴小弹窗。
 * 保存时基本信息 + 场次列表一次性提交，后端整体校验冲突并同步。
 */
import { useCallback, useEffect, useState } from 'react'
import { api, BASE_URL } from '../api'
import { useToast } from '../toast'
import ScreeningDialog, { type ScreeningDraft } from '../components/ScreeningDialog'
import type { AdminScreening, Movie, MovieListResp } from '../types'

interface MovieForm {
  title: string
  genre: string
  duration: number
  director: string
  description: string
  poster: string | null          // 海报 dataURL；编辑时不传 = 保留原图
  screenings: AdminScreening[]   // 场次列表（编辑已有电影时从后端带出）
}

const EMPTY_FORM: MovieForm = {
  title: '', genre: '科幻', duration: 120, director: '', description: '',
  poster: null, screenings: [],
}

const GENRES = ['科幻', '动作', '喜剧', '爱情', '动画', '悬疑', '剧情', '恐怖']

export default function Admin() {
  const toast = useToast()
  const [list, setList] = useState<Movie[]>([])
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<any[]>([])

  const [editing, setEditing] = useState<(MovieForm & { id?: number }) | null>(null)
  // 排片小弹窗：index = 场次列表下标（-1 = 新增）
  const [screDialog, setScreDialog] = useState<{ index: number } | null>(null)

  const fetchList = useCallback(() => {
    api<MovieListResp>(`/movies?search=${encodeURIComponent(search)}&sort=hot&page_size=24`)
      .then(d => setList(d.items))
  }, [search])
  useEffect(fetchList, [fetchList])

  useEffect(() => {
    api<any[]>('/stats/users').then(setUsers).catch(() => {})
  }, [])

  function openCreate() { setEditing({ ...EMPTY_FORM, screenings: [] }) }

  function openEdit(m: Movie) {
    setEditing({
      id: m.id, title: m.title, genre: m.genre, duration: m.duration,
      director: m.director, description: m.description,
      poster: null, screenings: [],
    })
    // 带出该电影已有的全部场次（含已开演的，管理端要能看到/调整）
    api<AdminScreening[]>(`/movies/${m.id}/screenings`)
      .then(rows => setEditing(cur => (cur && cur.id === m.id ? { ...cur, screenings: rows } : cur)))
      .catch(() => {})
  }

  // 全部必填：基本信息齐 + 海报（新增必须传图，编辑不传 = 保留原图）
  const formReady = !!editing && !!editing.title.trim() && !!editing.director.trim() &&
    !!editing.description.trim() && editing.duration > 0 &&
    (!!editing.poster || !!editing.id)

  function onPosterFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !editing) return
    const reader = new FileReader()
    reader.onload = () => setEditing({ ...editing, poster: String(reader.result) })
    reader.readAsDataURL(file)
    e.target.value = ''   // 允许再次选择同一张图
  }

  function removeScreening(index: number) {
    if (!editing) return
    const s = editing.screenings[index]
    const tip = s.id ? `\n该场次已保存：保存影片后，它挂着的预约记录会一并删除！` : ''
    if (!confirm(`确定删除场次《${s.cinema_name} ${s.room_name} ${s.date.slice(5)} ${s.start}-${s.end}》吗？${tip}`)) return
    setEditing({ ...editing, screenings: editing.screenings.filter((_, i) => i !== index) })
  }

  // 排片小弹窗确认：替换原场次（修改）或追加（新增）
  function confirmScreening(draft: ScreeningDraft, index: number) {
    setEditing(cur => {
      if (!cur) return cur
      const list = [...cur.screenings]
      const item: AdminScreening = {
        id: draft.id,
        room_id: draft.room_id,
        cinema_id: draft.cinema_id,
        cinema_name: draft.cinema_name || '',
        room_name: draft.room_name || '',
        date: draft.date, start: draft.start, end: draft.end,
      }
      if (index >= 0) list[index] = item
      else list.push(item)
      return { ...cur, screenings: list }
    })
    setScreDialog(null)
  }

  async function handleSave() {
    if (!editing || !formReady) return
    const payload = {
      title: editing.title, genre: editing.genre, duration: editing.duration,
      director: editing.director, description: editing.description,
      poster: editing.poster ?? undefined,   // 编辑时不传 = 保留原图
      screenings: editing.screenings.map(s => ({
        id: s.id, room_id: s.room_id, date: s.date, start: s.start, end: s.end,
      })),
    }
    try {
      if (editing.id) {
        await api(`/movies/${editing.id}`, 'PUT', payload)
        toast('修改成功')
      } else {
        await api('/movies', 'POST', payload)
        toast('新增成功')
      }
      setEditing(null)
      fetchList()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  async function handleDelete(m: Movie) {
    if (!confirm(`确定删除《${m.title}》吗？\n它的 ${m.res_count} 条预约和 ${m.rating_count} 条评分会一并删除！`)) return
    try {
      await api(`/movies/${m.id}`, 'DELETE')
      toast('已删除')
      fetchList()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  return (
    <div>
      <h1 className="page-title">影片管理</h1>
      <p className="page-desc">管理员视角：维护电影信息与排片，新增/修改/删除即时生效</p>

      <div className="toolbar">
        <div className="search-box">
          <input placeholder="搜索要管理的电影…" value={search}
            onChange={e => setSearch(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={openCreate}>新增电影</button>
      </div>

      <div className="chart-card wide" style={{ marginBottom: 30 }}>
        <table className="table">
          <thead>
            <tr><th>ID</th><th>片名</th><th>类型</th><th>票价</th>
              <th>预约量</th><th>均分</th><th>操作</th></tr>
          </thead>
          <tbody>
            {list.map(m => (
              <tr key={m.id}>
                <td className="muted">{m.id}</td>
                <td><b>{m.title}</b></td>
                <td><span className="chip chip-gold">{m.genre}</span></td>
                <td>¥{m.price}</td>
                <td>{m.res_count}</td>
                <td>{m.avg_score.toFixed(1)}</td>
                <td>
                  <button className="btn btn-sm" onClick={() => openEdit(m)}>编辑</button>
                  <button className="btn btn-sm btn-danger ml-2"
                    onClick={() => handleDelete(m)}>删除</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="section-title">用户活跃榜</h2>
      <div className="chart-card wide">
        <table className="table">
          <thead>
            <tr><th>#</th><th>用户名</th><th>昵称</th><th>角色</th>
              <th>有效预约</th><th>累计消费 ¥</th><th>注册时间</th></tr>
          </thead>
          <tbody>
            {users.map((u, i) => (
              <tr key={u.id}>
                <td className="muted">{i + 1}</td>
                <td>{u.username}</td>
                <td>{u.nickname}</td>
                <td>{u.role === 'admin'
                  ? <span className="chip chip-red">管理员</span>
                  : <span className="chip chip-blue">用户</span>}</td>
                <td>{u.res_count}</td>
                <td>{u.total_spend?.toFixed?.(0)}</td>
                <td className="muted">{u.created_at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setEditing(null)}>
          <div className="max-h-[88vh] w-[560px] max-w-full overflow-auto rounded-lg border border-slate-800 bg-slate-900 p-6"
            onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{editing.id ? '编辑电影' : '新增电影'}</h2>
              <button className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>✕</button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="field col-span-full">片名
                <input value={editing.title}
                  onChange={e => setEditing({ ...editing, title: e.target.value })} />
              </div>
              <div className="field">类型
                <select value={editing.genre}
                  onChange={e => setEditing({ ...editing, genre: e.target.value })}>
                  {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div className="field">片长（分钟）
                <input type="number" min={30} max={300} value={editing.duration}
                  onChange={e => setEditing({ ...editing, duration: Number(e.target.value) })} />
              </div>
              <div className="field col-span-full">导演
                <input value={editing.director}
                  onChange={e => setEditing({ ...editing, director: e.target.value })} />
              </div>
              <div className="field col-span-full">海报
                <div className="flex items-center gap-3">
                  {(editing.poster || editing.id) && (
                    <img src={editing.poster ?? `${BASE_URL}/movies/${editing.id}/poster`}
                      alt="海报预览" className="h-24 w-17 rounded-md border border-slate-700 object-cover" />
                  )}
                  <input type="file" accept="image/png,image/jpeg,image/gif,image/webp"
                    onChange={onPosterFile}
                    className="file:mr-3 file:cursor-pointer file:rounded-md file:border-0
                      file:bg-slate-800 file:px-3 file:py-1.5 file:text-slate-200
                      hover:file:bg-slate-700" />
                </div>
              </div>
              <div className="field col-span-full">简介
                <textarea rows={3} value={editing.description}
                  onChange={e => setEditing({ ...editing, description: e.target.value })} />
              </div>

              <div className="col-span-full">
                <div className="field">场次（{editing.screenings.length}）</div>
                <div className="mt-1.5 flex flex-col gap-1.5">
                  {editing.screenings.length === 0 &&
                    <div className="rounded-md border border-slate-800 px-3 py-2.5 text-[13px] text-slate-500">
                      还没有场次，点下方"新增场次"排片
                    </div>}
                  {editing.screenings.map((s, i) => (
                    <div key={s.id ?? `new-${i}`}
                      className="flex items-center gap-2.5 rounded-md border border-slate-800 bg-slate-950/60 px-3 py-2 text-[13px]">
                      <span className="truncate">
                        {s.cinema_name} · {s.room_name} · {s.date.slice(5)} {s.start}-{s.end}
                      </span>
                      <span className="ml-auto shrink-0">
                        <button className="btn btn-sm" onClick={() => setScreDialog({ index: i })}>修改</button>
                        <button className="btn btn-sm btn-danger ml-1.5" onClick={() => removeScreening(i)}>删除</button>
                      </span>
                    </div>
                  ))}
                </div>
                <button className="btn btn-sm mt-2.5"
                  onClick={() => setScreDialog({ index: -1 })}>＋ 新增场次</button>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button className="btn btn-ghost" onClick={() => setEditing(null)}>取消</button>
              <button className="btn btn-primary" disabled={!formReady} onClick={handleSave}>保存</button>
            </div>
          </div>
        </div>
      )}

      {/* 排片时间轴小弹窗（叠在电影弹窗之上） */}
      {editing && screDialog && (
        <ScreeningDialog
          initial={screDialog.index >= 0 ? editing.screenings[screDialog.index] : null}
          movieTitle={editing.title || '新电影'}
          defaultSpan={editing.duration}
          localSlots={editing.screenings.filter((_, i) => i !== screDialog.index)}
          onConfirm={draft => confirmScreening(draft, screDialog.index)}
          onClose={() => setScreDialog(null)}
        />
      )}
    </div>
  )
}
