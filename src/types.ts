export interface LogItem {
  id: string;
  timestamp: string;
  type: 'incoming' | 'outgoing' | 'system';
  user?: string;
  text: string;
}

export interface BotStatus {
  username: string;
  token: string;
  isPolling: boolean;
  uptime: number;
  logsCount: number;
}
