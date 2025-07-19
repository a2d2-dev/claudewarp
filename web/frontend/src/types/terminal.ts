export interface WebSocketMessage {
  type: 'terminal_data' | 'terminal_size' | 'screen_state';
  content?: string;
  cols?: number;
  rows?: number;
}

export interface WebInput {
  input: string;
  add_newline: boolean;
}

export interface CommandItem {
  command: string;
  name: string;
  description: string;
}

export interface TerminalState {
  isConnected: boolean;
  currentMode: 'input' | 'select';
}