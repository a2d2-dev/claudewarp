import { useRef, useImperativeHandle, forwardRef, useEffect, useState } from 'react';
import { XTerm } from 'xterm-for-react';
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
  getSize: () => { cols: number; rows: number } | null;
}

export const Terminal = forwardRef<TerminalRef, TerminalProps>(({ onData }, ref) => {
  const xtermRef = useRef<any>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const canvasAddonRef = useRef<CanvasAddon | null>(null);
  const [isTerminalReady, setIsTerminalReady] = useState(false);

  // 检测是否为移动设备
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;

  // 创建插件实例（只创建一次）
  useEffect(() => {
    if (!fitAddonRef.current) {
      fitAddonRef.current = new FitAddon();
    }
    if (!canvasAddonRef.current) {
      canvasAddonRef.current = new CanvasAddon();
    }
  }, []);

  const terminalOptions = {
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
    // 关键配置：确保ANSI序列正确处理
    altClickMovesCursor: false,
    disableStdin: false,
    macOptionIsMeta: false,
    rightClickSelectsWord: true,
    // 确保清屏和光标控制序列正确工作
    windowsMode: false,
    // 备用屏幕缓冲区配置 - 关键修复！
    // 确保备用屏幕缓冲区的清屏操作正确工作
    // 移除固定的rows和cols，让FitAddon自动计算
    // rows: 24,
    // cols: 80,
  };

  // 终端初始化完成后的处理
  useEffect(() => {
    const timer = setTimeout(() => {
      if (xtermRef.current?.terminal) {
        console.log('Terminal初始化完成');
        setIsTerminalReady(true);
        console.log('Terminal准备就绪');
      }
    }, 200);

    return () => clearTimeout(timer);
  }, []);

  // 窗口大小变化处理
  useEffect(() => {
    const handleResize = () => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          // 重新计算浏览器高度对应的行数
          const containerHeight = window.innerHeight - 60;
          const charHeight = 17;
          const rows = Math.floor(containerHeight / charHeight);
          
          // 保持当前宽度，更新高度
          const currentCols = xtermRef.current.terminal.cols;
          xtermRef.current.terminal.resize(currentCols, rows);
          console.log(`窗口变化，Terminal调整为 ${currentCols}x${rows}`);
        } catch (e) {
          console.error('Terminal resize error:', e);
        }
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isTerminalReady]);

  // 公开方法给父组件调用
  useImperativeHandle(ref, () => ({
    write: (data: string) => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          // 特别检查备用屏幕缓冲区切换序列
          if (data.includes('\x1b[?1049h')) {
            console.log('🔄 检测到进入备用屏幕缓冲区序列 (1049h)');
            // 强制清屏以解决xterm.js的Partial支持问题
            xtermRef.current.terminal.clear();
          }
          if (data.includes('\x1b[?1049l')) {
            console.log('🔄 检测到退出备用屏幕缓冲区序列 (1049l)');
          }
          
          // 检查其他备用屏幕序列
          if (data.includes('\x1b[?47h') || data.includes('\x1b[?1047h')) {
            console.log('🔄 检测到备用屏幕缓冲区切换序列');
          }
          
          // 特别检查清屏序列
          if (data.includes('\x1b[2J') || data.includes('\x1b[H')) {
            console.log('🧹 检测到清屏或光标归位序列:', data.replace(/\x1b/g, '\\x1b'));
          }
          
          console.log('写入终端数据:', data.substring(0, 50) + (data.length > 50 ? '...' : ''));
          xtermRef.current.terminal.write(data);
        } catch (e) {
          console.error('Terminal write error:', e);
        }
      } else {
        console.warn('Terminal未准备好，无法写入数据');
      }
    },
    clear: () => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          xtermRef.current.terminal.clear();
        } catch (e) {
          console.error('Terminal clear error:', e);
        }
      }
    },
    resize: (cols: number, rows: number) => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          xtermRef.current.terminal.resize(cols, rows);
        } catch (e) {
          console.error('Terminal resize error:', e);
        }
      }
    },
    fit: () => {
      if (fitAddonRef.current && isTerminalReady) {
        try {
          fitAddonRef.current.fit();
        } catch (e) {
          console.error('Terminal fit error:', e);
        }
      }
    },
    getSize: () => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          return {
            cols: xtermRef.current.terminal.cols,
            rows: xtermRef.current.terminal.rows
          };
        } catch (e) {
          console.error('Terminal getSize error:', e);
        }
      }
      return null;
    },
  }));

  return (
    <div className="w-full h-full relative" 
         style={{ 
           paddingBottom: isMobile ? '90px' : '0px' 
         }}>
      <XTerm
        ref={xtermRef}
        options={terminalOptions}
        addons={fitAddonRef.current && canvasAddonRef.current ? [fitAddonRef.current, canvasAddonRef.current] : []}
        onData={onData}
      />
      {!isTerminalReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 text-white">
          终端初始化中...
        </div>
      )}
    </div>
  );
});

Terminal.displayName = 'Terminal';