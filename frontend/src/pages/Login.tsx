/**
 * Login.tsx —— 登录 / 注册页
 * =====================================
 * 一个页面两种模式（tab 切换）：登录 or 注册。
 * 提交后调用 auth.tsx 里的 login()/register()，
 * 成功后会自动写入全局登录状态，然后跳回"来时的页面"或首页。
 */
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useToast } from '../toast'

export default function Login() {
  const { login, register, user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  // mode 决定表单是"登录"还是"注册"
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [error, setError] = useState('')       // 表单错误提示
  const [busy, setBusy] = useState(false)      // 防重复提交

  // 登录成功后要跳的地址：从哪里来就回哪里去（未登录访问受保护页时被记下）
  const from = (location.state as any)?.from || '/'

  // 已登录则不必停留（副作用要放在 useEffect 里，不能直接在渲染期导航）
  useEffect(() => {
    if (user) navigate(from, { replace: true })
  }, [user, from, navigate])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault() // 阻止浏览器默认的表单刷新行为
    setError('')
    setBusy(true)
    try {
      if (mode === 'login') {
        await login(username, password)
        toast('登录成功，欢迎回来 👋')
      } else {
        await register(username, password, nickname || username)
        toast('注册成功，已自动登录 🎉')
      }
      navigate(from, { replace: true })
    } catch (err: any) {
      setError(err.message) // 后端返回的中文错误文案（如"密码至少 6 位"）
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-950">
      <div className="w-[400px] rounded-lg border border-slate-800 bg-slate-900 p-8 pt-8.5">
        <div className="mb-1.5 text-center text-[40px]">🎬</div>
        <h1 className="mb-1 text-center text-[22px]">影约 · 电影预约平台</h1>
        <p className="mb-6 text-center text-[13px] text-slate-400">挑一个好座位，赴一场光影之约</p>

        {/* ---- 模式切换 tab ---- */}
        <div className="mb-5.5 flex rounded-lg bg-slate-800 p-1">
          {(['login', 'register'] as const).map(m => (
            <button key={m} onClick={() => setMode(m)}
              className={`flex-1 cursor-pointer rounded-md border-none px-2 py-2 text-sm transition-colors ${mode === m
                ? 'bg-amber-500 font-bold text-slate-950'
                : 'bg-transparent text-slate-400 hover:text-slate-100'}`}>
              {m === 'login' ? '登录' : '注册'}
            </button>
          ))}
        </div>

        <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
          <input
            className="px-3.5 py-3"
            placeholder="用户名（3~20 位字母/数字/下划线）"
            value={username}
            onChange={e => setUsername(e.target.value)}
          />
          {/* 注册模式多一个昵称输入框 */}
          {mode === 'register' && (
            <input
              className="px-3.5 py-3"
              placeholder="昵称（可选，默认同用户名）"
              value={nickname}
              onChange={e => setNickname(e.target.value)}
            />
          )}
          <input
            className="px-3.5 py-3"
            type="password"
            placeholder="密码（至少 6 位）"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
          {error && <div className="text-[13px] text-rose-500">{error}</div>}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? '请稍候…' : mode === 'login' ? '登 录' : '注 册'}
          </button>
        </form>

        {/* 演示账号提示：答辩/试用时直接点填 */}
        <div className="mt-4.5 rounded-lg bg-slate-800 px-3.5 py-2.5 text-[12.5px] leading-[1.8] text-slate-400">
          演示账号：<b>demo</b> / 123456（普通用户）　<b>admin</b> / admin123（管理员）<br />
          也可以直接注册一个新账号体验完整流程。
        </div>
      </div>
    </div>
  )
}
