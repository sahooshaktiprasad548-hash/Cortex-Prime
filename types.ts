export interface Message {
  id: string;
  role: 'user' | 'model';
  content: string;
  type: 'text' | 'image';
  timestamp: number;
  imageUrl?: string;
  isThinking?: boolean; // For tracking deep reasoning state
}

export interface Session {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
}

export enum ModelType {
  FAST = 'gemini-2.5-flash', // General chat, search
  REASONING = 'gemini-3-pro-preview', // Thinking mode
  IMAGE = 'gemini-3-pro-image-preview', // Image generation
  TTS = 'gemini-2.5-flash-preview-tts' // Text to speech
}

export interface UserSettings {
  userName: string;
  apiKey: string;
  modelType: ModelType;
  enableThinking: boolean;
  imageSize: '1K' | '2K' | '4K';
}

export const DEFAULT_SETTINGS: UserSettings = {
  userName: 'User',
  apiKey: '',
  modelType: ModelType.FAST,
  enableThinking: false,
  imageSize: '1K',
};
