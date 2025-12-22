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
    BOOK CONTEXT:
    - Title: "${metadata.courseTitle}"
    - Subject: "${metadata.subject}"
    - Audience: "${metadata.targetAudience}"
    - Difficulty: "${metadata.difficultyLevel}"
    - Mode: "${metadata.narrativeMode}"
    
    CHAPTER TASK:
    Write the authoritative "Binding Narrative" for the chapter: "${chapter.title}".
    
    THE ASSERTION (The Core Truth):
    This chapter exists to establish one specific claim. The entire narrative must serve this claim.
    - Claim: "${chapter.assertion.claim}"
    - Scope: "${chapter.assertion.scope}"

    FIELDNOTES (Empirical Grounding):
    ${chapter.fieldnotes.intent ? `Intent: ${chapter.fieldnotes.intent}` : ''}
    Use the following observations to ground the theory. Do not list them explicitly; weave their insights into the theoretical argument.
    ${chapter.fieldnotes.notes.map(n => `- [${n.type || 'observation'}] ${n.title}: ${n.observation}`).join('\n')}

    WRITING CONSTRAINTS:
    1. **Authority**: You are writing the definitive manual. Be direct, dense, and authoritative.
    2. **Focus**: Stick strictly to the Assertion. Do not wander.
    3. **Tone**: ${systemInstruction}
    4. **Format**: Continuous prose. No bullet points unless absolutely necessary for taxonomy.
    5. **Length**: Comprehensive but efficient (approx. 300-600 words). Quality over quantity.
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
      systemInstruction: "You are an expert academic writer and curriculum designer. Output valid JSON.",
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
            { text: prompt + " . Create a high quality academic diagram, schematic, or abstract illustration. Minimalist, clean lines, white background. Professional textbook style." }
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
