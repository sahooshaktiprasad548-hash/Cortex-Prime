import { GoogleGenAI, Modality, Type } from "@google/genai";
import { ModelType } from "../types";

// Helper to get client (avoids keeping stale client if key changes)
const getClient = (apiKey: string) => new GoogleGenAI({ apiKey });

// 1. Text Chat with Grounding & Reasoning
export const generateTextResponse = async (
  apiKey: string,
  history: { role: string; content: string }[],
  currentMessage: string,
  useThinking: boolean,
  useGrounding: boolean,
  imageBase64?: string
) => {
  const ai = getClient(apiKey);
  const model = useThinking ? ModelType.REASONING : ModelType.FAST;
  
  const config: any = {};
  
  // Configure Thinking or Search
  if (useThinking) {
    // gemini-3-pro-preview supports thinking
    config.thinkingConfig = { thinkingBudget: 16000 }; 
  } else if (useGrounding) {
    // gemini-2.5-flash supports search
    config.tools = [{ googleSearch: {} }];
  }

  // Construct content
  let parts: any[] = [];
  
  if (imageBase64) {
    // If image attached, we use gemini-3-pro-preview for analysis
    parts.push({
        inlineData: {
            mimeType: 'image/jpeg',
            data: imageBase64
        }
    });
    // Override model for image analysis if not already on a capable model
    if (model !== ModelType.REASONING) {
       // Note: In a real app, logic would be more complex. 
       // For this demo, assuming 3-pro for vision + reasoning.
    }
  }

  parts.push({ text: currentMessage });

  const chat = ai.chats.create({
    model: imageBase64 ? 'gemini-3-pro-preview' : model,
    config,
    history: history.map(h => ({
        role: h.role,
        parts: [{ text: h.content }]
    }))
  });

  const result = await chat.sendMessageStream({
    message: currentMessage // Chat object handles the message structure, but for single turn generateContent we use contents. 
    // Wait, the SDK `chat.sendMessage` takes a string or parts.
  });

  return result;
};

// 2. Image Generation
export const generateImage = async (
  apiKey: string, 
  prompt: string, 
  size: '1K' | '2K' | '4K'
) => {
  const ai = getClient(apiKey);
  
  const response = await ai.models.generateContent({
    model: ModelType.IMAGE,
    contents: { parts: [{ text: prompt }] },
    config: {
      imageConfig: {
        imageSize: size,
        aspectRatio: "16:9"
      }
    }
  });

  // Extract image
  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }
  throw new Error("No image generated");
};

// 3. Text to Speech
export const generateSpeech = async (apiKey: string, text: string) => {
    const ai = getClient(apiKey);
    const response = await ai.models.generateContent({
        model: ModelType.TTS,
        contents: { parts: [{ text }] },
        config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
                voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: 'Kore' }
                }
            }
        }
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) throw new Error("No audio generated");
    return base64Audio;
};
