export type EducationStyleId = 'textbook' | 'socratic' | 'case_study' | 'lab_manual' | 'visual_guide';

export interface EducationState {
  metadata: {
    title: string;
    subject: string;
    targetAudience: string;
    difficultyLevel: string;
    narrativeMode: string;
    notes: string;
  };
  chapters: Chapter[];
  selectedStyleId: EducationStyleId;
  images: string[]; // Base64 strings
  activeChapterId: string | null;
  processingState: {
    isGenerating: boolean;
    currentStep: string;
    error: string | null;
  };
}

export interface Chapter {
  id: string;
  title: string;
  assertion: {
    claim: string;
    scope: string;
  };
  narrative: {
    binding: boolean;
    text: string;
  };
  fieldnotes: {
    binding: boolean;
    intent: string;
    notes: Fieldnote[];
  };
  constraints: {
    assertionCount: number;
    narrativeRequired: boolean;
    fieldnotesOptional: boolean;
    narrativeMustStandAlone: boolean;
    fieldnotesMustNotBeReferenced: boolean;
  };
  generatedImage?: string;
}

export interface Fieldnote {
  id: string;
  title: string;
  observation: string;
  type: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface QueueItem {
  chapterId: string;
  status: 'pending' | 'processing' | 'completed' | 'error';
}
