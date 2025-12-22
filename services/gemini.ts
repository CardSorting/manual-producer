import { GoogleGenAI, Type, Schema } from "@google/genai";
import { GEMINI_MODEL_TEXT, GEMINI_MODEL_IMAGE } from "../constants";
import { Chapter } from "../types";

const apiKey = process.env.API_KEY || '';

const narrativeResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    narrativeText: { type: Type.STRING },
    visualPrompt: { type: Type.STRING },
  },
  required: ['narrativeText', 'visualPrompt']
};

export const generateChapterContent = async (
  chapter: Chapter,
  systemInstruction: string,
  metadata: {
    courseTitle: string;
    subject: string;
    targetAudience: string;
    difficultyLevel: string;
    narrativeMode: string;
  },
  contextImages: string[] = [] // Base64 strings
): Promise<{ narrativeText: string; visualPrompt: string }> => {
  if (!apiKey) throw new Error("API Key missing");

  const ai = new GoogleGenAI({ apiKey });

  // Prepare contents with rich context
  const contextPrompt = `
    Context:
    - Book Title: "${metadata.courseTitle}"
    - Subject: "${metadata.subject}"
    - Target Audience: "${metadata.targetAudience}"
    - Difficulty: "${metadata.difficultyLevel}"
    - Narrative Mode: "${metadata.narrativeMode}"
    
    Task: Write the core narrative text for a chapter titled "${chapter.title}".
    
    ASSERTION (The core argument this chapter must establish):
    - Claim: "${chapter.assertion.claim}"
    - Scope: "${chapter.assertion.scope}"

    FIELDNOTES (Observations to potentially weave in or inform the narrative, but the narrative must be self-contained):
    ${chapter.fieldnotes.notes.map(n => `- [${n.type}] ${n.title}: ${n.observation}`).join('\n')}

    CONSTRAINTS:
    - The narrative must be binding, linear, cumulative, and self-contained.
    - A reader who skips everything else must still understand the chapter.
    - Do not list the fieldnotes explicitly in the text; use them to inform the theory.
    - Length: Approximately 800-1200 words.
  `;

  const parts: any[] = [{ text: contextPrompt }];
  
  // Add context images if available
  contextImages.forEach(img => {
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: img.split(',')[1] || img // handle data URI prefix
      }
    });
  });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL_TEXT,
    contents: { parts },
    config: {
      systemInstruction: systemInstruction + "\n" + `Ensure the output is a valid JSON object matching the provided schema.`,
      responseMimeType: "application/json",
      responseSchema: narrativeResponseSchema
    }
  });

  if (!response.text) throw new Error("No response from AI");
  
  return JSON.parse(response.text) as { narrativeText: string; visualPrompt: string };
};

export const generateSectionImage = async (prompt: string): Promise<string> => {
  if (!apiKey) throw new Error("API Key missing");
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL_IMAGE,
    contents: {
        parts: [
            { text: prompt + " . Create a high quality academic diagram or illustration. White background, clean lines, professional style." }
        ]
    }
  });

  // Extract image from response
  // The SDK might return it in parts inlineData
  const candidates = response.candidates;
  if (!candidates || candidates.length === 0) throw new Error("No image generated");

  const parts = candidates[0].content.parts;
  const imagePart = parts.find((p: any) => p.inlineData);

  if (imagePart && imagePart.inlineData) {
      return `data:${imagePart.inlineData.mimeType};base64,${imagePart.inlineData.data}`;
  }
  
  throw new Error("Model did not return an image");
};
