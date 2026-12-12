/**
 * api.ts —— 统一的网络请求封装
 * =====================================
 * 全项目只有一个地方真正调 fetch，好处是：
 *   1. 后端地址改了只改这里；
 *   2. token 自动带上，不用每个页面操心；
 *   3. 错误处理口径统一（后端约定 code=0 为成功）。
 */

// 后端服务地址：Flask 默认监听的 5000 端口
export const BASE_URL = 'http://127.0.0.1:5000/api'

/** token 存在 localStorage 里的键名（登录后写入，登出时删除） */
export const TOKEN_KEY = 'movie_token'
export const USER_KEY = 'movie_user'

/** 读取本地保存的 token / 用户信息 */
export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function getUser(): import('./types').User | null {
  const raw = localStorage.getItem(USER_KEY)
  return raw ? JSON.parse(raw) : null
}

export function saveSession(token: string, user: import('./types').User) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

/**
 * 核心请求函数：
 *   const data = await api('/movies?sort=hot')              // GET
 *   const data = await api('/auth/login', 'POST', {...})    // POST 带 JSON 体
 * 成功时直接返回后端 data 字段；失败时抛出 Error(错误文案)，由页面 catch 后 toast 提示。
 */
export async function api<T = any>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
): Promise<T> {
  // 组装请求头：有 token 就自动带上，后端靠它识别"当前是谁"
  const headers: Record<string, string> = {}
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`
  if (body) headers['Content-Type'] = 'application/json'

  // 发起请求；注意 fetch 只有网络层失败才会 reject，HTTP 401/500 也走正常返回
  const resp = await fetch(BASE_URL + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })

  // 后端统一返回 {code, message, data}：非 0 一律当作失败抛出
  const result = await resp.json()
  if (result.code !== 0) throw new Error(result.message || '请求失败')
  return result.data as T
}
