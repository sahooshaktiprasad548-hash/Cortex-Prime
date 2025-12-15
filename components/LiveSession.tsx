import React, { useEffect, useRef, useState } from 'react';
import { X, Mic, MicOff, Zap } from 'lucide-react';
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";
import { createPcmBlob, decodeAudioData, base64ToUint8Array } from '../services/audioUtils';

interface LiveSessionProps {
  apiKey: string;
  onClose: () => void;
  userName: string;
}

const LiveSession: React.FC<LiveSessionProps> = ({ apiKey, onClose, userName }) => {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [isMicOn, setIsMicOn] = useState(true);
  const [volume, setVolume] = useState(0);
  
  // Refs for audio processing
  const audioContextRef = useRef<AudioContext | null>(null);
  const inputContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sessionRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let isActive = true;

    const startSession = async () => {
      try {
        const ai = new GoogleGenAI({ apiKey });
        
        // Setup Audio Output
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        audioContextRef.current = new AudioContextClass({ sampleRate: 24000 });
        
        // Setup Audio Input
        inputContextRef.current = new AudioContextClass({ sampleRate: 16000 });
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;

        const connectPromise = ai.live.connect({
          model: 'gemini-2.5-flash-native-audio-preview-09-2025',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
            },
            systemInstruction: `You are Cortex, a helpful AI assistant talking to ${userName}. Keep responses concise and conversational.`,
          },
          callbacks: {
            onopen: () => {
              if(!isActive) return;
              setStatus('connected');
              
              // Start Input Stream
              const source = inputContextRef.current!.createMediaStreamSource(stream);
              const processor = inputContextRef.current!.createScriptProcessor(4096, 1, 1);
              
              processor.onaudioprocess = (e) => {
                 if (!isMicOn) return;
                 const inputData = e.inputBuffer.getChannelData(0);
                 
                 // Visualize volume
                 let sum = 0;
                 for(let i=0; i<inputData.length; i++) sum += inputData[i] * inputData[i];
                 setVolume(Math.sqrt(sum / inputData.length));

                 const pcmBlob = createPcmBlob(inputData);
                 connectPromise.then(session => {
                    session.sendRealtimeInput({ media: pcmBlob });
                 });
              };
              
              source.connect(processor);
              processor.connect(inputContextRef.current!.destination);
            },
            onmessage: async (msg: LiveServerMessage) => {
              if(!isActive) return;
              
              const audioData = msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
              if (audioData && audioContextRef.current) {
                const ctx = audioContextRef.current;
                const buffer = await decodeAudioData(base64ToUint8Array(audioData), ctx);
                
                const source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(ctx.destination);
                
                const currentTime = ctx.currentTime;
                if (nextStartTimeRef.current < currentTime) {
                  nextStartTimeRef.current = currentTime;
                }
                
                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += buffer.duration;
              }
              
              if (msg.serverContent?.interrupted) {
                nextStartTimeRef.current = 0;
              }
            },
            onclose: () => {
              console.log("Live session closed");
            },
            onerror: (err) => {
              console.error("Live session error", err);
              setStatus('error');
            }
          }
        });
        
        sessionRef.current = connectPromise;

      } catch (e) {
        console.error(e);
        setStatus('error');
      }
    };

    startSession();

    return () => {
      isActive = false;
      streamRef.current?.getTracks().forEach(t => t.stop());
      audioContextRef.current?.close();
      inputContextRef.current?.close();
      if(sessionRef.current) {
        sessionRef.current.then((s: any) => s.close());
      }
    };
  }, [apiKey, userName]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md animate-in fade-in duration-300">
      <div className="relative w-full max-w-md p-8 flex flex-col items-center">
        <button onClick={onClose} className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-white">
            <X size={24} />
        </button>

        <div className="mb-8 relative">
           <div className={`w-32 h-32 rounded-full flex items-center justify-center transition-all duration-300 ${status === 'connected' ? 'bg-purple-600/20 shadow-[0_0_50px_rgba(147,51,234,0.3)]' : 'bg-zinc-800'}`}>
              <div className="relative">
                 <Zap size={48} className={`text-purple-500 ${status === 'connected' ? 'animate-pulse' : 'opacity-50'}`} />
                 {/* Voice visualizer ring */}
                 <div 
                   className="absolute inset-0 border-2 border-purple-500 rounded-full transition-all duration-75"
                   style={{ transform: `scale(${1 + volume * 5})`, opacity: 0.5 }}
                 />
              </div>
           </div>
           {status === 'connecting' && <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 text-sm text-zinc-400 whitespace-nowrap">Connecting to Gemini...</div>}
           {status === 'error' && <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 text-sm text-red-400 whitespace-nowrap">Connection Failed</div>}
        </div>

        <h2 className="text-2xl font-bold text-white mb-2">Cortex Live</h2>
        <p className="text-zinc-400 text-center mb-8">
            Speak naturally. I'm listening.
        </p>

        <div className="flex gap-4">
            <button 
                onClick={() => setIsMicOn(!isMicOn)}
                className={`p-4 rounded-full transition-all ${isMicOn ? 'bg-zinc-800 text-white hover:bg-zinc-700' : 'bg-red-500/20 text-red-500'}`}
            >
                {isMicOn ? <Mic size={24} /> : <MicOff size={24} />}
            </button>
            <button onClick={onClose} className="px-8 py-3 bg-white text-black font-semibold rounded-full hover:bg-zinc-200 transition-colors">
                End Call
            </button>
        </div>
      </div>
    </div>
  );
};

export default LiveSession;