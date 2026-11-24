/**
 * Admin.tsx —— 影片管理页（仅管理员可见）
 * =====================================
 * 两个板块：
 *   1. 电影管理：表格展示全部电影 + [新增][编辑][删除] —— 完整的 CRUD 流程
 *      新增/编辑共用一个模态框表单（editing 为 null 时是新增，有值时是编辑）
 *   2. 用户活跃榜：管理员专属接口，展示每个用户的预约量与消费额
 */
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useToast } from '../toast'
import type { Movie, MovieListResp } from '../types'

/** 表单用的电影数据结构（release_date 用空字符串方便 input[type=date] 绑定） */
interface MovieForm {
  title: string; genre: string; duration: number; release_date: string
  price: number; director: string; description: string; poster_color: string
}
const EMPTY_FORM: MovieForm = {
  title: '', genre: '科幻', duration: 120, release_date: '',
  price: 40, director: '', description: '', poster_color: '#312e81',
}

export default function Admin() {
  const toast = useToast()
  const [list, setList] = useState<Movie[]>([])
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<any[]>([])  // 用户活跃榜

  // 模态框状态：null=关闭；{}=新增模式；{id...}=编辑模式
  const [editing, setEditing] = useState<(MovieForm & { id?: number }) | null>(null)

  const fetchList = useCallback(() => {
    api<MovieListResp>(`/movies?search=${encodeURIComponent(search)}&sort=hot&page_size=24`)
      .then(d => setList(d.items))
  }, [search])
  useEffect(fetchList, [fetchList])

  useEffect(() => {
    api<any[]>('/stats/users').then(setUsers).catch(() => {})
  }, [])

  /** 打开"新增"模态框 */
  function openCreate() { setEditing({ ...EMPTY_FORM }) }

  /** 打开"编辑"模态框：把行数据填进表单 */
  function openEdit(m: Movie) {
    setEditing({
      id: m.id, title: m.title, genre: m.genre, duration: m.duration,
      release_date: m.release_date || '', price: m.price,
      director: m.director, description: m.description, poster_color: m.poster_color,
    })
  }

  /** 提交表单：有 id 走 PUT 修改，没有 id 走 POST 新增 */
  async function handleSave() {
    if (!editing) return
    try {
      if (editing.id) {
        await api(`/movies/${editing.id}`, 'PUT', editing)
        toast('修改成功')
      } else {
        await api('/movies', 'POST', editing)
        toast('新增成功')
      }
      setEditing(null)   // 关闭模态框
      fetchList()        // 刷新表格
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  /** 删除电影：外键级联会清掉相关预约与评分，弹窗二次确认 */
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
      <p className="page-desc">管理员视角：维护电影信息，新增/修改/删除即时生效</p>

      <div className="toolbar">
        <div className="search-box">
          <input placeholder="搜索要管理的电影…" value={search}
            onChange={e => setSearch(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={openCreate}>＋ 新增电影</button>
      </div>

      {/* ---- 电影管理表格 ---- */}
      <div className="chart-card wide" style={{ marginBottom: 30 }}>
        <table className="table">
          <thead>
            <tr><th>ID</th><th>片名</th><th>类型</th><th>上映</th><th>票价</th>
              <th>预约量</th><th>均分</th><th>操作</th></tr>
          </thead>
          <tbody>
            {list.map(m => (
              <tr key={m.id}>
                <td className="muted">{m.id}</td>
                <td><b>{m.title}</b></td>
                <td><span className="chip chip-gold">{m.genre}</span></td>
                <td className="muted">{m.release_date}</td>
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

      {/* ---- 用户活跃榜（管理员专属） ---- */}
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

      {/* ---- 新增/编辑模态框 ---- */}
      {editing && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60" onClick={() => setEditing(null)}>
          {/* 点遮罩关闭；点击内容区 stopPropagation 防误关 */}
          <div className="max-h-[86vh] w-[460px] overflow-auto rounded-lg border border-slate-800 bg-slate-900 p-6" onClick={e => e.stopPropagation()}>
            <h2 className="mb-4.5 text-lg">{editing.id ? '编辑电影' : '新增电影'}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="field col-span-full">片名 *
                <input value={editing.title}
                  onChange={e => setEditing({ ...editing, title: e.target.value })} />
              </div>
              <div className="field">类型
                <select value={editing.genre}
                  onChange={e => setEditing({ ...editing, genre: e.target.value })}>
                  {['科幻', '动作', '喜剧', '爱情', '动画', '悬疑', '剧情', '恐怖'].map(g =>
                    <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div className="field">票价（元）
                <input type="number" value={editing.price}
                  onChange={e => setEditing({ ...editing, price: Number(e.target.value) })} />
              </div>
              <div className="field">片长（分钟）
                <input type="number" value={editing.duration}
                  onChange={e => setEditing({ ...editing, duration: Number(e.target.value) })} />
              </div>
              <div className="field">上映日期
                <input type="date" value={editing.release_date}
                  onChange={e => setEditing({ ...editing, release_date: e.target.value })} />
              </div>
              <div className="field">导演
                <input value={editing.director}
                  onChange={e => setEditing({ ...editing, director: e.target.value })} />
              </div>
              <div className="field">海报主题色
                <input type="color" value={editing.poster_color}
                  onChange={e => setEditing({ ...editing, poster_color: e.target.value })} />
              </div>
              <div className="field col-span-full">简介
                <textarea rows={3} value={editing.description}
                  onChange={e => setEditing({ ...editing, description: e.target.value })} />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button className="btn btn-ghost" onClick={() => setEditing(null)}>取消</button>
              <button className="btn btn-primary" onClick={handleSave}>保存</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
