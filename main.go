package main

import (
	"bytes"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"syscall"

	"github.com/creack/pty"
	"golang.org/x/term"

	"github.com/imneov/claudewarp/web"
)

// ClaudeWarp 主要结构体
type ClaudeWarp struct {
	claudeCmd     *exec.Cmd         // Claude子进程
	ptmx          *os.File          // PTY主端
	inputChan     chan web.WebInput // Web输入通道
	outputReader  *io.PipeReader    // 输出管道读端
	outputWriter  *io.PipeWriter    // 输出管道写端
	inputReader   *io.PipeReader    // 输入管道读端
	inputWriter   *io.PipeWriter    // 输入管道写端
	resizeChan    chan os.Signal    // 窗口大小变化通道
	termState     *term.State       // 终端状态
	startupBuffer bytes.Buffer      // 启动日志缓冲区
	webServer     *web.Server       // Web服务器
}

func main() {
	var port = flag.Int("port", 8080, "Web监控端口")
	var host = flag.String("host", "localhost", "Web监控主机地址")
	flag.Parse()

	warp := &ClaudeWarp{
		inputChan:  make(chan web.WebInput, 100),
		resizeChan: make(chan os.Signal, 1),
	}

	// 创建Web服务器
	warp.webServer = web.NewServer(warp.inputChan, &warp.startupBuffer)

	// 创建一个同时写入os.Stdout和启动缓冲区的writer
	initialWriter := io.MultiWriter(os.Stdout, &warp.startupBuffer)

	// 显示启动LOGO
	printLogo(initialWriter)

	// 显示代理设置信息
	if httpProxy := os.Getenv("HTTP_PROXY"); httpProxy != "" {
		fmt.Fprintf(initialWriter, "🌐 检测到HTTP代理: %s\n", httpProxy)
	}
	if httpsProxy := os.Getenv("HTTPS_PROXY"); httpsProxy != "" {
		fmt.Fprintf(initialWriter, "🔐 检测到HTTPS代理: %s\n", httpsProxy)
	}
	if httpProxy := os.Getenv("http_proxy"); httpProxy != "" {
		fmt.Fprintf(initialWriter, "🌐 检测到http代理: %s\n", httpProxy)
	}
	if httpsProxy := os.Getenv("https_proxy"); httpsProxy != "" {
		fmt.Fprintf(initialWriter, "🔐 检测到https代理: %s\n", httpsProxy)
	}
	if allProxy := os.Getenv("all_proxy"); allProxy != "" {
		fmt.Fprintf(initialWriter, "🔄 检测到all代理: %s\n", allProxy)
	}
	if noProxy := os.Getenv("no_proxy"); noProxy != "" {
		fmt.Fprintf(initialWriter, "🚫 检测到no代理: %s\n", noProxy)
	}
	fmt.Fprintln(initialWriter)

	// 创建管道用于劫持输入输出
	warp.outputReader, warp.outputWriter = io.Pipe()
	warp.inputReader, warp.inputWriter = io.Pipe()

	// 启动Claude子进程
	claudeCmd := "claude"
	if err := warp.startClaude(claudeCmd); err != nil {
		log.Fatalf("启动Claude失败: %v", err)
	}

	// 启动Web服务器
	go warp.webServer.Start(*host, *port)

	// 在主控制台和Web端显示监控地址
	addr := fmt.Sprintf("%s:%d", *host, *port)
	fmt.Fprintf(initialWriter, "📱 Web监控界面: http://%s\n\n", addr)

	// 设置信号处理
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, os.Interrupt, syscall.SIGTERM)

	// 等待信号或劫持完成
	go func() {
		<-sigChan
		fmt.Println("\n👋 ClaudeWarp 正在关闭...")
		warp.cleanup()
		os.Exit(0)
	}()

	// 启动输入输出劫持（会阻塞直到PTY关闭）
	warp.hijackIO()

	// 如果hijackIO返回，说明Claude进程结束了
	fmt.Println("Claude进程已结束")
	warp.cleanup()
}

