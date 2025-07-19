# ClaudeWarp Dockerfile
# 多阶段构建，优化镜像大小

# 阶段1: 前端构建
FROM node:18-alpine AS frontend-builder

WORKDIR /app/web/frontend

# 复制前端依赖文件
COPY web/frontend/package*.json ./

# 安装前端依赖
RUN npm ci --only=production

# 复制前端源码
COPY web/frontend/ ./

# 构建前端
RUN npm run build

# 阶段2: Go构建
FROM golang:1.21-alpine AS backend-builder

# 安装必要的工具
RUN apk add --no-cache git ca-certificates tzdata

WORKDIR /app

# 复制Go模块文件
COPY go.mod go.sum ./

# 下载依赖
RUN go mod download

# 复制Go源码
COPY . .

# 复制前端构建结果
COPY --from=frontend-builder /app/web/frontend/dist/ ./web/static/dist/

# 构建Go应用
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build \
    -ldflags='-w -s -extldflags "-static"' \
    -a -installsuffix cgo \
    -o claudewarp .

# 阶段3: 运行时镜像
FROM scratch

# 从构建器复制时区数据
COPY --from=backend-builder /usr/share/zoneinfo /usr/share/zoneinfo

# 从构建器复制CA证书
COPY --from=backend-builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/

# 复制二进制文件
COPY --from=backend-builder /app/claudewarp /claudewarp

# 设置环境变量
ENV TZ=UTC

# 暴露端口
EXPOSE 8080

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD ["/claudewarp", "--health-check"] || exit 1

# 启动应用
ENTRYPOINT ["/claudewarp"]
CMD ["--host", "0.0.0.0", "--port", "8080"]