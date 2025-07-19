#!/bin/bash

echo "🔧 构建 ClaudeWarp React 前端..."

# 进入前端目录
cd web/frontend

# 检查 node_modules 是否存在
if [ ! -d "node_modules" ]; then
    echo "📦 安装依赖..."
    npm install
fi

# 构建前端
echo "🏗️  构建 React 应用..."
npm run build

# 检查构建是否成功
if [ $? -eq 0 ]; then
    echo "✅ 前端构建成功！"
    echo "📁 构建文件位于: web/static/dist/"
    
    # 返回项目根目录
    cd ../..
    
    echo "🚀 启动 Go 后端..."
    go run main.go
else
    echo "❌ 前端构建失败！"
    exit 1
fi