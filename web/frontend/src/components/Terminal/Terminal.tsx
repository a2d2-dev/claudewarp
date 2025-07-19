import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { Terminal as XTerm } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { CanvasAddon } from 'xterm-addon-canvas';
import 'xterm/css/xterm.css';

interface TerminalProps {
  onData?: (data: string) => void;
}

export interface TerminalRef {
  write: (data: string) => void;
  clear: () => void;
  resize: (cols: number, rows: number) => void;
  fit: () => void;
}

export const Terminal = forwardRef<TerminalRef, TerminalProps>(({ onData }, ref) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const canvasAddonRef = useRef<CanvasAddon | null>(null);
  const isDisposingRef = useRef(false);
  const resizeHandlerRef = useRef<(() => void) | null>(null);
  const isReadyRef = useRef(false); // 新增：跟踪Terminal是否完全准备好

  useEffect(() => {
    if (!terminalRef.current || isDisposingRef.current) return;

    const initTerminal = async () => {
      try {
        // 检测是否为移动设备
        const isMobile = window.innerWidth <= 768;

        // 创建终端实例
        const terminal = new XTerm({
          cursorBlink: true,
          fontSize: isMobile ? 12 : 14,
          fontFamily: 'Menlo, "DejaVu Sans Mono", Consolas, "Lucida Console", monospace',
          theme: {
            background: '#0c0c0c',
            foreground: '#d4d4d4',
            cursor: '#d4d4d4',
          },
          convertEol: true,
          allowProposedApi: true,
          allowTransparency: false,
          screenReaderMode: false,
          tabStopWidth: 4,
          scrollback: isMobile ? 500 : 1000,
          rows: 24,
          cols: 80,
        });

        // 保存终端引用
        xtermRef.current = terminal;

        // 创建插件（在open之前）
        const fitAddon = new FitAddon();
        const canvasAddon = new CanvasAddon();

        // 加载插件（在open之前）
        terminal.loadAddon(fitAddon);
        terminal.loadAddon(canvasAddon);

        // 保存插件引用
        fitAddonRef.current = fitAddon;
        canvasAddonRef.current = canvasAddon;

        // 现在打开终端到DOM（插件已就绪）
        if (terminalRef.current) {
          terminal.open(terminalRef.current);
        }

        // 监听数据输入
        terminal.onData((data) => {
          if (onData && !isDisposingRef.current) {
            onData(data);
          }
        });

        // 创建resize处理函数
        const resizeTerminal = () => {
          try {
            if (!isDisposingRef.current && fitAddonRef.current && xtermRef.current) {
              fitAddonRef.current.fit();
            }
          } catch (e) {
            console.error('Terminal resize error:', e);
          }
        };

        resizeHandlerRef.current = resizeTerminal;

        // 监听窗口大小变化
        window.addEventListener('resize', resizeTerminal);

        // 等待DOM完全准备后调整大小
        setTimeout(() => {
          if (!isDisposingRef.current) {
            resizeTerminal();
            isReadyRef.current = true; // 标记为完全准备好
          }
        }, 50);

      } catch (e) {
        console.error('Terminal initialization error:', e);
        isDisposingRef.current = true;
      }
    };

    initTerminal();

    return () => {
      isDisposingRef.current = true;
      isReadyRef.current = false;

      // 移除事件监听器
      if (resizeHandlerRef.current) {
        window.removeEventListener('resize', resizeHandlerRef.current);
        resizeHandlerRef.current = null;
      }

      try {
        // 清理插件
        if (canvasAddonRef.current) {
          canvasAddonRef.current.dispose?.();
          canvasAddonRef.current = null;
        }

        if (fitAddonRef.current) {
          fitAddonRef.current.dispose?.();
          fitAddonRef.current = null;
        }

        // 清理终端
        if (xtermRef.current) {
          xtermRef.current.dispose();
          xtermRef.current = null;
        }
      } catch (e) {
        console.error('Terminal cleanup error:', e);
      }
    };
  }, [onData]);

  // 公开方法给父组件调用
  useImperativeHandle(ref, () => ({
    write: (data: string) => {
      // 等待Terminal完全准备好再写入
      if (!isDisposingRef.current && xtermRef.current && isReadyRef.current) {
        try {
          xtermRef.current.write(data);
        } catch (e) {
          console.error('Terminal write error:', e);
        }
      } else if (!isReadyRef.current) {
        // 如果还没准备好，短暂延迟后重试
        setTimeout(() => {
          if (!isDisposingRef.current && xtermRef.current && isReadyRef.current) {
            try {
              xtermRef.current.write(data);
            } catch (e) {
              console.error('Terminal delayed write error:', e);
            }
          }
        }, 100);
      }
    },
    clear: () => {
      if (!isDisposingRef.current && xtermRef.current) {
        try {
          xtermRef.current.clear();
        } catch (e) {
          console.error('Terminal clear error:', e);
        }
      }
    },
    resize: (cols: number, rows: number) => {
      if (!isDisposingRef.current && xtermRef.current) {
        try {
          xtermRef.current.resize(cols, rows);
        } catch (e) {
          console.error('Terminal resize error:', e);
        }
      }
    },
    fit: () => {
      if (!isDisposingRef.current && fitAddonRef.current) {
        try {
          fitAddonRef.current.fit();
        } catch (e) {
          console.error('Terminal fit error:', e);
        }
      }
    },
  }));

  return (
    <div 
      ref={terminalRef} 
      className="flex-1 w-full h-full p-2 md:p-4" 
      style={{ 
        paddingBottom: typeof window !== 'undefined' && window.innerWidth <= 768 ? '90px' : '10px' 
      }}
    />
  );
});

Terminal.displayName = 'Terminal';