// printLogo 打印启动LOGO
func printLogo(w io.Writer) {
	logo := `
╔═══════════════════════════════════════════════════════════════╗
║                                                               ║
║   ██████╗██╗      █████╗ ██╗   ██╗██████╗ ███████╗           ║
║  ██╔════╝██║     ██╔══██╗██║   ██║██╔══██╗██╔════╝           ║
║  ██║     ██║     ███████║██║   ██║██║  ██║█████╗             ║
║  ██║     ██║     ██╔══██║██║   ██║██║  ██║██╔══╝             ║
║  ╚██████╗███████╗██║  ██║╚██████╔╝██████╔╝███████╗           ║
║   ╚═════╝╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚═════╝ ╚══════╝           ║
║                                                               ║
║                        W A R P                               ║
║                                                               ║
║              🚀 Session Hijacker & Monitor                    ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝

🔍 正在启动Claude会话劫持器...
💡 控制台保持Claude原始体验，Web界面提供实时监控

`
	fmt.Fprint(w, logo)
}

// startClaude 启动Claude子进程并设置PTY劫持
func (w *ClaudeWarp) startClaude(cmdStr string) error {
	// 创建Claude命令
	w.claudeCmd = exec.Command("sh", "-c", cmdStr)

	// 继承当前进程的所有环境变量（包括代理设置）
	w.claudeCmd.Env = os.Environ()

	// 调试：显示传递给Claude的关键环境变量
	for _, env := range w.claudeCmd.Env {
		if strings.Contains(strings.ToLower(env), "proxy") {
			w.webServer.AddMessage("output", fmt.Sprintf("🔧 传递环境变量: %s", env))
		}
	}

	// 启动带PTY的命令
	var err error
	w.ptmx, err = pty.Start(w.claudeCmd)
	if err != nil {
		return fmt.Errorf("启动PTY失败: %v", err)
	}

	// 设置PTY窗口大小以匹配当前终端
	w.setupPTYSize()

	// 监听窗口大小变化
	w.handleWindowResize()

	w.webServer.AddMessage("output", "🚀 Claude会话已启动")
	w.webServer.AddMessage("output", "💡 劫持模式：控制台正常显示，此处监控交互")

	return nil
}

// setupPTYSize 设置PTY窗口大小
func (w *ClaudeWarp) setupPTYSize() {
	// 继承当前终端的窗口大小
	if err := pty.InheritSize(os.Stdin, w.ptmx); err != nil {
		// 如果无法继承，设置一个默认大小
		w.webServer.AddMessage("error", fmt.Sprintf("无法继承终端大小: %v", err))
	}
}

// handleWindowResize 处理窗口大小变化
func (w *ClaudeWarp) handleWindowResize() {
	// 监听窗口大小变化信号
	signal.Notify(w.resizeChan, syscall.SIGWINCH)

	go func() {
		for range w.resizeChan {
			if err := pty.InheritSize(os.Stdin, w.ptmx); err != nil {
				w.webServer.AddMessage("error", fmt.Sprintf("调整窗口大小失败: %v", err))
			}
		}
	}()

	// 发送初始窗口大小信号
	w.resizeChan <- syscall.SIGWINCH
}

