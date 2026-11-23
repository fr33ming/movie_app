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
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-logo">🎬</div>
        <h1>影约 · 电影预约平台</h1>
        <p className="login-tip">挑一个好座位，赴一场光影之约</p>

        {/* ---- 模式切换 tab ---- */}
        <div className="login-tabs">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>登录</button>
          <button className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>注册</button>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          <input
            placeholder="用户名（3~20 位字母/数字/下划线）"
            value={username}
            onChange={e => setUsername(e.target.value)}
          />
          {/* 注册模式多一个昵称输入框 */}
          {mode === 'register' && (
            <input
              placeholder="昵称（可选，默认同用户名）"
              value={nickname}
              onChange={e => setNickname(e.target.value)}
            />
          )}
          <input
            type="password"
            placeholder="密码（至少 6 位）"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
          {error && <div className="login-error">{error}</div>}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? '请稍候…' : mode === 'login' ? '登 录' : '注 册'}
          </button>
        </form>

        {/* 演示账号提示：答辩/试用时直接点填 */}
        <div className="demo-hint">
          演示账号：<b>demo</b> / 123456（普通用户）　<b>admin</b> / admin123（管理员）<br />
          也可以直接注册一个新账号体验完整流程。
        </div>
      </div>
    </div>
  )
}
