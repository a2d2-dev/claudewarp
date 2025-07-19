import React from 'react';
import { Button } from '@/components/ui/button';
import { Keyboard, Bot, Eraser, Settings } from 'lucide-react';

interface MobileToolbarProps {
  isConnected: boolean;
  onInputClick: () => void;
  onCommandClick: () => void;
  onClearClick: () => void;
  onSettingsClick: () => void;
}

export const MobileToolbar: React.FC<MobileToolbarProps> = ({
  isConnected,
  onInputClick,
  onCommandClick,
  onClearClick,
  onSettingsClick,
}) => {
  return (
    <div className="md:hidden fixed bottom-4 left-4 right-4 z-50">
      <div className="bg-background/95 backdrop-blur-lg border border-border rounded-2xl p-3 shadow-lg">
        <div className="flex items-center justify-around space-x-2">
          {/* 连接状态指示器 */}
          <div className="flex items-center space-x-2">
            <div 
              className={`w-2 h-2 rounded-full ${
                isConnected ? 'bg-green-500' : 'bg-red-500'
              }`}
            />
          </div>

          {/* 输入按钮 */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onInputClick}
            className="h-12 w-12 rounded-full"
          >
            <Keyboard className="h-5 w-5" />
            <span className="sr-only">输入</span>
          </Button>

          {/* 命令按钮 */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onCommandClick}
            className="h-12 w-12 rounded-full"
          >
            <Bot className="h-5 w-5" />
            <span className="sr-only">命令</span>
          </Button>

          {/* 清屏按钮 */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onClearClick}
            className="h-12 w-12 rounded-full"
          >
            <Eraser className="h-5 w-5" />
            <span className="sr-only">清屏</span>
          </Button>

          {/* 设置按钮 */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onSettingsClick}
            className="h-12 w-12 rounded-full"
          >
            <Settings className="h-5 w-5" />
            <span className="sr-only">设置</span>
          </Button>
        </div>
      </div>
    </div>
  );
};