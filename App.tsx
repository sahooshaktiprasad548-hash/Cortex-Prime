import React, { useState, useRef, useEffect } from 'react';
import { 
  MessageSquare, Settings, Plus, Image as ImageIcon, Mic, Send, 
  Trash2, Download, Zap, BrainCircuit, Globe, Volume2, Search,
  Menu, ChevronLeft
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { GoogleGenAI, GenerateContentResponse } from "@google/genai";

import { Message, Session, UserSettings, DEFAULT_SETTINGS, ModelType } from './types';
import { generateTextResponse, generateImage, generateSpeech } from './services/geminiService';
import LiveSession from './components/LiveSession';

// Simple ID generator
const generateId = () => Math.random().toString(36).substring(2, 9);

function App() {
  // State
  const [sessions, setSessions] = useState<Session[]>(() => {
    const saved = localStorage.getItem('cortex_sessions');
    return saved ? JSON.parse(saved) : [{ id: generateId(), title: 'New Chat', messages: [], updatedAt: Date.now() }];
  });
  const [currentSessionId, setCurrentSessionId] = useState<string>(sessions[0].id);
  const [settings, setSettings] = useState<UserSettings>(() => {
    const saved = localStorage.getItem('cortex_settings');
    return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
  });
  
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  
  // Audio Playback State
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);

  // Refs
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Derived
  const currentSession = sessions.find(s => s.id === currentSessionId) || sessions[0];

  // Persistence
  useEffect(() => { localStorage.setItem('cortex_sessions', JSON.stringify(sessions)); }, [sessions]);
  useEffect(() => { localStorage.setItem('cortex_settings', JSON.stringify(settings)); }, [settings]);
  
  // Auto-scroll
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentSession.messages, isLoading]);

  // Handlers
  const handleSendMessage = async () => {
    if (!input.trim() || !settings.apiKey) return;
    
    // Check if Image Gen Command
    if (input.toLowerCase().startsWith('/image') || input.toLowerCase().startsWith('generate image')) {
        await handleImageGeneration();
        return;
    }

    const newMessage: Message = {
      id: generateId(),
      role: 'user',
      content: input,
      type: 'text',
      timestamp: Date.now()
    };

    updateSession(currentSessionId, [...currentSession.messages, newMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const history = currentSession.messages.map(m => ({ role: m.role, content: m.content }));
      const stream = await generateTextResponse(
          settings.apiKey, 
          history, 
          input, 
          settings.enableThinking, 
          true // Always allow grounding for normal chat
      );

      let aiMessageId = generateId();
      let aiContent = '';
      
      // Initial AI Message placeholder
      updateSession(currentSessionId, [
        ...currentSession.messages, 
        newMessage, 
        { id: aiMessageId, role: 'model', content: '', type: 'text', timestamp: Date.now(), isThinking: settings.enableThinking }
      ]);

      for await (const chunk of stream) {
        const text = (chunk as GenerateContentResponse).text;
        if (text) {
          aiContent += text;
          updateSession(currentSessionId, [
            ...currentSession.messages,
            newMessage,
            { 
              id: aiMessageId, 
              role: 'model', 
              content: aiContent, 
              type: 'text', 
              timestamp: Date.now(),
              isThinking: false
            }
          ]);
        }
      }
    } catch (error: any) {
      console.error(error);
      const errorMsg: Message = {
        id: generateId(),
        role: 'model',
        content: `**Error:** ${error.message || "Failed to generate response."}`,
        type: 'text',
        timestamp: Date.now()
      };
      updateSession(currentSessionId, [...currentSession.messages, newMessage, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleImageGeneration = async () => {
    const prompt = input.replace(/^\/image/i, '').replace(/^generate image/i, '').trim();
    if (!prompt) return;

    const userMsg: Message = { id: generateId(), role: 'user', content: `Generate image: ${prompt}`, type: 'text', timestamp: Date.now() };
    updateSession(currentSessionId, [...currentSession.messages, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
        const base64Image = await generateImage(settings.apiKey, prompt, settings.imageSize);
        const aiMsg: Message = {
            id: generateId(),
            role: 'model',
            content: `Here is your generated image for: **${prompt}**`,
            type: 'image',
            imageUrl: base64Image,
            timestamp: Date.now()
        };
        updateSession(currentSessionId, [...currentSession.messages, userMsg, aiMsg]);
    } catch (err: any) {
        const errMsg: Message = { id: generateId(), role: 'model', content: `Image Generation Failed: ${err.message}`, type: 'text', timestamp: Date.now() };
        updateSession(currentSessionId, [...currentSession.messages, userMsg, errMsg]);
    } finally {
        setIsLoading(false);
    }
  };

  const handleTTS = async (text: string, msgId: string) => {
    if (playingAudioId === msgId) {
        // Stop (simplified: just resetting state, real stop needs audio context tracking or element)
        setPlayingAudioId(null);
        return; 
    }
    
    try {
        setPlayingAudioId(msgId);
        const base64Audio = await generateSpeech(settings.apiKey, text);
        const audio = new Audio("data:audio/mp3;base64," + base64Audio);
        audio.onended = () => setPlayingAudioId(null);
        audio.play();
    } catch (e) {
        console.error("TTS Error", e);
        setPlayingAudioId(null);
    }
  };

  const updateSession = (id: string, messages: Message[]) => {
    setSessions(prev => prev.map(s => s.id === id ? { ...s, messages, updatedAt: Date.now() } : s));
  };

  const createNewChat = () => {
    const newSession: Session = { id: generateId(), title: 'New Conversation', messages: [], updatedAt: Date.now() };
    setSessions([newSession, ...sessions]);
    setCurrentSessionId(newSession.id);
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const deleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const filtered = sessions.filter(s => s.id !== id);
    if (filtered.length === 0) {
        setSessions([{ id: generateId(), title: 'New Chat', messages: [], updatedAt: Date.now() }]);
    } else {
        setSessions(filtered);
        if (currentSessionId === id) setCurrentSessionId(filtered[0].id);
    }
  };

  // UI Components
  return (
    <div className="flex h-screen w-full bg-[#050505] text-gray-200 font-sans overflow-hidden">
      
      {/* Live Overlay */}
      {isLiveActive && (
        <LiveSession 
            apiKey={settings.apiKey} 
            onClose={() => setIsLiveActive(false)} 
            userName={settings.userName} 
        />
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="bg-[#121214] border border-white/10 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold flex items-center gap-2"><Settings className="text-purple-500"/> System Config</h2>
                    <button onClick={() => setShowSettings(false)}><Settings className="w-5 h-5 text-gray-500 hover:text-white"/></button>
                </div>
                <div className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-2">Gemini API Key</label>
                        <input 
                            type="password" 
                            value={settings.apiKey}
                            onChange={e => setSettings({...settings, apiKey: e.target.value})}
                            className="w-full bg-[#09090b] border border-white/10 rounded-lg p-3 text-white focus:border-purple-500 outline-none"
                            placeholder="Required for all features"
                        />
                        <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-xs text-purple-400 mt-1 inline-block hover:underline">Get API Key</a>
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-2">Display Name</label>
                        <input 
                             type="text"
                             value={settings.userName}
                             onChange={e => setSettings({...settings, userName: e.target.value})}
                             className="w-full bg-[#09090b] border border-white/10 rounded-lg p-3 text-white outline-none"
                        />
                    </div>
                    <div className="flex items-center justify-between p-3 bg-[#18181b] rounded-lg">
                        <div className="flex flex-col">
                            <span className="font-medium text-sm">Thinking Mode</span>
                            <span className="text-xs text-gray-500">Uses Gemini 3 Pro for complex reasoning</span>
                        </div>
                        <button 
                            onClick={() => setSettings(s => ({...s, enableThinking: !s.enableThinking}))}
                            className={`w-12 h-6 rounded-full p-1 transition-colors ${settings.enableThinking ? 'bg-purple-600' : 'bg-gray-700'}`}
                        >
                            <div className={`w-4 h-4 bg-white rounded-full transition-transform ${settings.enableThinking ? 'translate-x-6' : ''}`} />
                        </button>
                    </div>
                     <div className="flex items-center justify-between p-3 bg-[#18181b] rounded-lg">
                        <div className="flex flex-col">
                            <span className="font-medium text-sm">Image Quality</span>
                        </div>
                        <select 
                            value={settings.imageSize}
                            onChange={(e) => setSettings({...settings, imageSize: e.target.value as any})}
                            className="bg-black border border-white/10 rounded p-1 text-sm outline-none"
                        >
                            <option value="1K">1K (Fast)</option>
                            <option value="2K">2K (HD)</option>
                            <option value="4K">4K (Ultra)</option>
                        </select>
                    </div>
                </div>
                <button onClick={() => setShowSettings(false)} className="w-full mt-6 bg-white text-black font-bold py-3 rounded-xl hover:bg-gray-200 transition-colors">
                    Save Changes
                </button>
            </div>
        </div>
      )}

      {/* Sidebar */}
      <aside className={`${isSidebarOpen ? 'w-72 translate-x-0' : 'w-0 -translate-x-full'} absolute md:relative z-20 h-full bg-[#09090b] border-r border-white/5 transition-all duration-300 flex flex-col`}>
        <div className="p-4 border-b border-white/5 flex justify-between items-center">
            <h1 className="font-bold text-lg tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-indigo-400">Cortex Prime</h1>
            <button onClick={() => setIsSidebarOpen(false)} className="md:hidden"><ChevronLeft/></button>
        </div>
        <div className="p-3">
            <button onClick={createNewChat} className="w-full flex items-center justify-center gap-2 bg-[#1c1c1f] hover:bg-[#27272a] text-white py-3 rounded-xl transition-colors border border-white/5 text-sm font-medium">
                <Plus size={16} /> New Chat
            </button>
        </div>
        <div className="flex-1 overflow-y-auto px-2 space-y-1 custom-scrollbar">
            {sessions.map(s => (
                <div 
                    key={s.id} 
                    onClick={() => { setCurrentSessionId(s.id); if(window.innerWidth < 768) setIsSidebarOpen(false); }}
                    className={`group relative p-3 rounded-lg cursor-pointer flex items-center gap-3 transition-all ${s.id === currentSessionId ? 'bg-[#27272a] text-white' : 'text-gray-500 hover:text-gray-300 hover:bg-white/5'}`}
                >
                    <MessageSquare size={16} className={s.id === currentSessionId ? "text-purple-400" : ""} />
                    <span className="text-sm truncate w-full pr-6">{s.title}</span>
                    <button 
                        onClick={(e) => deleteSession(e, s.id)} 
                        className="absolute right-2 opacity-0 group-hover:opacity-100 hover:text-red-400 transition-opacity"
                    >
                        <Trash2 size={14} />
                    </button>
                </div>
            ))}
        </div>
        <div className="p-4 border-t border-white/5 bg-[#0c0c0e]">
            <div className="flex items-center gap-3 cursor-pointer hover:bg-white/5 p-2 rounded-lg transition-colors" onClick={() => setShowSettings(true)}>
                <div className="w-8 h-8 rounded-full bg-purple-600 flex items-center justify-center text-xs font-bold">
                    {settings.userName.charAt(0)}
                </div>
                <div className="flex-1 overflow-hidden">
                    <p className="text-sm font-medium truncate">{settings.userName}</p>
                    <p className="text-[10px] text-gray-500 flex items-center gap-1">
                        {settings.enableThinking ? <BrainCircuit size={10} className="text-purple-400"/> : <Zap size={10} />}
                        {settings.enableThinking ? 'Pro Reasoning' : 'Flash Speed'}
                    </p>
                </div>
                <Settings size={16} className="text-gray-500" />
            </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-full relative">
        {/* Header */}
        <header className="h-16 border-b border-white/5 flex items-center justify-between px-4 bg-[#050505]/80 backdrop-blur z-10">
            <div className="flex items-center gap-3">
                {!isSidebarOpen && <button onClick={() => setIsSidebarOpen(true)} className="p-2 text-gray-400 hover:text-white"><Menu/></button>}
                <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-300 hidden md:block">{currentSession.title}</span>
                </div>
            </div>
            <div className="flex items-center gap-2">
                <button 
                    onClick={() => setIsLiveActive(true)} 
                    className="flex items-center gap-2 px-3 py-1.5 bg-red-500/10 text-red-400 border border-red-500/20 rounded-full hover:bg-red-500/20 transition-colors text-sm font-medium animate-pulse"
                >
                    <Mic size={14} /> Live Call
                </button>
            </div>
        </header>

        {/* Chat Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
            {currentSession.messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center opacity-50">
                    <div className="w-20 h-20 bg-gradient-to-tr from-purple-900/50 to-indigo-900/50 rounded-2xl flex items-center justify-center mb-6">
                        <BrainCircuit size={40} className="text-purple-400" />
                    </div>
                    <h2 className="text-2xl font-bold mb-2">Capabilities</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8 max-w-lg w-full px-4">
                        <div onClick={() => setInput("Generate a futuristic city at sunset 4k")} className="p-4 border border-white/10 rounded-xl hover:bg-white/5 cursor-pointer transition-colors text-left">
                            <ImageIcon className="mb-2 text-purple-400" />
                            <h3 className="font-bold text-sm">Image Generation</h3>
                            <p className="text-xs text-gray-500">Create 4K visuals with Gemini 3 Pro</p>
                        </div>
                        <div className="p-4 border border-white/10 rounded-xl hover:bg-white/5 cursor-pointer transition-colors text-left">
                            <Search className="mb-2 text-blue-400" />
                            <h3 className="font-bold text-sm">Google Search</h3>
                            <p className="text-xs text-gray-500">Real-time grounded answers</p>
                        </div>
                         <div className="p-4 border border-white/10 rounded-xl hover:bg-white/5 cursor-pointer transition-colors text-left">
                            <Mic className="mb-2 text-red-400" />
                            <h3 className="font-bold text-sm">Live Voice</h3>
                            <p className="text-xs text-gray-500">Real-time conversation mode</p>
                        </div>
                         <div className="p-4 border border-white/10 rounded-xl hover:bg-white/5 cursor-pointer transition-colors text-left">
                            <BrainCircuit className="mb-2 text-green-400" />
                            <h3 className="font-bold text-sm">Deep Reasoning</h3>
                            <p className="text-xs text-gray-500">Complex problem solving</p>
                        </div>
                    </div>
                </div>
            ) : (
                currentSession.messages.map(msg => (
                    <div key={msg.id} className={`flex gap-4 max-w-4xl mx-auto ${msg.role === 'user' ? 'justify-end' : ''}`}>
                        {msg.role === 'model' && (
                            <div className="w-8 h-8 rounded bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center flex-shrink-0 mt-1">
                                <Zap size={16} className="text-white" />
                            </div>
                        )}
                        <div className={`flex flex-col max-w-[85%] ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                            <div className={`p-4 rounded-2xl ${msg.role === 'user' ? 'bg-[#27272a] text-white rounded-tr-none' : 'text-gray-300'}`}>
                                {msg.isThinking && (
                                    <div className="text-xs text-gray-500 mb-2 flex items-center gap-2 animate-pulse">
                                        <BrainCircuit size={12} /> Thinking...
                                    </div>
                                )}
                                {msg.type === 'text' ? (
                                     <div className="prose prose-invert prose-p:leading-relaxed prose-pre:bg-[#18181b] prose-pre:border prose-pre:border-white/10 max-w-none">
                                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                                     </div>
                                ) : (
                                    <div className="relative group">
                                        <img src={msg.imageUrl} alt="Generated" className="rounded-lg max-w-sm border border-white/10" />
                                        <a href={msg.imageUrl} download="generated-image.png" className="absolute top-2 right-2 bg-black/50 p-2 rounded hover:bg-black/80 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                            <Download size={16} />
                                        </a>
                                    </div>
                                )}
                            </div>
                            {msg.role === 'model' && msg.type === 'text' && !msg.isThinking && (
                                <div className="flex gap-2 mt-2 ml-1">
                                    <button 
                                        onClick={() => handleTTS(msg.content, msg.id)}
                                        className={`p-1.5 rounded-full hover:bg-white/10 transition-colors ${playingAudioId === msg.id ? 'text-purple-400' : 'text-gray-500'}`}
                                    >
                                        <Volume2 size={14} />
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                ))
            )}
             {isLoading && (
                <div className="flex gap-4 max-w-4xl mx-auto">
                    <div className="w-8 h-8 rounded bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center mt-1 animate-pulse">
                        <Zap size={16} className="text-white" />
                    </div>
                    <div className="flex items-center gap-1 h-10">
                        <span className="w-1.5 h-1.5 bg-gray-500 rounded-full animate-bounce"></span>
                        <span className="w-1.5 h-1.5 bg-gray-500 rounded-full animate-bounce delay-75"></span>
                        <span className="w-1.5 h-1.5 bg-gray-500 rounded-full animate-bounce delay-150"></span>
                    </div>
                </div>
            )}
            <div ref={chatEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-4 bg-gradient-to-t from-[#050505] to-transparent">
            <div className="max-w-3xl mx-auto glass-panel rounded-2xl p-2 flex flex-col shadow-2xl relative">
                {!settings.apiKey && (
                    <div className="absolute inset-0 bg-black/80 z-10 flex items-center justify-center rounded-2xl backdrop-blur-sm">
                        <button onClick={() => setShowSettings(true)} className="text-purple-400 font-bold hover:underline">Configure API Key to Start</button>
                    </div>
                )}
                <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => { if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }}
                    placeholder="Message Cortex..."
                    className="w-full bg-transparent text-white placeholder-gray-500 px-4 py-3 outline-none resize-none scrollbar-hide h-14 max-h-32"
                />
                <div className="flex justify-between items-center px-2 pb-1">
                    <div className="flex gap-1">
                        <button 
                            className="p-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
                            onClick={() => setInput(prev => "/image " + prev)}
                            title="Generate Image"
                        >
                            <ImageIcon size={18} />
                        </button>
                        <button 
                            className={`p-2 hover:bg-white/5 rounded-lg transition-colors ${settings.enableThinking ? 'text-green-400' : 'text-gray-400'}`}
                            onClick={() => setSettings(s => ({...s, enableThinking: !s.enableThinking}))}
                            title="Toggle Thinking Mode"
                        >
                            <BrainCircuit size={18} />
                        </button>
                    </div>
                    <button 
                        onClick={handleSendMessage}
                        disabled={!input.trim() || isLoading}
                        className={`p-2.5 rounded-xl transition-all ${input.trim() ? 'bg-white text-black hover:bg-gray-200' : 'bg-[#27272a] text-gray-500 cursor-not-allowed'}`}
                    >
                        <Send size={18} />
                    </button>
                </div>
            </div>
            <p className="text-center text-[10px] text-gray-600 mt-2 font-mono">
                Powered by Gemini 3 Pro & 2.5 Flash
            </p>
        </div>
      </main>
    </div>
  );
}

export default App;