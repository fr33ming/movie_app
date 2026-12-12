# start-dev.ps1
$ErrorActionPreference = "Stop"

# 以脚本所在目录为基准，在哪个目录下调用都能找到 backend / frontend
$root = $PSScriptRoot

Write-Host "===== 启动后端 ====="
Set-Location "$root\backend"
uv sync
uv run python seed.py

# 新开一个 wt tab 跑前端（-d 指定绝对路径；本机没装 pwsh，用系统自带的 powershell）
wt new-tab --title "Frontend" -d "$root\frontend" powershell -NoExit -Command "npm run dev -- --open"

Write-Host "===== 启动后端服务 app.py ====="
uv run python app.py