// hijackIO 劫持Claude的输入输出
func (w *ClaudeWarp) hijackIO() {
	// 设置终端原始模式 - 这是关键！
	var err error
	w.termState, err = term.MakeRaw(int(os.Stdin.Fd()))
	if err != nil {
		w.webServer.AddMessage("error", fmt.Sprintf("设置终端原始模式失败: %v", err))
		return
	}

	// 输入代理：stdin -> PTY (完全透明) - 必须先启动
	go func() {
		buffer := make([]byte, 1)
		for {
			n, err := os.Stdin.Read(buffer)
			if err != nil {
				break
			}

			// 检查是否是Ctrl+C (ASCII 3)
			if n == 1 && buffer[0] == 3 {
				fmt.Println("\n👋 ClaudeWarp 正在关闭...")
				w.cleanup()
				os.Exit(0)
			}

			// 正常转发给PTY
			w.ptmx.Write(buffer[:n])
		}
	}()

	// Web输入处理（独立通道）
	go func() {
		for webInput := range w.inputChan {
			content := webInput.Content
			if webInput.AddNewline {
				content += "\n"
			}
			if _, err := w.ptmx.Write([]byte(content)); err != nil {
				w.webServer.AddMessage("error", fmt.Sprintf("发送Web输入失败: %v", err))
				continue
			}
			w.webServer.AddMessage("input", webInput.Content+" (Web界面)")
		}
	}()

	// 输出代理：PTY -> stdout + Web (阻塞主线程)
	webWriter := &webWriter{warp: w}
	multiWriter := io.MultiWriter(os.Stdout, webWriter)

	// 这个调用会阻塞，直到PTY关闭
	io.Copy(multiWriter, w.ptmx)
}

// webWriter 实现io.Writer接口，用于Web界面监控
type webWriter struct {
	warp *ClaudeWarp
}

func (w *webWriter) Write(p []byte) (n int, err error) {
	// 发送原始终端数据到Web界面（包含ANSI转义序列）
	if len(p) > 0 {
		content := string(p)
		// 过滤一些可能导致重复显示的 ANSI 序列
		// 特别是光标相关的序列，它们在 Web 终端中可能不需要
		if !isRedundantANSI(content) {
			w.warp.webServer.SendTerminalData(content)
		}
	}
	return len(p), nil
}

// isRedundantANSI 检查是否为可能导致重复显示的ANSI序列
func isRedundantANSI(content string) bool {
	// 过滤纯ANSI控制序列（不包含可见文本）
	if len(content) == 0 {
		return true
	}

	// 如果内容只包含ANSI转义序列，没有可见字符
	if strings.HasPrefix(content, "\x1b[") && len(content) <= 20 {
		// 过滤光标相关的控制序列
		if strings.Contains(content, "\x1b[?25") || // 光标显示/隐藏
			strings.Contains(content, "\x1b[0m") || // 重置样式
			strings.Contains(content, "\x1b[K") || // 清除行
			strings.Contains(content, "\x1b[H") || // 光标归位
			strings.Contains(content, "\x1b[2J") { // 清屏
			return true
		}
	}

	// 如果只包含单个控制字符（如单纯的回车或换行）
	if len(content) == 1 && (content[0] == '\r' || content[0] == '\n' || content[0] < 32) {
		return true
	}

	return false
}

// cleanup 清理资源
func (w *ClaudeWarp) cleanup() {
	// 恢复终端状态 - 非常重要！
	if w.termState != nil {
		if err := term.Restore(int(os.Stdin.Fd()), w.termState); err != nil {
			log.Printf("恢复终端状态失败: %v", err)
		}
		w.termState = nil
	}

	// 停止窗口大小监听
	if w.resizeChan != nil {
		signal.Stop(w.resizeChan)
		close(w.resizeChan)
		w.resizeChan = nil
	}

	// 清理管道
	if w.outputWriter != nil {
		w.outputWriter.Close()
		w.outputWriter = nil
	}
	if w.inputWriter != nil {
		w.inputWriter.Close()
		w.inputWriter = nil
	}

	// 关闭PTY
	if w.ptmx != nil {
		w.ptmx.Close()
		w.ptmx = nil
	}

	// 终止Claude进程
	if w.claudeCmd != nil && w.claudeCmd.Process != nil {
		w.claudeCmd.Process.Kill()
		w.claudeCmd.Process.Wait() // 等待进程真正结束
		w.claudeCmd = nil
	}

	// 关闭通道
	if w.inputChan != nil {
		close(w.inputChan)
		w.inputChan = nil
	}
}
