# ClaudeWarp Makefile
# 提供统一的构建、测试、部署命令

# 变量定义
APP_NAME := claudewarp
VERSION := $(shell git describe --tags --always --dirty 2>/dev/null || echo "dev")
COMMIT := $(shell git rev-parse --short HEAD 2>/dev/null || echo "unknown")
BUILD_TIME := $(shell date -u '+%Y-%m-%d_%H:%M:%S')
LDFLAGS := -X main.Version=$(VERSION) -X main.Commit=$(COMMIT) -X main.BuildTime=$(BUILD_TIME)

# Go相关变量
GOOS := $(shell go env GOOS)
GOARCH := $(shell go env GOARCH)
CGO_ENABLED := 0

# 前端相关变量
FRONTEND_DIR := web/frontend
DIST_DIR := web/static/dist

# 颜色定义
RED := \033[31m
GREEN := \033[32m
YELLOW := \033[33m
BLUE := \033[34m
MAGENTA := \033[35m
CYAN := \033[36m
RESET := \033[0m

.PHONY: help install dev build build-frontend build-backend clean test lint docker release

# 默认目标
all: build

## 帮助信息
help: ## 显示帮助信息
	@echo "$(CYAN)ClaudeWarp 构建工具$(RESET)"
	@echo ""
	@echo "$(YELLOW)可用命令:$(RESET)"
	@awk 'BEGIN {FS = ":.*##"} /^[a-zA-Z_-]+:.*##/ { printf "  $(GREEN)%-15s$(RESET) %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

## 安装依赖
install: ## 安装前端和后端依赖
	@echo "$(BLUE)📦 安装前端依赖...$(RESET)"
	@cd $(FRONTEND_DIR) && npm install
	@echo "$(BLUE)📦 安装Go依赖...$(RESET)"
	@go mod download
	@go mod tidy
	@echo "$(GREEN)✅ 依赖安装完成$(RESET)"

## 开发相关命令
dev: install build-frontend ## 启动开发环境
	@echo "$(YELLOW)🚀 启动开发服务器...$(RESET)"
	@go run main.go

dev-frontend: ## 启动前端开发服务器
	@echo "$(YELLOW)🎨 启动前端开发服务器...$(RESET)"
	@cd $(FRONTEND_DIR) && npm run dev

watch: ## 监听文件变化自动重启
	@echo "$(YELLOW)👀 启动文件监听模式...$(RESET)"
	@which air > /dev/null || (echo "$(RED)请先安装 air: go install github.com/cosmtrek/air@latest$(RESET)" && exit 1)
	@air

## 构建相关命令
build: build-frontend build-backend ## 完整构建（前端+后端）

build-frontend: ## 构建前端资源
	@echo "$(BLUE)🎨 构建前端资源...$(RESET)"
	@cd $(FRONTEND_DIR) && npm run build
	@echo "$(GREEN)✅ 前端构建完成$(RESET)"

build-backend: ## 构建后端二进制文件
	@echo "$(BLUE)🔧 构建后端二进制文件...$(RESET)"
	@CGO_ENABLED=$(CGO_ENABLED) go build -ldflags "$(LDFLAGS)" -o $(APP_NAME) .
	@echo "$(GREEN)✅ 后端构建完成: $(APP_NAME)$(RESET)"

build-all-platforms: build-frontend ## 构建所有平台的二进制文件
	@echo "$(BLUE)🌍 构建多平台二进制文件...$(RESET)"
	@mkdir -p dist
	@for os in linux darwin windows; do \
		for arch in amd64 arm64; do \
			if [ "$$os" = "windows" ]; then \
				ext=".exe"; \
			else \
				ext=""; \
			fi; \
			echo "$(YELLOW)  构建 $$os/$$arch...$(RESET)"; \
			CGO_ENABLED=0 GOOS=$$os GOARCH=$$arch go build -ldflags "$(LDFLAGS)" -o dist/$(APP_NAME)-$$os-$$arch$$ext .; \
		done \
	done
	@echo "$(GREEN)✅ 多平台构建完成$(RESET)"

## 质量检查
test: ## 运行测试
	@echo "$(BLUE)🧪 运行测试...$(RESET)"
	@go test -v ./...

test-coverage: ## 运行测试并生成覆盖率报告
	@echo "$(BLUE)📊 生成测试覆盖率报告...$(RESET)"
	@go test -coverprofile=coverage.out ./...
	@go tool cover -html=coverage.out -o coverage.html
	@echo "$(GREEN)✅ 覆盖率报告生成: coverage.html$(RESET)"

lint: ## 运行代码检查
	@echo "$(BLUE)🔍 运行代码检查...$(RESET)"
	@which golangci-lint > /dev/null || (echo "$(RED)请先安装 golangci-lint$(RESET)" && exit 1)
	@golangci-lint run
	@cd $(FRONTEND_DIR) && npm run lint
	@echo "$(GREEN)✅ 代码检查完成$(RESET)"

format: ## 格式化代码
	@echo "$(BLUE)💄 格式化代码...$(RESET)"
	@go fmt ./...
	@cd $(FRONTEND_DIR) && npm run format || true
	@echo "$(GREEN)✅ 代码格式化完成$(RESET)"

## 清理
clean: ## 清理构建文件
	@echo "$(BLUE)🧹 清理构建文件...$(RESET)"
	@rm -f $(APP_NAME)
	@rm -rf dist/
	@rm -rf $(DIST_DIR)
	@rm -f coverage.out coverage.html
	@cd $(FRONTEND_DIR) && rm -rf node_modules/ dist/
	@echo "$(GREEN)✅ 清理完成$(RESET)"

## Docker相关
docker-build: ## 构建Docker镜像
	@echo "$(BLUE)🐳 构建Docker镜像...$(RESET)"
	@docker build -t $(APP_NAME):$(VERSION) .
	@docker build -t $(APP_NAME):latest .
	@echo "$(GREEN)✅ Docker镜像构建完成$(RESET)"

docker-run: ## 运行Docker容器
	@echo "$(BLUE)🐳 运行Docker容器...$(RESET)"
	@docker run -p 8080:8080 $(APP_NAME):latest

## 发布相关
release: clean build-all-platforms ## 创建发布包
	@echo "$(BLUE)📦 创建发布包...$(RESET)"
	@mkdir -p release
	@cd dist && for file in $(APP_NAME)-*; do \
		if [[ $$file == *".exe" ]]; then \
			zip -r ../release/$$file.zip $$file; \
		else \
			tar -czf ../release/$$file.tar.gz $$file; \
		fi; \
	done
	@echo "$(GREEN)✅ 发布包创建完成: release/$(RESET)"

changelog: ## 生成变更日志
	@echo "$(BLUE)📝 生成变更日志...$(RESET)"
	@git log --oneline --decorate --graph --since="1 month ago" > CHANGELOG.md
	@echo "$(GREEN)✅ 变更日志生成完成: CHANGELOG.md$(RESET)"

## 工具安装
install-tools: ## 安装开发工具
	@echo "$(BLUE)🔧 安装开发工具...$(RESET)"
	@go install github.com/cosmtrek/air@latest
	@go install github.com/golangci/golangci-lint/cmd/golangci-lint@latest
	@echo "$(GREEN)✅ 开发工具安装完成$(RESET)"

## 信息显示
info: ## 显示构建信息
	@echo "$(CYAN)ClaudeWarp 构建信息:$(RESET)"
	@echo "  应用名称: $(APP_NAME)"
	@echo "  版本:     $(VERSION)"
	@echo "  提交:     $(COMMIT)"
	@echo "  构建时间: $(BUILD_TIME)"
	@echo "  Go版本:   $(shell go version)"
	@echo "  平台:     $(GOOS)/$(GOARCH)"

## 快速启动
quick: build ## 快速构建并启动
	@echo "$(YELLOW)⚡ 快速启动 ClaudeWarp...$(RESET)"
	@./$(APP_NAME)

## 生产构建
production: clean lint test build-all-platforms ## 生产环境完整构建流程
	@echo "$(GREEN)🎉 生产环境构建完成$(RESET)"