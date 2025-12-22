import { EducationStyleId } from './types';

export const GEMINI_MODEL_TEXT = 'gemini-3-pro-preview'; 
export const GEMINI_MODEL_IMAGE = 'gemini-3-pro-image-preview'; 

export const EDUCATION_STYLES: Record<EducationStyleId, {
  name: string;
  description: string;
  color: string;
  systemInstruction: string;
}> = {
  textbook: {
    name: 'Textbook',
    description: 'Formal, structured, definition-focused content suitable for academic reference.',
    color: 'bg-blue-100 border-blue-200',
    systemInstruction: 'You are an academic textbook author. Write clearly, define terms rigorously, and provide structured theoretical explanations.'
  },
  socratic: {
    name: 'Socratic Dialogue',
    description: 'Question-based conversational style that guides learners to conclusions.',
    color: 'bg-emerald-100 border-emerald-200',
    systemInstruction: 'You are a Socratic tutor. Teach by asking guiding questions. Frame content as a dialogue or a series of inquiries that lead to the learning goal.'
  },
  case_study: {
    name: 'Case Study',
    description: 'Real-world scenarios and analytical problem solving.',
    color: 'bg-amber-100 border-amber-200',
    systemInstruction: 'You are a business case analyst. Present content through real-world scenarios, problems, and outcomes. Focus on application and analysis.'
  },
  lab_manual: {
    name: 'Lab Manual',
    description: 'Hands-on, step-by-step instructions and experimental procedures.',
    color: 'bg-slate-100 border-slate-200',
    systemInstruction: 'You are a laboratory instructor. Focus on procedures, safety, observation, and step-by-step execution. Use imperative language.'
  },
  visual_guide: {
    name: 'Visual Guide',
    description: 'Image-heavy descriptions with minimal text, focusing on spatial understanding.',
    color: 'bg-purple-100 border-purple-200',
    systemInstruction: 'You are a visual designer. Focus on describing spatial relationships, colors, and forms. Keep text concise and descriptive of visual elements.'
  }
};

export const EXAMPLE_JSON_TEMPLATE = `{
  "metadata": {
    "title": "Book Title",
    "subject": "Subject Area",
    "targetAudience": "Intended Audience",
    "difficultyLevel": "Level",
    "narrativeMode": "assertion-bound",
    "notes": "This work separates narrative from observation. Fieldnotes are non-binding."
  },
  "chapters": [
    {
      "id": "chapter-01",
      "title": "Chapter Title",

      "assertion": {
        "claim": "Single, falsifiable statement that the chapter exists to establish.",
        "scope": "What this claim covers and what it explicitly does not cover."
      },

      "narrative": {
        "binding": true,
        "text": ""
      },

      "fieldnotes": {
        "binding": false,
        "intent": "Observational side-channel. Optional. Non-exhaustive.",
        "notes": [
          {
            "id": "fn-01",
            "title": "Fieldnote Title",
            "observation": "A concrete pattern, failure mode, or repeated behavior observed in practice.",
            "type": "pattern",
            "confidence": "high"
          }
        ]
      },

      "constraints": {
        "assertionCount": 1,
        "narrativeRequired": true,
        "fieldnotesOptional": true,
        "narrativeMustStandAlone": true,
        "fieldnotesMustNotBeReferenced": true
      }
    }
  ]
}`;
