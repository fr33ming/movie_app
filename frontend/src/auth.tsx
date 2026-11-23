/**
 * auth.tsx —— 全局登录状态管理
 * =====================================
 * 很多页面都要回答"现在是谁登录了？"，所以把登录状态放进 React Context：
 *   - user 为 null  → 未登录
 *   - user 有值     → 已登录（含角色，用来控制"管理"入口的显隐）
 * 同时提供 login() / logout()，任何组件 useAuth() 即可读写。
 */
import { createContext, useContext, useEffect, useState } from 'react'
import { api, clearSession, getToken, getUser, saveSession } from './api'
import type { User } from './types'

interface AuthState {
  user: User | null                        // 当前登录用户，null = 未登录
  login: (username: string, password: string) => Promise<void>
  register: (username: string, password: string, nickname: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState>({
  user: null,
  login: async () => {},
  register: async () => {},
  logout: () => {},
})

/** 页面里拿登录状态就用这个 hook */
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // 初始值直接从 localStorage 恢复，这样"刷新页面不丢登录态"
  const [user, setUser] = useState<User | null>(getUser())

  // 页面首次加载时向后端校验一次 token 是否仍有效（防止 token 过期后还显示已登录）
  useEffect(() => {
    if (!getToken()) return
    api<User>('/auth/me')
      .then(u => setUser(u))
      .catch(() => {
        clearSession()
        setUser(null)
      })
  }, [])

  /** 登录：调后端接口 → 成功则把 token 和用户写进本地存储 + Context */
  async function login(username: string, password: string) {
    const data = await api<{ token: string; user: User }>('/auth/login', 'POST', {
      username,
      password,
    })
    saveSession(data.token, data.user)
    setUser(data.user)
  }

  /** 注册：注册成功后端直接返回 token，因此效果等同自动登录 */
  async function register(username: string, password: string, nickname: string) {
    const data = await api<{ token: string; user: User }>('/auth/register', 'POST', {
      username,
      password,
      nickname,
    })
    saveSession(data.token, data.user)
    setUser(data.user)
  }

  /** 登出：清空本地存储与状态即可（token 是无状态的，后端无需处理） */
  function logout() {
    clearSession()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
