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
    // 移除固定的rows和cols，让FitAddon自动计算
    // rows: 24,
    // cols: 80,
  };

  // 终端初始化完成后的处理
  useEffect(() => {
    const timer = setTimeout(() => {
      if (xtermRef.current?.terminal) {
        console.log('Terminal初始化完成，设置铺满浏览器高度');
        try {
          // 计算浏览器可用高度对应的行数
          const containerHeight = window.innerHeight - 60; // 减去导航栏高度
          const charHeight = 17; // 大概的字符高度(px)
          const rows = Math.floor(containerHeight / charHeight);
          
          // 保持实际终端的宽度，设置计算出的高度
          xtermRef.current.terminal.resize(80, rows); // 暂时用80列
          setIsTerminalReady(true);
          console.log(`Terminal准备就绪，设置为 80x${rows}`);
        } catch (e) {
          console.error('Terminal resize失败:', e);
        }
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