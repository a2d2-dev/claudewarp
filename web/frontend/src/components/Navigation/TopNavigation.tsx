import React from 'react';
import { Button } from '@/components/ui/button';
import { Search, Bell, Settings, Menu, Terminal } from 'lucide-react';

interface TopNavigationProps {
  isConnected: boolean;
  onMenuClick: () => void;
  onSearchClick: () => void;
  onSettingsClick: () => void;
}

export const TopNavigation: React.FC<TopNavigationProps> = ({
  isConnected,
  onMenuClick,
  onSearchClick,
  onSettingsClick,
}) => {
  return (
    <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-14 items-center px-4">
        {/* Left Section */}
        <div className="flex items-center space-x-4">
          <Button variant="ghost" size="icon" onClick={onMenuClick}>
            <Menu className="h-5 w-5" />
          </Button>
          
          <div className="flex items-center space-x-2">
            <Terminal className="h-6 w-6" />
            <span className="font-semibold text-lg">ClaudeWarp</span>
          </div>
        </div>

        {/* Center Section - Connection Status */}
        <div className="flex-1 flex justify-center">
          <div className="flex items-center space-x-2">
            <div 
              className={`w-2 h-2 rounded-full ${
                isConnected ? 'bg-green-500' : 'bg-red-500'
              }`}
            />
            <span className="text-sm text-muted-foreground">
              {isConnected ? '终端已连接' : '终端未连接'}
            </span>
          </div>
        </div>

        {/* Right Section */}
        <div className="flex items-center space-x-2">
          <Button variant="ghost" size="icon" onClick={onSearchClick}>
            <Search className="h-5 w-5" />
          </Button>
          
          <Button variant="ghost" size="icon">
            <Bell className="h-5 w-5" />
          </Button>
          
          <Button variant="ghost" size="icon" onClick={onSettingsClick}>
            <Settings className="h-5 w-5" />
          </Button>
          
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
            <span className="text-xs font-medium text-white">CW</span>
          </div>
        </div>
      </div>
    </header>
  );
};