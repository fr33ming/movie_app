/**
 * main.tsx —— 整个前端应用的"点火"入口
 * 把根组件 <App/> 挂载到 index.html 的 <div id="root"> 上。
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
